import { BadRequestException, Injectable, NotFoundException, OnModuleInit, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AuditAction, Role } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { SettingsService } from "../settings/settings.service";
import { EventsService } from "../events/events.service";
import { AlertsService } from "../alerts/alerts.service";
import type { AuthUser } from "../auth/auth.decorators";
import { maskedEmail } from "./borrower-access";

/**
 * Emails a customer their GCS ID and access code: when their file is opened, when the code is changed, and when staff press
 * the button. The code goes only to the email address on their own file.
 */
@Injectable()
export class BorrowerAccessMail implements OnModuleInit {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private settings: SettingsService,
    private events: EventsService,
    private alerts: AlertsService,
    private config: ConfigService,
  ) {}

  onModuleInit() {
    const send = async (p: Record<string, unknown>) => void (await this.send(String(p.applicationId)));
    this.events.on("APPLICATION_CREATED", send);
    this.events.on("PORTAL_CODE_CHANGED", send);
  }

  /** The sent-to address (masked), or why nothing went. */
  async send(applicationId: string): Promise<{ sent: true; to: string } | { sent: false; why: "no-email" | "mail-failed" | "no-file" }> {
    const app = await this.prisma.application.findUnique({
      where: { id: applicationId },
      select: { seq: true, createdAt: true, archivedAt: true, portalAccessCode: true, loanProduct: { select: { name: true } }, applicants: { where: { isPrimary: true }, take: 1, select: { name: true, email: true } }, lead: { select: { leadNo: true, email: true } } },
    });
    if (!app || app.archivedAt || !app.portalAccessCode) return { sent: false, why: "no-file" };
    const to = app.applicants[0]?.email?.trim() || app.lead?.email?.trim();
    if (!to) return { sent: false, why: "no-email" };
    const gcsId = this.settings.applicationNo(app.seq, app.createdAt);
    const base = (this.config.get<string>("CRM_PUBLIC_URL")?.trim() || "https://crm.growthcapitalservices.in/crm").replace(/\/+$/, "");
    const ok = await this.alerts.trackingAccessEmail(to, {
      name: app.applicants[0]?.name.split(/\s+/)[0] ?? "there",
      product: app.loanProduct.name,
      gcsId,
      leadNo: app.lead?.leadNo ?? null,
      accessCode: app.portalAccessCode,
      url: `${base}/track-login?id=${encodeURIComponent(gcsId)}`,
    });
    return ok ? { sent: true, to: maskedEmail(to) } : { sent: false, why: "mail-failed" };
  }

  async sendFromStaff(applicationId: string, user: AuthUser, ip?: string) {
    const mine = await this.prisma.application.findFirst({ where: { id: applicationId, ...(user.role === Role.ADVISOR ? { ownerId: user.id } : {}) }, select: { seq: true, createdAt: true } });
    if (!mine) throw new NotFoundException("Application not found");
    const result = await this.send(applicationId);
    if (!result.sent) {
      if (result.why === "mail-failed") throw new ServiceUnavailableException("The email could not be sent. Check the mail settings.");
      throw new BadRequestException(result.why === "no-email" ? "Add the customer's email on the applicant first." : "This file has no access code to send.");
    }
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "Application", entityId: applicationId, entityLabel: `${this.settings.applicationNo(mine.seq, mine.createdAt)} · GCS ID and access code emailed`, ip });
    return result;
  }
}
