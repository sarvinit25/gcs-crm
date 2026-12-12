import { BadGatewayException, BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit, Optional } from "@nestjs/common";
import { EventsService } from "../events/events.service";
import { classifyDocument } from "../documents/document-kinds";
import { looksLikeIdentityPaper, parseId, whoseCard } from "./id-parse";
import { isScannedPdf, readIdText } from "./id-ocr";
import { neededForCam } from "./needed-for-cam";
import { belongsToApplicant, isNewLoanPaper, limitToFileKind, onlyBlanks } from "./cam-fill";
import { ConfigService } from "@nestjs/config";
import { AuditAction, Prisma, Role } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { StorageService } from "../documents/storage.service";
import { CamService } from "../cam/cam.service";
import { readStatement } from "../cam/statement-read";
import { StatementError } from "../cam/statement-parse";
import type { AuthUser } from "../auth/auth.decorators";
import { NEVER_READ_CATEGORIES, normaliseReading, readingPrompt, statementFields, type CamPatch, type Reading, type SanctionRead } from "./document-reading";

const MAX_AI_BYTES = 20 * 1024 * 1024;
const MAX_AT_ONCE = 8;
const AI_MIMES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

/**
 * Reads the documents on an application. A statement that is a text PDF, Excel or CSV is read on our own server first (free,
 * exact). Anything else, scans and photos included, goes to the AI. Identity papers (the "KYC" category) are never read.
 * A file uploaded to a lead is read straight away and its figures fill the CAM boxes that are still blank.
 */
