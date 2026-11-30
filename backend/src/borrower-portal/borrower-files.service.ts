import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { ApplicationStatus, AuditAction, AuditActorType } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { SettingsService } from "../settings/settings.service";
import { AlertsService } from "../alerts/alerts.service";
import { ChecklistService, resolveChecklistBucket } from "../checklist/checklist.service";
import { placeDocuments, withCibilLine } from "../customer-form/checklist-files";
import { DocumentsService } from "../documents/documents.service";

/** How many files a customer may add to one file from the tracking page. */
export const MAX_CUSTOMER_FILES = 60;
const CLOSED: ApplicationStatus[] = [ApplicationStatus.DISBURSED, ApplicationStatus.REJECTED, ApplicationStatus.WITHDRAWN];
/** The team is told about a customer's uploads at most this often per file. */
const TELL_EVERY_MS = 30 * 60_000;

/** What a signed-in customer can add to their own file: documents, and a message to their expert. */
@Injectable()
export class BorrowerFilesService {
  private readonly told = new Map<string, number>();

  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private settings: SettingsService,
    private alerts: AlertsService,
    private checklist: ChecklistService,
    private documents: DocumentsService,
  ) {}

  private async file(applicationId: string) {
    const app = await this.prisma.application.findUnique({
      where: { id: applicationId },
      include: { applicants: { where: { isPrimary: true }, take: 1 }, owner: { select: { email: true } }, lead: { select: { id: true, notes: true } } },
    });
    if (!app) throw new NotFoundException("Application not found");
    return app;
  }

  private async lines(app: Awaited<ReturnType<BorrowerFilesService["file"]>>) {
    const who = app.applicants[0];
    const bucket = resolveChecklistBucket({ isNRI: Boolean(who?.isNRI), employmentType: who?.employmentType ?? null, constitution: who?.constitution ?? null });
    return withCibilLine(await this.checklist.itemsFor(app.loanProductId, bucket));
  }

  /** The checklist with what has arrived, and the files the customer themselves sent. Staff's own files are not listed. */
  async list(applicationId: string) {
    const app = await this.file(applicationId);
    const [asked, all] = await Promise.all([
      this.lines(app),
      this.prisma.document.findMany({ where: { applicationId }, orderBy: { createdAt: "desc" }, select: { id: true, category: true, fileName: true, checklistItem: true, uploadedById: true, createdAt: true } }),
    ]);
    const placed = placeDocuments(asked.map((i) => ({ label: i.name, category: i.category })), all);
    const have = new Set(all.map((d) => `${d.category}|${placed.get(d.id) ?? ""}`));
    return {
      canUpload: !CLOSED.includes(app.status),
      maxFileMb: this.settings.get<number>("documents.maxUploadMb"),
      checklist: asked.map((i) => ({ label: i.name, description: i.description, category: i.category, received: have.has(`${i.category}|${i.name}`) })),
      mine: all.filter((d) => !d.uploadedById).map((d) => ({ id: d.id, fileName: d.fileName, category: d.category, createdAt: d.createdAt })),
    };
  }

  async upload(applicationId: string, file: { originalname: string; size: number; buffer: Buffer } | undefined, category?: string, item?: string) {
    const app = await this.file(applicationId);
    if (CLOSED.includes(app.status)) throw new BadRequestException("This file is closed, so documents can no longer be added. Please contact your GCS expert.");
    if (!file) throw new BadRequestException("Choose a file to upload");
    const mine = await this.prisma.document.count({ where: { applicationId, uploadedById: null } });
    if (mine >= MAX_CUSTOMER_FILES) throw new BadRequestException("This file already holds the most documents that can be added here. Please send the rest to your GCS expert.");

    // only a category and checklist line we know; anything else is filed under "Other"
    const asked = await this.lines(app);
    const known = new Set([...this.settings.get<string[]>("documents.categories"), ...asked.map((i) => i.category)]);
    const filed = category && known.has(category) ? category : "Other";
    const checklistItem = asked.find((l) => l.category === filed && l.name === item)?.name;
    const doc = await this.documents.storeFile(applicationId, file, filed, { checklistItem });

    const no = this.settings.applicationNo(app.seq, app.createdAt);
    await this.audit.record({ actor: { id: app.id, name: no }, actorType: AuditActorType.CLIENT, action: AuditAction.CREATE, entity: "Document", entityId: doc.id, entityLabel: doc.fileName, changes: { category: { from: null, to: filed } } });
    const now = Date.now();
    if (now - (this.told.get(app.id) ?? 0) > TELL_EVERY_MS) {
      this.told.set(app.id, now);
      void this.tell(app, `Customer uploaded documents: ${no}`, [["Document", checklistItem ?? filed]]);
    }
    return { id: doc.id, fileName: doc.fileName, category: doc.category };
  }

  /** A message from the tracking page: kept on the lead, and emailed to the team. */
  async message(applicationId: string, text: string) {
    const app = await this.file(applicationId);
    const said = text.replace(/\s+/g, " ").trim().slice(0, 500);
    if (said.length < 3) throw new BadRequestException("Please write your message");
    const no = this.settings.applicationNo(app.seq, app.createdAt);
    if (app.lead) {
      const when = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
      await this.prisma.lead.update({ where: { id: app.lead.id }, data: { notes: [app.lead.notes, `Message from the customer on the tracking page (${when}): ${said}`].filter(Boolean).join("\n").slice(-5000) } });
    }
    await this.audit.record({ actor: { id: app.id, name: no }, actorType: AuditActorType.CLIENT, action: AuditAction.UPDATE, entity: "Application", entityId: app.id, entityLabel: `${no} · message from the customer: ${said.slice(0, 160)}` });
    await this.tell(app, `Message from a customer: ${no}`, [["Message", said]]);
    return { sent: true as const };
  }

  /** Never throws: a mail problem must not fail the customer's upload or message. */
  private async tell(app: Awaited<ReturnType<BorrowerFilesService["file"]>>, title: string, rows: [string, string][]) {
    try {
      const who = app.applicants[0];
      await this.alerts.stepChanged("followUp", title, [["Customer", who?.name ?? ""], ["Phone", who?.phone ?? ""], ...rows], `/applications/${app.id}`, { alsoTo: app.owner?.email ? [app.owner.email] : [], button: "Open the file" });
    } catch {
      // the upload or message is already saved
    }
  }
}