@Injectable()
export class DocumentReaderService implements OnModuleInit {
  private readonly log = new Logger("DocumentReader");

  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private storage: StorageService,
    private cam: CamService,
    private config: ConfigService,
    @Optional() private events?: EventsService,
  ) {}

  /** One lead's files are read one after another, so two readings never write the CAM over each other. */
  private queue = new Map<string, Promise<unknown>>();
  private inTurn<T>(leadId: string, job: () => Promise<T>): Promise<T> {
    const next = (this.queue.get(leadId) ?? Promise.resolve()).catch(() => undefined).then(job);
    this.queue.set(leadId, next);
    void next.finally(() => this.queue.get(leadId) === next && this.queue.delete(leadId)).catch(() => undefined);
    return next;
  }

  onModuleInit() {
    this.events?.on("APPLICATION_FILE_ADDED", async (p) => {
      const [user, doc] = await Promise.all([
        this.prisma.user.findUnique({ where: { id: String(p.userId) }, select: { id: true, name: true, email: true, role: true } }),
        this.prisma.document.findUnique({ where: { id: String(p.documentId) }, include: { application: { select: { leadId: true } } } }),
      ]);
      // A sanction letter is read for the sanction's own details (amount, rate, tenure, validity, the lender's loan application number).
      if (doc?.category === "Sanction letter" && neededForCam(doc.category, doc.fileName)) {
        await this.readDocument(doc).catch((e: Error) => this.log.warn(`Could not read the sanction letter ${doc.fileName}: ${e.message}`));
        return;
      }
      if (user && doc?.application.leadId) this.queueDocument(doc.application.leadId, doc, user as unknown as AuthUser);
    });
    this.events?.on("LEAD_FILE_ADDED", async (p) => {
      const pick = { id: true, name: true, email: true, role: true } as const;
      // A file the customer sent on WhatsApp has no staff member behind it: it is read in an administrator's name.
      const user = p.userId ? await this.prisma.user.findUnique({ where: { id: String(p.userId) }, select: pick }) : await this.prisma.user.findFirst({ where: { role: Role.ADMIN, active: true }, select: pick });
      if (user) await this.inTurn(String(p.leadId), () => this.readLeadFile(String(p.leadId), String(p.fileId), user as unknown as AuthUser));
    });
  }

  /** Reads one file on a lead and fills the blank CAM boxes from it. Identity papers are never read. */
  async readLeadFile(leadId: string, fileId: string, user: AuthUser, picked = false): Promise<{ fileName: string; filled: string[]; skipped?: string }> {
    const file = await this.prisma.leadFile.findFirst({ where: { id: fileId, leadId } });
    if (!file) throw new NotFoundException("File not found");
    return this.fillFrom(leadId, { ...file, category: classifyDocument(file.fileName, file.caption) }, user, picked);
  }

  /** One file, wherever it is kept, into the blank boxes of the lead's CAM. */
  private async fillFrom(leadId: string, file: { fileName: string; objectKey: string; mimeType: string; category: string }, user: AuthUser, picked = false): Promise<{ fileName: string; filled: string[]; skipped?: string }> {
    const skip = (skipped: string) => ({ fileName: file.fileName, filled: [] as string[], skipped });
    // Identity papers never go to the AI: they are read on our own server and fill only the lead's own details.
    if (NEVER_READ_CATEGORIES.includes(file.category)) return this.idIntoLead(leadId, file, user);
    const buffer = await this.storage.get(file.objectKey);
    // A photo rarely says what it is in its name, so it is looked at on our own server first: an identity card never goes out.
    if (file.mimeType.startsWith("image/") || (file.mimeType === "application/pdf" && (await isScannedPdf(buffer)))) {
      const seen = await readIdText(buffer, file.mimeType).catch(() => "");
      if (looksLikeIdentityPaper(seen)) return this.idIntoLead(leadId, file, user);
    }
    const local = await this.tryStatement(buffer, file.fileName);
    let patch: CamPatch | null = local ? (local.fill as unknown as CamPatch) : null;
    if (!local) {
      if (!this.aiEnabled) return skip("The reader is switched off");
      if (!picked && !neededForCam(file.category, file.fileName)) return skip("Not a required document, so it was not sent to the AI");
      if (!picked && (await this.readBefore(file.objectKey))) return skip("Already read by the AI, so it was not read again");
      const reading = (await this.readWithAi(buffer, file.mimeType, file.fileName)).reading;
      await this.markRead(file.objectKey);
      patch = reading.cam ? limitToFileKind(reading.cam, file.category) : null;
      // A letter about the loan being given is not a running loan, whatever the reader called it.
      if (patch?.obligations && isNewLoanPaper(file.fileName)) delete patch.obligations;
      // A co-applicant's income, business or loans are never entered as the applicant's own.
      if (patch && (patch.income || patch.obligations || patch.gst)) {
        const [lead, cam] = await Promise.all([
          this.prisma.lead.findUnique({ where: { id: leadId }, select: { name: true, employerName: true } }),
          this.prisma.camCase.findUnique({ where: { leadId }, select: { data: true } }),
        ]);
        const data = (cam?.data ?? {}) as { applicant?: { fullName?: string }; income?: { businessName?: string; employer?: string } };
        if (!belongsToApplicant(reading.person, [data.applicant?.fullName, lead?.name], [data.income?.businessName, data.income?.employer, lead?.employerName])) {
          delete patch.income;
          delete patch.obligations;
          delete patch.gst;
        }
        // A person's own total income is taken only from a paper in their own name, never from the firm's.
        const own = Boolean(reading.person && belongsToApplicant(reading.person, [data.applicant?.fullName, lead?.name], []));
        if (patch.income && !own) delete patch.income.declaredMonthly;
        // When the business is a firm of its own (partnership, LLP, company), a partner's personal return is not its accounts.
        if (patch.income && own && (patch.income.financials || patch.income.balanceSheet)) {
          const applicant = await this.prisma.applicant?.findFirst({ where: { isPrimary: true, application: { leadId } }, select: { constitution: true } });
          const kind = String((data.income as { constitution?: string } | undefined)?.constitution ?? applicant?.constitution ?? "");
          if (/partnership|private.?limited|llp/i.test(kind)) {
            delete patch.income.financials;
            delete patch.income.balanceSheet;
          }
        }
      }
      if (patch && !Object.keys(patch).length) patch = null;
    }
    if (!patch) return skip("Nothing on it goes into the CAM");
    const current = await this.prisma.camCase.findUnique({ where: { leadId }, select: { data: true } });
    const fill = onlyBlanks(current?.data, patch);
    if (!fill.filled.length) return skip("The CAM already has these figures");
    await this.cam.save(leadId, { data: fill.patch }, user);
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "Lead", entityId: leadId, entityLabel: `CAM filled from ${file.fileName}: ${fill.filled.join(", ")}`.slice(0, 190) });
    return { fileName: file.fileName, filled: fill.filled };
  }

  /** What can be read on a lead, with the ones the AI reads by default marked, for staff to pick from. */
  async leadPlan(leadId: string, user: AuthUser) {
    const lead = await this.prisma.lead.findFirst({ where: { id: leadId, ...(user.role === Role.ADVISOR ? { assignedOfficerId: user.id } : {}) }, select: { id: true } });
    if (!lead) throw new NotFoundException("Lead not found");
    const files = await this.prisma.leadFile.findMany({ where: { leadId }, orderBy: { createdAt: "asc" }, take: 300, select: { id: true, fileName: true, caption: true, aiReadAt: true } });
    return files.map((f) => {
      const category = classifyDocument(f.fileName, f.caption);
      return { id: f.id, fileName: f.fileName, category, needed: neededForCam(category, f.fileName), alreadyRead: Boolean(f.aiReadAt) };
    });
  }

  async applicationPlan(applicationId: string, user: AuthUser) {
    await this.applicationFor(applicationId, user);
    const docs = await this.prisma.document.findMany({ where: { applicationId }, orderBy: { createdAt: "asc" }, take: 300, select: { id: true, fileName: true, category: true, aiReadAt: true, reading: { select: { documentId: true } } } });
    return docs.map((d) => ({ id: d.id, fileName: d.fileName, category: d.category, needed: neededForCam(d.category, d.fileName), alreadyRead: Boolean(d.aiReadAt || d.reading) }));
  }

  /** "Read into CAM": the required files (identity papers too, on our own server), or exactly the ones picked. */
  async readLeadIntoCam(leadId: string, user: AuthUser, picked?: string[]): Promise<{ started: number }> {
    const files = (await this.leadPlan(leadId, user)).filter((f) => NEVER_READ_CATEGORIES.includes(f.category) || (picked?.length ? picked.includes(f.id) : f.needed));
    for (const f of files)
      void this.inTurn(leadId, () => this.readLeadFile(leadId, f.id, user, Boolean(picked?.length))).catch((e: Error) => this.log.warn(`Could not read ${f.fileName} into the CAM: ${e.message}`));
    return { started: files.length };
  }

  async readApplicationIntoCam(applicationId: string, user: AuthUser, picked?: string[]): Promise<{ started: number }> {
    const app = await this.applicationFor(applicationId, user);
    if (!app.leadId) throw new BadRequestException("This application has no lead, so there is no CAM to put it in.");
    const all = await this.prisma.document.findMany({ where: { applicationId }, orderBy: { createdAt: "asc" }, take: 300 });
    const docs = all.filter((d) => NEVER_READ_CATEGORIES.includes(d.category) || (picked?.length ? picked.includes(d.id) : neededForCam(d.category, d.fileName)));
    for (const d of docs) this.queueDocument(app.leadId, { ...d, applicationId }, user, Boolean(picked?.length));
    return { started: docs.length };
  }

  /** A PAN or Aadhaar on an application fills that person's blank details. Nothing already entered is replaced. */
  private async idIntoApplicant(applicationId: string, file: { fileName: string; objectKey: string; mimeType: string }) {
    const text = await readIdText(await this.storage.get(file.objectKey), file.mimeType);
    const found = parseId(text);
    if (!Object.keys(found).length) return [];
    const people = await this.prisma.applicant.findMany({ where: { applicationId } });
    const person = whoseCard(people, text, file.fileName);
    if (!person) return [];
    const data: Prisma.ApplicantUpdateInput = {
      ...(found.pan && !person.pan && { pan: found.pan }),
      ...(found.aadhaarLast4 && !person.aadhaarLast4 && { aadhaarLast4: found.aadhaarLast4 }),
      ...(found.dob && !person.dateOfBirth && { dateOfBirth: new Date(`${found.dob}T00:00:00Z`) }),
      ...(found.address && !person.address && { address: found.address }),
      ...(found.pincode && !person.pincode && !person.address && { pincode: found.pincode }),
    };
    const filled = Object.keys(data);
    if (filled.length) await this.prisma.applicant.update({ where: { id: person.id }, data });
    return filled;
  }

  /** The same for a file on a lead: the lead's own blank details only. */
  private async idIntoLead(leadId: string, file: { fileName: string; objectKey: string; mimeType: string }, user: AuthUser) {
    const result = (filled: string[], skipped?: string) => ({ fileName: file.fileName, filled, ...(skipped && { skipped }) });
    const lead = await this.prisma.lead.findUnique({ where: { id: leadId }, select: { name: true, pan: true, dateOfBirth: true, address: true, pincode: true } });
    if (!lead) return result([], "Lead not found");
    const text = await readIdText(await this.storage.get(file.objectKey), file.mimeType);
    const found = parseId(text);
    if (!whoseCard([lead], text, file.fileName)) return result([], "Could not tell that this identity paper is the customer's own");
    const data: Prisma.LeadUpdateInput = {
      ...(found.pan && !lead.pan && { pan: found.pan }),
      ...(found.dob && !lead.dateOfBirth && { dateOfBirth: new Date(`${found.dob}T00:00:00Z`) }),
      ...(found.address && !lead.address && { address: found.address }),
      ...(found.pincode && !lead.pincode && !lead.address && { pincode: found.pincode }),
    };
    const filled = Object.keys(data);
    if (!filled.length) return result([], "Nothing new was read from it");
    await this.prisma.lead.update({ where: { id: leadId }, data });
    // The audit names the boxes filled, never the numbers.
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "Lead", entityId: leadId, entityLabel: `Details read on our server from ${file.fileName}: ${filled.join(", ")}`.slice(0, 190) });
    return result(filled);
  }

  private queueDocument(leadId: string, d: { fileName: string; objectKey: string; mimeType: string; category: string; applicationId: string }, user: AuthUser, picked = false) {
    // An identity paper filed under another kind is still recognised by its name, and never sent to the reader.
    const file = NEVER_READ_CATEGORIES.includes(classifyDocument(d.fileName, null)) ? { ...d, category: classifyDocument(d.fileName, null) } : d;
    const job = async () => {
      if (!NEVER_READ_CATEGORIES.includes(file.category)) return void (await this.fillFrom(leadId, file, user, picked));
      const filled = await this.idIntoApplicant(d.applicationId, file);
      if (filled.length) await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "Document", entityId: d.applicationId, entityLabel: `Applicant details read on our server from ${d.fileName}: ${filled.join(", ")}`.slice(0, 190) });
    };
    void this.inTurn(leadId, job).catch((e: Error) => this.log.warn(`Could not read ${d.fileName}: ${e.message}`));
  }

  get aiEnabled() {
    return Boolean((this.config.get<string>("OPENAI_API_KEY") ?? "").trim());
  }

  private async applicationFor(applicationId: string, user: AuthUser) {
    const app = await this.prisma.application.findFirst({
      where: { id: applicationId, ...(user.role === Role.ADVISOR ? { ownerId: user.id } : {}) },
      select: { id: true, seq: true, leadId: true },
    });
    if (!app) throw new NotFoundException("Application not found");
    return app;
  }

  private async documentFor(applicationId: string, documentId: string) {
    const doc = await this.prisma.document.findFirst({ where: { id: documentId, applicationId } });
    if (!doc) throw new NotFoundException("Document not found");
    return doc;
  }

  async list(applicationId: string, user: AuthUser) {
    await this.applicationFor(applicationId, user);
    const rows = await this.prisma.documentReading.findMany({ where: { document: { applicationId } }, orderBy: { createdAt: "asc" } });
    return { aiEnabled: this.aiEnabled, readings: rows.map((r) => ({ documentId: r.documentId, docType: r.docType, method: r.method, summary: r.summary, fields: r.fields, canAddToCam: Boolean(r.cam) || r.method === "local", addedToCamAt: r.appliedToCamAt, readAt: r.createdAt })) };
  }

  async readOne(applicationId: string, documentId: string, user: AuthUser) {
    await this.applicationFor(applicationId, user);
    const doc = await this.documentFor(applicationId, documentId);
    const saved = await this.readDocument(doc);
    await this.audit.record({ actor: user, action: AuditAction.CREATE, entity: "Document", entityId: documentId, entityLabel: `${doc.fileName} · read (${saved.method === "local" ? "on our server" : "AI"})` });
    return { documentId, docType: saved.docType, method: saved.method, summary: saved.summary, fields: saved.fields, canAddToCam: Boolean(saved.cam) };
  }

  /**
   * Run when the customer sends their form in: reads what they uploaded so staff open the file to answers, not a pile of PDFs.
   * It never throws and never touches the CAM; a file that cannot be read is simply left for staff to read by hand.
   */
  async readAfterSubmit(applicationId: string): Promise<void> {
    try {
      // The customer's identity papers fill their blank details, on our own server.
      for (const d of (await this.prisma.document.findMany({ where: { applicationId, category: { in: NEVER_READ_CATEGORIES } }, orderBy: { createdAt: "asc" }, take: 12 })) ?? []) {
        await this.idIntoApplicant(applicationId, d).catch((e: Error) => this.log.warn(`Could not read ${d.fileName}: ${e.message}`));
      }
      const docs = (await this.unreadNeeded(applicationId)).slice(0, MAX_AT_ONCE);
      for (const d of docs) {
        try {
          await this.readDocument(d);
        } catch (e) {
          this.log.warn(`Could not read ${d.fileName} on its own: ${(e as Error).message}`);
        }
      }
    } catch (e) {
      this.log.warn(`Automatic reading of an application's documents stopped: ${(e as Error).message}`);
    }
  }

  /**
   * Reads the bank statements on an application with OUR OWN statement reader only: nothing is sent to an outside AI. Each
   * one that reads is saved as a reading for staff to see. The one with the most months also goes into the lead's CAM, but only
   * while the CAM has no bank months of its own yet, so it never overwrites what a person entered. Never throws.
   */
  async readStatementsOnServer(applicationId: string, user: AuthUser): Promise<{ read: number; appliedToCam: boolean }> {
    let read = 0;
    let appliedToCam = false;
    try {
      const app = await this.prisma.application.findUnique({ where: { id: applicationId }, select: { leadId: true } });
      const docs = await this.prisma.document.findMany({ where: { applicationId, category: "Bank statement", reading: null }, orderBy: { createdAt: "asc" }, take: 12 });
      const found: { documentId: string; months: number; fill: CamPatch }[] = [];
      for (const d of docs) {
        try {
          const local = await this.tryStatement(await this.storage.get(d.objectKey), d.fileName);
          if (!local) continue;
          const summary = `Bank statement, ${local.analysis.monthsFound} month${local.analysis.monthsFound === 1 ? "" : "s"} read on our own server.`;
          await this.prisma.documentReading.upsert({
            where: { documentId: d.id },
            create: { documentId: d.id, docType: "BANK_STATEMENT", method: "local", summary, fields: statementFields(local.analysis) as unknown as Prisma.InputJsonValue, cam: local.fill as unknown as Prisma.InputJsonValue, model: null },
            update: {},
          });
          read++;
          found.push({ documentId: d.id, months: local.analysis.monthsFound, fill: local.fill as unknown as CamPatch });
        } catch (e) {
          this.log.warn(`Could not read the statement ${d.fileName} on our server: ${(e as Error).message}`);
        }
      }
      // The longest statement first, so its account takes the first table; the other account's months follow into the second.
      if (app?.leadId) {
        for (const one of found.sort((x, y) => y.months - x.months)) {
          const cam = await this.prisma.camCase.findUnique({ where: { leadId: app.leadId }, select: { data: true } });
          const fill = onlyBlanks(cam?.data, one.fill);
          if (!fill.filled.length) continue;
          await this.cam.save(app.leadId, { data: fill.patch }, user);
          await this.prisma.documentReading.update({ where: { documentId: one.documentId }, data: { appliedToCamAt: new Date() } });
          appliedToCam = true;
        }
      }
    } catch (e) {
      this.log.warn(`Reading the statements of an application stopped: ${(e as Error).message}`);
    }
    return { read, appliedToCam };
  }

  /**
   * A sanction letter that has been read fills the sanction's blank boxes, and the lender's own loan application number on the
   * file. Only blanks: a figure a person entered is never replaced. With no sanction on the file yet, one is started from the
   * letter, still waiting for a person to confirm it. Never throws.
   */
  private async fillSanction(applicationId: string, s: SanctionRead) {
    try {
      const app = await this.prisma.application.findUnique({ where: { id: applicationId }, select: { bankReferenceNo: true, sanction: { select: { id: true, sanctionedAmount: true, interestRate: true, tenureMonths: true, sanctionLetterNo: true, sanctionDate: true, validTill: true, processingFee: true, bankRm: true } } } });
      if (!app) return;
      if (!app.bankReferenceNo && s.loanApplicationNo) await this.prisma.application.update({ where: { id: applicationId }, data: { bankReferenceNo: s.loanApplicationNo } });
      const day = (d?: string) => (d ? new Date(`${d}T00:00:00.000Z`) : undefined);
      const read: Prisma.SanctionUncheckedUpdateInput = {
        ...(s.amount && { sanctionedAmount: s.amount }),
        ...(s.interestRate && { interestRate: s.interestRate }),
        ...(s.tenureMonths && { tenureMonths: s.tenureMonths }),
        ...(s.letterNo && { sanctionLetterNo: s.letterNo }),
        ...(s.sanctionDate && { sanctionDate: day(s.sanctionDate) }),
        ...(s.validTill && { validTill: day(s.validTill) }),
        ...(s.processingFee && { processingFee: s.processingFee }),
        ...(s.bankRm && { bankRm: s.bankRm }),
      };
      if (!Object.keys(read).length) return;
      if (!app.sanction) {
        await this.prisma.sanction.create({ data: { ...(read as Prisma.SanctionUncheckedCreateInput), applicationId, notes: "Started from the uploaded sanction letter (read by the AI): check every figure." } });
        return;
      }
      const have = app.sanction as unknown as Record<string, unknown>;
      const blanks = Object.fromEntries(Object.entries(read).filter(([k]) => have[k] === null || have[k] === undefined));
      if (Object.keys(blanks).length) await this.prisma.sanction.update({ where: { id: app.sanction.id }, data: blanks });
    } catch (e) {
      this.log.warn(`Could not fill the sanction from a letter: ${(e as Error).message}`);
    }
  }

  private async readDocument(doc: { id: string; applicationId?: string; category: string; fileName: string; objectKey: string; mimeType: string }) {
    const documentId = doc.id;
    if (NEVER_READ_CATEGORIES.includes(doc.category)) throw new BadRequestException("Identity papers (KYC) are not read by the AI. The customer types those numbers themselves.");
    const buffer = await this.storage.get(doc.objectKey);

    let reading: Reading;
    let method: "local" | "ai" = "ai";
    let cam: CamPatch | null = null;
    let model: string | null = null;

    // A statement we can read ourselves never leaves our server.
    const local = await this.tryStatement(buffer, doc.fileName);
    if (local) {
      method = "local";
      reading = { docType: "BANK_STATEMENT", summary: `Bank statement, ${local.analysis.monthsFound} month${local.analysis.monthsFound === 1 ? "" : "s"} read on our own server.`, fields: statementFields(local.analysis), cam: null };
      cam = local.fill as unknown as CamPatch;
    } else {
      if (doc.mimeType.startsWith("image/") || (doc.mimeType === "application/pdf" && (await isScannedPdf(buffer)))) {
        const seen = await readIdText(buffer, doc.mimeType).catch(() => "");
        if (looksLikeIdentityPaper(seen)) throw new BadRequestException("This looks like an identity paper, so it is not read by the AI.");
      }
      const ai = await this.readWithAi(buffer, doc.mimeType, doc.fileName);
      await this.markRead(doc.objectKey);
      reading = ai.reading;
      cam = ai.reading.cam;
      model = ai.model;
    }

    const data = { docType: reading.docType, method, summary: reading.summary, fields: reading.fields as unknown as Prisma.InputJsonValue, cam: (cam ?? Prisma.JsonNull) as Prisma.InputJsonValue, model, appliedToCamAt: null };
    const saved = await this.prisma.documentReading.upsert({ where: { documentId }, create: { documentId, ...data }, update: data });
    if (reading.docType === "SANCTION_LETTER" && reading.sanction && doc.applicationId) await this.fillSanction(doc.applicationId, reading.sanction);
    return saved;
  }

  /** Reads every document not yet read, a few at a time, skipping identity papers. One failing file does not stop the rest. */
  async readAll(applicationId: string, user: AuthUser) {
    await this.applicationFor(applicationId, user);
    const docs = (await this.unreadNeeded(applicationId)).slice(0, MAX_AT_ONCE);
    const results: { documentId: string; fileName: string; ok: boolean; error?: string }[] = [];
    for (const d of docs) {
      try {
        await this.readOne(applicationId, d.id, user);
        results.push({ documentId: d.id, fileName: d.fileName, ok: true });
      } catch (e) {
        results.push({ documentId: d.id, fileName: d.fileName, ok: false, error: (e as Error).message });
      }
    }
    return { read: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok), left: (await this.unreadNeeded(applicationId)).length };
  }

  /** The same stored file can sit on a lead and on its application, so both are looked at. */
  private async readBefore(objectKey: string) {
    const where = { objectKey, aiReadAt: { not: null } };
    const [a, b] = await Promise.all([this.prisma.document?.findFirst?.({ where, select: { id: true } }), this.prisma.leadFile?.findFirst?.({ where, select: { id: true } })]);
    return Boolean(a || b);
  }

  private async markRead(objectKey: string) {
    const args = { where: { objectKey }, data: { aiReadAt: new Date() } };
    await Promise.all([this.prisma.document?.updateMany?.(args), this.prisma.leadFile?.updateMany?.(args)]);
  }

  private async unreadNeeded(applicationId: string) {
    const docs = (await this.prisma.document.findMany({ where: { applicationId, category: { notIn: NEVER_READ_CATEGORIES }, reading: null }, orderBy: { createdAt: "asc" } })) ?? [];
    return docs.filter((d) => !d.aiReadAt && neededForCam(d.category, d.fileName));
  }

  /** Puts what was read into the lead's CAM. Staff pressed the button, so these boxes take the document's figures. */
  async addToCam(applicationId: string, documentId: string, user: AuthUser, ip?: string) {
    const app = await this.applicationFor(applicationId, user);
    if (!app.leadId) throw new BadRequestException("This application has no lead, so there is no CAM to put it in.");
    const doc = await this.documentFor(applicationId, documentId);
    const reading = await this.prisma.documentReading.findUnique({ where: { documentId } });
    if (!reading?.cam) throw new BadRequestException("Nothing from this document can go into the CAM.");
    // A statement is added beside what is there, to its own account's table, and never over another account's months.
    const patch = reading.cam as unknown as CamPatch;
    const data = patch.banking?.accountRef ? onlyBlanks((await this.prisma.camCase.findUnique({ where: { leadId: app.leadId }, select: { data: true } }))?.data, patch).patch : patch;
    await this.cam.save(app.leadId, { data }, user, ip);
    await this.prisma.documentReading.update({ where: { documentId }, data: { appliedToCamAt: new Date() } });
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "Document", entityId: documentId, entityLabel: `${doc.fileName} · added to the CAM`, ip });
    return { ok: true };
  }

  private async tryStatement(buffer: Buffer, fileName: string) {
    try {
      return await readStatement(buffer, fileName);
    } catch (e) {
      // Not a readable statement: a scan, a photo, or not a statement at all. The AI is the next step.
      if (!(e instanceof StatementError)) this.log.warn(`Statement reader failed unexpectedly: ${(e as Error).message}`);
      return null;
    }
  }

  private async readWithAi(buffer: Buffer, mime: string, fileName: string): Promise<{ reading: Reading; model: string }> {
    if (!this.aiEnabled) throw new BadRequestException("The AI reader is not switched on: the OpenAI key is missing on the server.");
    if (!AI_MIMES.has(mime)) throw new BadRequestException("The AI can read PDFs and pictures (JPG, PNG, WebP). For a statement in another format, upload the PDF, Excel or CSV from net banking.");
    if (buffer.length > MAX_AI_BYTES) throw new BadRequestException("That file is too big for the AI to read (20 MB at most).");
    const uri = `data:${mime};base64,${buffer.toString("base64")}`;
    const content: Record<string, unknown>[] = [
      { type: "input_text", text: readingPrompt() },
      mime === "application/pdf" ? { type: "input_file", filename: fileName.slice(0, 100), file_data: uri } : { type: "input_image", image_url: uri },
    ];
    const model = this.config.get<string>("DOC_READER_MODEL")?.trim() || this.config.get<string>("OFFER_READER_MODEL")?.trim() || "gpt-4.1-mini";
    const payload = JSON.stringify({ model, input: [{ role: "user", content }], text: { format: { type: "json_object" } }, temperature: 0, max_output_tokens: 4000 });
    let res: Response | undefined;
    // A connection that was open for a while is sometimes cut as it is reused ("fetch failed"). That is not an answer, so try again.
    for (let attempt = 1; attempt <= 3 && !res; attempt++) {
      try {
        res = await fetch("https://api.openai.com/v1/responses", {
          method: "POST",
          headers: { authorization: `Bearer ${this.config.get<string>("OPENAI_API_KEY")}`, "content-type": "application/json" },
          body: payload,
          signal: AbortSignal.timeout(180_000),
        });
      } catch (err) {
        const timedOut = (err as Error).name === "TimeoutError" || (err as Error).name === "AbortError";
        this.log.warn(`Reading a document failed (try ${attempt}): ${(err as Error).message}${(err as { cause?: { code?: string } }).cause?.code ? ` [${(err as { cause: { code: string } }).cause.code}]` : ""}`);
        if (timedOut || attempt === 3) throw new BadGatewayException("The reader did not answer in time. Try again.");
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
    if (!res) throw new BadGatewayException("The reader did not answer. Try again.");
    if (!res.ok) {
      const why = await res.text().catch(() => "");
      this.log.error(`The AI refused a document (${res.status}): ${why.slice(0, 200)}`);
      // not the file's fault: say so, so nobody goes looking for a clearer picture
      if (/insufficient_quota/.test(why)) throw new BadGatewayException("The AI reader has run out of credit. Add credits to the OpenAI account, then press the button again.");
      if (res.status === 429) throw new BadGatewayException("The AI reader is busy. Wait a minute and press the button again.");
      throw new BadGatewayException("The reader could not read that file. Try a clearer picture or PDF.");
    }
    const body = (await res.json()) as { output?: { content?: { type?: string; text?: string }[] }[] };
    const out = (body.output ?? []).flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text;
    let parsed: unknown;
    try {
      parsed = JSON.parse(out ?? "");
    } catch {
      throw new BadGatewayException("The reader gave an answer that could not be used. Try again.");
    }
    return { reading: normaliseReading(parsed), model };
  }
}
