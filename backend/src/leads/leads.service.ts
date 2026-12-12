import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { otherNote } from "../common/other-note";
import { teamSummary } from "../whatsapp/intake/team-summary";
import { leadOrderBy } from "./lead-sort";
import { archivedByMap, averageDays, daysInPipeline, lostReasons } from "./archive-view";
import { channelFromUtm, cleanLandingPage, cleanTag } from "../marketing/channel.util";
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, type OnApplicationBootstrap } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { checkFollowUpToken } from "./follow-up-token";
import { answersFromDetail, mergeAnswers, slug } from "./lead-answers";
import { dayOf, monthSpan, onDays } from "./follow-up-days";
import { CIBIL_FORMS, serviceFromAnswers, serviceFromDetail, serviceList, type Service } from "./ca-legal-lead";
import { parseBatchFile, type BatchOptions, type BatchRow } from "./lead-batch";
import { sanitiseQuestionnaire } from "./questionnaire-data";
import { mergeSeed, otherAnswers, questionnaireFromAnswers } from "./questionnaire-from-answers";
import { consentFrom } from "../common/consent";
import { AuditAction, AuditActorType, EmploymentType, LeadSegment, LeadStatus, Prisma, Role, SubmissionOutcome } from "@prisma/client";
import { classifyLead, missingForMeeting } from "./lead-segment";
import { entryCount, isFuller, nameTokens, namesMatch, type Entry } from "./lead-dedupe";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.decorators";
import { AuditService, diff } from "../audit/audit.service";
import { LeadAssignmentService } from "../teams/lead-assignment.service";
import { LeadSourcesService } from "../lead-sources/lead-sources.service";
import { buildLeadTemplate, parseLeadFile } from "./lead-import";
import { readCityRows, scanCityFile } from "./city-import";
import { SettingsService } from "../settings/settings.service";
import { rangeFilter, resolveRange } from "../common/date.util";
import { BulkAssignDto,
  BulkLeadsDto,
  CreateFollowUpDto,
  CreateLeadDto,
  ListArchivedLeadsQuery,
  ListLeadsQuery,
  LeadFollowUpDto,
  PublicLeadDto,
  UpdateLeadDto,
} from "./dto/lead.dto";
import { EventsService } from "../events/events.service";
import { StorageService } from "../documents/storage.service";
import { detectFile, safeFileName } from "../documents/file-sniff";
import { classifyDocument } from "../documents/document-kinds";
import { randomUUID } from "crypto";
import { answersByKey, checkAnswer, leadFacts, loanFor, nextQuestions } from "../whatsapp/intake/intake.engine";

/** The website's partner forms, by the source each posts under. */
const PARTNER_FORMS: Record<string, string> = {
  "partner-enquiry": "agent",
  "partner-builder": "builder",
  "partner-freelancer": "freelancer",
};

const LIST_INCLUDE = {
  loanProduct: { select: { id: true, name: true, slug: true } },
  assignedOfficer: { select: { id: true, name: true } },
  assignedManager: { select: { id: true, name: true } },
  sourcingPartner: { select: { id: true, name: true } },
  // Every loan the lead asked for, with its own amount (shown in the Loan column).
  requirements: { select: { id: true, productName: true, amount: true, loanProductId: true }, orderBy: { createdAt: "asc" as const }, take: 8 },
} satisfies Prisma.LeadInclude;

/** The newest logged call or note, shown on the list as "Last contact". */
const LAST_CONTACT = {
  followUps: { select: { createdAt: true }, orderBy: { createdAt: "desc" as const }, take: 1 },
  _count: { select: { followUps: true } },
} satisfies Prisma.LeadInclude;

/** The fields the segment rules read. */
const SEGMENT_SELECT = {
  id: true,
  status: true,
  loanProductId: true,
  amount: true,
  city: true,
  employmentType: true,
  monthlyIncome: true,
  documentsStatus: true,
  nextFollowUpAt: true,
  serviceDivision: true,
  serviceName: true,
  segment: true,
  segmentLocked: true,
  segmentNote: true,
} satisfies Prisma.LeadSelect;

type Db = PrismaService | Prisma.TransactionClient;

/** The first six (shown as tabs) arranged in the loan list's own order; the rest follow as they came. */
function inTabOrder<T extends { loanProductId: string }>(busiest: T[], place: Map<string, number>): T[] {
  const tabs = busiest.slice(0, 6).sort((a, b) => (place.get(a.loanProductId) ?? 0) - (place.get(b.loanProductId) ?? 0));
  return [...tabs, ...busiest.slice(6)];
}

/** Text boxes on the lead form: emptying one clears the value. */
const CLEARABLE_TEXT = ["email", "city", "secondaryPhone", "pan", "address", "pincode", "employerName", "designation", "workLocation", "officialEmail", "notes"] as const;

/** A PAN number is shown by its last four characters in the audit log. */
function maskPan(changes: ReturnType<typeof diff>) {
  const pan = changes?.pan;
  if (!changes || !pan) return changes;
  const last4 = (v: unknown) => (typeof v === "string" && v ? `••••${v.slice(-4)}` : null);
  return { ...changes, pan: { from: last4(pan.from), to: last4(pan.to) } };
}

/** Form questions that ask which kind of loan it is, whatever each loan's form words them as. */
const LOAN_TYPE_QUESTION = /(type|kind) of (home |business |personal |education |car |used car |new car )?loan|which loan|loan type|loan product/i;

/** The questionnaire answers a sheet brings, cleaned like the ones typed on a call. Unreadable text is left out. */
function importedQuestionnaire(raw: string | undefined): Prisma.InputJsonValue | undefined {
  if (!raw) return undefined;
  try {
    return sanitiseQuestionnaire(JSON.parse(raw)) as unknown as Prisma.InputJsonValue;
  } catch {
    return undefined;
  }
}

@Injectable()
export class LeadsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(LeadsService.name);

  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private settings: SettingsService,
    private assignment: LeadAssignmentService,
    private sources: LeadSourcesService,
    private config: ConfigService,
    private events: EventsService,
    private storage: StorageService,
  ) {}

  /** Advisors see their own leads and managers and admins see everything, unless an admin set a person's view ("OWN" or "ALL"). */
  private scopeFor(user: AuthUser): Prisma.LeadWhereInput {
    const own = user.leadView === "OWN" || (user.leadView !== "ALL" && user.role === Role.ADVISOR);
    return own ? { assignedOfficerId: user.id } : {};
  }

  private async resolveProductId(slug?: string) {
    if (!slug) return undefined;
    const product = await this.prisma.loanProduct.findUnique({ where: { slug } });
    return product?.id;
  }

  /** The tracking tags a lead arrived with, cleaned, plus the channel they point to. */
  private attribution(dto: PublicLeadDto & { channel?: string; campaign?: string }) {
    const utmSource = cleanTag(dto.utmSource);
    const utmMedium = cleanTag(dto.utmMedium);
    return {
      utmSource,
      utmMedium,
      utmContent: cleanTag(dto.utmContent),
      utmTerm: cleanTag(dto.utmTerm, 200),
      landingPage: cleanLandingPage(dto.landingPage),
      campaign: cleanTag(dto.campaign) ?? cleanTag(dto.utmCampaign),
      // A channel chosen by staff wins; otherwise it is read from the tracking tags.
      channel: cleanTag(dto.channel, 60) ?? channelFromUtm(utmSource, utmMedium) ?? undefined,
    };
  }

  /**
   * Works out the lead's segment and saves it when it changed. A lead staff pinned keeps its segment
   * until they hand it back, unless it gets closed (a closed lead has none).
   */
  async refreshSegment(id: string, db: Db = this.prisma) {
    const lead = await db.lead.findUnique({ where: { id }, select: SEGMENT_SELECT });
    if (!lead) return;
    const closed = lead.status === LeadStatus.CONVERTED || lead.status === LeadStatus.LOST;
    if (lead.segmentLocked && !closed) return;
    const { segment, note } = classifyLead(lead);
    if (segment === lead.segment && note === lead.segmentNote && !(closed && lead.segmentLocked)) return;
    await db.lead.update({ where: { id }, data: { segment, segmentNote: note, ...(closed && { segmentLocked: false }) } });
  }

  /** Who or what the leads were sourced by (the names typed on them or brought in from sheets), busiest first. */
  async sourcedBy(user: AuthUser): Promise<string[]> {
    const rows = await this.prisma.lead.groupBy({
      by: ["channel"],
      where: { ...this.scopeFor(user), archivedAt: null, channel: { not: null } },
      _count: { _all: true },
      orderBy: { channel: "asc" },
    });
    return rows.sort((a, b) => b._count._all - a._count._all).flatMap((r) => (r.channel ? [r.channel] : []));
  }

  /** The CA and legal services offered, as the website lists them. */
  async caLegalServices(): Promise<Service[]> {
    const rows = await this.prisma.siteContent.findMany({ where: { key: { in: ["services", "caLegal"] } } });
    const saved = new Map(rows.map((r) => [r.key, r.value]));
    const file = [join(process.cwd(), "prisma", "site-content.defaults.json"), join(__dirname, "..", "..", "prisma", "site-content.defaults.json")].find((f) => existsSync(f));
    const shipped = file ? (JSON.parse(readFileSync(file, "utf8")) as { services?: Record<string, object> }).services : {};
    return serviceList({ ...shipped, ...(saved.get("services") as Record<string, object> | undefined) }, saved.get("caLegal"));
  }

  /** Counts per segment for the Leads page chips: open, unarchived leads the caller may see. */
  async segmentCounts(user: AuthUser) {
    const rows = await this.prisma.lead.groupBy({
      by: ["segment"],
      where: { ...this.scopeFor(user), archivedAt: null, segment: { not: null } },
      _count: { _all: true },
    });
    const counts = { HOT: 0, WARM: 0, FOLLOW_UP: 0, COLD: 0, followUpsDue: 0, chatbot: 0 };
    for (const r of rows) if (r.segment) counts[r.segment] = r._count._all;
    counts.followUpsDue = await this.prisma.lead.count({
      where: { ...this.scopeFor(user), archivedAt: null, segment: { not: null }, nextFollowUpAt: { lte: new Date() } },
    });
    // People who confirmed their number with a code to use the website chat, whatever their segment.
    counts.chatbot = await this.prisma.lead.count({
      where: { ...this.scopeFor(user), archivedAt: null, chatVerifiedAt: { not: null } },
    });
    return counts;
  }

  /** Leads that existed before segments did, or came in through a path that missed one, get theirs on start-up. */
  onApplicationBootstrap() {
    void this.backfillSegments().catch((e: unknown) =>
      this.logger.warn(`Could not work out lead segments: ${e instanceof Error ? e.message : String(e)}`),
    );
  }

  async backfillSegments() {
    for (;;) {
      const batch = await this.prisma.lead.findMany({
        where: { segment: null, segmentLocked: false, archivedAt: null, status: { notIn: [LeadStatus.CONVERTED, LeadStatus.LOST] } },
        select: { id: true },
        take: 200,
      });
      if (batch.length === 0) return;
      for (const { id } of batch) await this.refreshSegment(id);
    }
  }

  /**
   * Intake from the public website, WhatsApp flow and AI telecaller. Every entry is logged
   * as received; the same person filling a form twice still ends up as one lead:
   *  - same phone + matching name as an open lead → merged into it (the fuller entry wins),
   *  - same phone but a different name → its own lead, flagged as a shared phone.
   * Closed leads (converted, lost, archived) never absorb a new entry: that is a new enquiry.
   */
  async intake(dto: PublicLeadDto) {
    const product = dto.productSlug
      ? await this.prisma.loanProduct.findUnique({ where: { slug: dto.productSlug }, select: { id: true, name: true } })
      : null;
    const incoming: Entry = {
      name: dto.name.trim(),
      phone: dto.phone,
      email: dto.email?.trim().toLowerCase() || null,
      city: dto.city?.trim() || null,
      loanType: product?.name ?? null,
      amount: dto.amount ?? null,
      detail: dto.detail?.trim() || null,
    };
    const attribution = this.attribution({ ...dto, channel: undefined, campaign: undefined });

    const result = await this.prisma.$transaction(async (tx) => {
      // Two copies of one form arriving together must not both create a lead.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${dto.phone}))`;

      const open = await tx.lead.findMany({
        where: { phone: dto.phone, archivedAt: null, status: { notIn: [LeadStatus.CONVERTED, LeadStatus.LOST] } },
        include: { loanProduct: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
      });
      const same = open.find((l) => namesMatch(l.name, incoming.name));

      const log = (outcome: SubmissionOutcome, leadId: string, sharedPhone = false) =>
        tx.websiteSubmission.create({
          data: {
            form: dto.source,
            name: incoming.name,
            phone: incoming.phone,
            email: incoming.email,
            city: incoming.city,
            loanType: product?.name ?? null,
            amount: dto.amount,
            detail: incoming.detail,
            landingPage: attribution.landingPage,
            entries: entryCount(incoming),
            outcome,
            sharedPhone,
            leadId,
          },
        });

      if (!same) {
        const lead = await tx.lead.create({
          data: {
            ...attribution,
            name: incoming.name,
            phone: dto.phone,
            email: incoming.email,
            city: incoming.city,
            source: dto.source,
            ...(dto.source === "ca-legal-enquiry" && serviceFromDetail(incoming.detail, await this.caLegalServices())),
            ...(CIBIL_FORMS[dto.source] && !product && { serviceDivision: "CIBIL", serviceName: CIBIL_FORMS[dto.source] }),
            loanProductId: product?.id,
            amount: dto.amount,
            notes: incoming.detail,
            assignedOfficerId: (await this.assignment.pickOfficer(tx, {})) ?? undefined,
          },
          select: { id: true, leadNo: true },
        });
        await log(SubmissionOutcome.NEW_LEAD, lead.id, open.length > 0);
        const rows = mergeAnswers(dto.answers, answersFromDetail(dto.detail));
        await this.saveAnswers(tx, lead.id, dto.source, rows);
        await this.recordPartnerApplication(tx, dto, lead.id, rows);
        await this.refreshSegment(lead.id, tx);
        return { id: lead.id, leadNo: lead.leadNo, isNew: true };
      }

      const stored: Entry = {
        name: same.name,
        phone: same.phone,
        email: same.email,
        city: same.city,
        loanType: same.loanProduct?.name,
        amount: same.amount?.toString(),
        detail: same.notes,
      };
      if (!isFuller(incoming, stored)) {
        if (!same.serviceDivision) {
          if (dto.source === "ca-legal-enquiry") await tx.lead.update({ where: { id: same.id }, data: serviceFromDetail(incoming.detail, await this.caLegalServices()) });
          else if (CIBIL_FORMS[dto.source]) await tx.lead.update({ where: { id: same.id }, data: { serviceDivision: "CIBIL", serviceName: CIBIL_FORMS[dto.source] } });
        }
        await log(SubmissionOutcome.DUPLICATE_KEPT, same.id);
        // A partner form is still a sign-up, even from someone whose lead already holds these details.
        await this.recordPartnerApplication(tx, dto, same.id, mergeAnswers(dto.answers, answersFromDetail(dto.detail)));
        return { id: same.id, leadNo: same.leadNo };
      }

      // The fuller entry fills in or replaces what the lead holds. Anything it left blank, and everything
      // staff own (status, owner, follow-ups), stays as it was.
      const data = {
        name: nameTokens(incoming.name).length >= nameTokens(same.name).length ? incoming.name : undefined,
        email: incoming.email ?? undefined,
        city: incoming.city ?? undefined,
        // A different loan from the same person is a second requirement, never a replacement of the first.
        loanProductId: same.loanProductId ?? product?.id,
        amount: !same.loanProductId || same.loanProductId === product?.id ? dto.amount : undefined,
        notes:
          incoming.detail && !same.notes?.includes(incoming.detail)
            ? [same.notes, incoming.detail].filter(Boolean).join("\n— Sent again from the website: ")
            : undefined,
        utmSource: same.utmSource ?? attribution.utmSource,
        utmMedium: same.utmMedium ?? attribution.utmMedium,
        channel: same.channel ?? attribution.channel,
        landingPage: same.landingPage ?? attribution.landingPage,
        // someone already on the books who now sends a CA, legal or CIBIL form is tagged for it
        ...(!same.serviceDivision && dto.source === "ca-legal-enquiry" && serviceFromDetail(incoming.detail, await this.caLegalServices())),
        ...(!same.serviceDivision && CIBIL_FORMS[dto.source] && { serviceDivision: "CIBIL", serviceName: CIBIL_FORMS[dto.source] }),
      } satisfies Prisma.LeadUncheckedUpdateInput;
      await tx.lead.update({ where: { id: same.id }, data });
      await this.refreshSegment(same.id, tx);
      await log(SubmissionOutcome.DUPLICATE_UPDATED, same.id);
      const rows = mergeAnswers(dto.answers, answersFromDetail(dto.detail));
      await this.saveAnswers(tx, same.id, dto.source, rows);
      await this.recordPartnerApplication(tx, dto, same.id, rows);
      await this.audit.recordUpdate({
        actor: { name: "Website form" },
        actorType: AuditActorType.CLIENT,
        entity: "Lead",
        entityId: same.id,
        entityLabel: `${same.name} · sent the form again with more details`,
        changes: diff({ ...same, loanProductId: same.loanProductId }, data),
      });
      return { id: same.id, leadNo: same.leadNo };
    });
    // Every loan this person asked for, each with its own amount (the same loan sent twice is still one). Same for every source.
    const asked = dto.needs?.length ? dto.needs : product ? [{ productSlug: dto.productSlug, name: product.name, amount: dto.amount }] : [];
    if (asked.length) await this.addRequirements(result.id, asked.map((n) => ({ slug: n.productSlug ?? null, name: n.name ?? n.productSlug ?? "Loan", amount: n.amount ?? null })), dto.source, { refresh: true });
    // Only a genuinely new lead is announced; a form sent twice is not a second enquiry.
    if ('isNew' in result && result.isNew) this.events.emit("LEAD_CREATED", { leadId: result.id });
    return result;
  }

  /** A partner form (Agent, Builder, Freelancer) also files a sign-up the team can approve into the partner roster. */
  private async recordPartnerApplication(
    db: Prisma.TransactionClient,
    dto: PublicLeadDto,
    leadId: string,
    answers: { key: string; label: string; value: string }[],
  ) {
    const kind = PARTNER_FORMS[dto.source];
    if (!kind) return;
    const volumeKey = /refer|month|buyer|volume/;
    const organisation = answers.find((a) => !/^(city|email|message)$/.test(a.key) && !volumeKey.test(a.key))?.value;
    const data = {
      kind,
      name: dto.name.trim(),
      email: dto.email?.trim().toLowerCase() || undefined,
      city: dto.city?.trim() || answers.find((a) => a.key === "city")?.value,
      organisation,
      // A form's free message is appended to its last answer; the answer is the part before it.
      volume: answers.find((a) => volumeKey.test(a.key))?.value.split(" — ")[0],
      message: dto.detail?.trim().slice(0, 2000) || undefined,
      leadId,
    };
    const open = await db.partnerApplication.findFirst({
      where: { phone: dto.phone, kind, status: { in: ["NEW", "CONTACTED"] } },
      orderBy: { createdAt: "desc" },
    });
    if (open) await db.partnerApplication.update({ where: { id: open.id }, data });
    else await db.partnerApplication.create({ data: { ...data, phone: dto.phone } });
  }

  /** Keeps a form's answers as rows, one per question. Sending the same question again updates it. */
  private async saveAnswers(
    db: Prisma.TransactionClient | PrismaService,
    leadId: string,
    stage: string,
    answers: { key: string; label: string; value: string }[],
  ) {
    for (const a of answers) {
      await db.leadAnswer.upsert({
        where: { leadId_key: { leadId, key: a.key } },
        create: { leadId, stage, key: a.key, label: a.label, value: a.value },
        update: { stage, label: a.label, value: a.value },
      });
    }
  }

  /**
   * The optional second form: the visitor's extra answers go into the notes of the lead they just made, so the
   * team sees one record, not two. Employment type and income fill in only when staff have not set them.
   */
  async addWebsiteDetails(id: string, dto: LeadFollowUpDto) {
    if (!checkFollowUpToken(id, dto.token, this.config.getOrThrow<string>("JWT_SECRET"))) {
      throw new ForbiddenException("This link has expired. Please send the form again.");
    }
    const lead = await this.prisma.lead.findUnique({ where: { id } });
    if (!lead || lead.archivedAt) throw new NotFoundException("Lead not found");
    const detail = dto.detail.trim();
    if (!lead.notes?.includes(detail)) {
      await this.prisma.lead.update({
        where: { id },
        data: {
          notes: [lead.notes, `— More details from the website:\n${detail}`].filter(Boolean).join("\n"),
          ...(dto.employmentType && !lead.employmentType && { employmentType: dto.employmentType }),
          ...(dto.monthlyIncome && !lead.monthlyIncome && { monthlyIncome: dto.monthlyIncome }),
        },
      });
      await this.saveAnswers(this.prisma, id, "form-2", mergeAnswers(dto.answers, answersFromDetail(detail)));
      await this.refreshSegment(id);
      await this.audit.recordUpdate({
        actor: { name: "Website form" },
        actorType: AuditActorType.CLIENT,
        entity: "Lead",
        entityId: id,
        entityLabel: `#${lead.leadNo} ${lead.name} · added the optional detailed form`,
        changes: { notes: { from: null, to: "More details added" } },
      });
    }
    return { ok: true };
  }

  /**
   * A customer already on file asks for another product. Their enquiries stay apart (one lead per product, so each has its own
   * form, CAM and lenders) but the second starts with what we already know, and each lead notes the other.
   */
  async startAnotherEnquiry(fromLeadId: string, productSlug: string, carry: { key: string; label: string; value: string }[]) {
    const from = await this.prisma.lead.findUnique({
      where: { id: fromLeadId },
      select: { id: true, leadNo: true, name: true, phone: true, email: true, city: true, source: true, channel: true, notes: true, assignedOfficerId: true, assignedManagerId: true, employmentType: true, employmentOther: true, monthlyIncome: true, employerName: true },
    });
    if (!from) throw new NotFoundException("Lead not found");
    const product = await this.prisma.loanProduct.findUnique({ where: { slug: productSlug }, select: { id: true, name: true } });
    if (!product) throw new BadRequestException("Unknown loan product");
    const created = await this.prisma.lead.create({
      data: {
        name: from.name,
        phone: from.phone,
        email: from.email,
        city: from.city,
        source: from.source,
        channel: from.channel,
        loanProductId: product.id,
        employmentType: from.employmentType,
        employmentOther: from.employmentOther,
        monthlyIncome: from.monthlyIncome,
        employerName: from.employerName,
        assignedOfficerId: from.assignedOfficerId,
        assignedManagerId: from.assignedManagerId,
        notes: `Second enquiry from the same customer on WhatsApp (the first is lead #${from.leadNo}). Started with what they had already shared.`,
      },
      select: { id: true, leadNo: true },
    });
    await this.saveAnswers(this.prisma, created.id, "whatsapp", carry);
    await this.mirrorPrimaryRequirement(created.id);
    await this.prisma.lead.update({ where: { id: from.id }, data: { notes: [from.notes, `They also asked for a ${product.name} (lead #${created.leadNo}).`].filter(Boolean).join("\n") } });
    await this.refreshSegment(created.id);
    this.events.emit("LEAD_CREATED", { leadId: created.id });
    return { id: created.id, leadNo: created.leadNo };
  }

  async create(dto: CreateLeadDto, user: AuthUser) {
    const creatorOwns = user.role === Role.ADVISOR && this.settings.get<boolean>("pipeline.autoAssignToCreator");
    const officerId =
      dto.assignedOfficerId ??
      (creatorOwns ? user.id : undefined) ??
      (await this.assignment.pickOfficer(this.prisma, { sourcingPartnerId: dto.sourcingPartnerId })) ??
      undefined;
    const created = await this.prisma.lead.create({
      data: {
        name: dto.name.trim(),
        phone: dto.phone,
        email: dto.email?.trim().toLowerCase(),
        city: dto.city?.trim(),
        address: dto.address?.trim() || undefined,
        source: dto.source,
        loanProductId: await this.resolveProductId(dto.productSlug),
        amount: dto.amount,
        notes: dto.detail,
        ...this.attribution(dto),
        // Every lead says where it came from: a person adding one by hand who does not pick a source gets "Manual entry".
        channel: this.attribution(dto).channel ?? "Manual entry",
        sourcingPartnerId: dto.sourcingPartnerId,
        // An advisor creating a lead owns it unless someone else is named.
        assignedOfficerId: officerId,
        assignedManagerId: dto.assignedManagerId,
        nextFollowUpAt: dto.nextFollowUpAt,
        employmentType: dto.employmentType,
        employmentOther: otherNote(dto.employmentType, dto.employmentOther),
        monthlyIncome: dto.monthlyIncome,
        meetingMode: dto.meetingMode,
        meetingPlace: dto.meetingPlace,
        documentsStatus: dto.documentsStatus,
      },
      include: LIST_INCLUDE,
    });
    await this.mirrorPrimaryRequirement(created.id);
    await this.refreshSegment(created.id);
    this.events.emit("LEAD_CREATED", { leadId: created.id });
    return this.prisma.lead.findUniqueOrThrow({ where: { id: created.id }, include: LIST_INCLUDE });
  }

  /** The form questions people have answered, most common first, for the leads filter. Only on leads this person may see. */
  async answerQuestions(user: AuthUser) {
    const rows = await this.prisma.leadAnswer.groupBy({
      by: ["label"],
      where: { lead: { ...this.scopeFor(user), archivedAt: null } },
      _count: { label: true },
      orderBy: { _count: { label: "desc" } },
      take: 80,
    });
    return rows.map((r) => ({ question: r.label, count: r._count.label }));
  }

  /**
   * The answers actually given to one form question (any loan, any route: website, WhatsApp, phone or staff), most common first.
   * A question about the type of loan also counts the loan the lead itself is for, so "Home Loan" is found whichever way it was said.
   */
  async answerValues(question: string, user: AuthUser) {
    const q = question.trim();
    if (!q) return [];
    const scope = { ...this.scopeFor(user), archivedAt: null };
    const rows = await this.prisma.leadAnswer.groupBy({
      by: ["value"],
      where: { label: { equals: q, mode: "insensitive" }, lead: scope },
      _count: { value: true },
      orderBy: { _count: { value: "desc" } },
      take: 60,
    });
    const out = new Map<string, number>(rows.map((r) => [r.value, r._count.value]));
    if (LOAN_TYPE_QUESTION.test(q)) {
      const loans = await this.prisma.lead.groupBy({ by: ["loanProductId"], where: { ...scope, loanProductId: { not: null } }, _count: { _all: true } });
      const names = await this.prisma.loanProduct.findMany({ where: { id: { in: loans.map((l) => l.loanProductId!).filter(Boolean) } }, select: { id: true, name: true } });
      for (const l of loans) {
        const name = names.find((n) => n.id === l.loanProductId)?.name;
        if (name) out.set(name, (out.get(name) ?? 0) + l._count._all);
      }
    }
    return [...out.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([value, count]) => ({ value, count }));
  }

  /** How many follow-ups fall on each day of a month, for the calendar on the Leads page. */
  async followUpDays(month: string, user: AuthUser) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException("Give the month as 2026-12.");
    const rows = await this.prisma.lead.findMany({
      where: {
        ...this.scopeFor(user),
        archivedAt: null,
        nextFollowUpAt: monthSpan(month),
        ...(this.settings.get<boolean>("teams.hideClosedLeads") && { status: { notIn: [LeadStatus.CONVERTED, LeadStatus.LOST] } }),
      },
      select: { nextFollowUpAt: true },
    });
    const days: Record<string, number> = {};
    for (const r of rows) days[dayOf(r.nextFollowUpAt!)] = (days[dayOf(r.nextFollowUpAt!)] ?? 0) + 1;
    return days;
  }

  /** What the Leads list shows for these filters. Bulk assign uses the same, so it changes exactly what is on screen. */
  private listWhere(query: ListLeadsQuery, user: AuthUser): Prisma.LeadWhereInput {
    return {
      ...this.scopeFor(user),
      archivedAt: query.archived === "true" ? { not: null } : null,
      // Closed leads stay out of the working list unless a status is picked (Teams → Hide closed leads).
      ...(query.status
        ? { status: query.status }
        : this.settings.get<boolean>("teams.hideClosedLeads") && query.archived !== "true"
          ? { status: { notIn: [LeadStatus.CONVERTED, LeadStatus.LOST] } }
          : {}),
      ...(query.segment && { segment: query.segment }),
      // Capitalisation is ignored: the Dashboard groups "Website" and "website" as one source.
      ...(query.source && { source: { equals: query.source, mode: "insensitive" as const } }),
      // Each of these is its own condition (AND), so a search box and these never cancel one another.
      AND: [
        ...(query.service ? [{ serviceDivision: query.service === "any" ? { not: null } : { in: query.service === "CIBIL" ? ["CIBIL"] : [query.service, "CA & Legal"] } }] : []),
        ...(query.followUpDates ? [{ OR: onDays(query.followUpDates) }] : []),
        // a lead that wants several loans shows under each of them
        ...(query.loanProductId ? [{ OR: [{ loanProductId: query.loanProductId }, { requirements: { some: { loanProductId: query.loanProductId } } }] }] : []),
        ...(query.question
          ? [
              {
                OR: [
                  {
                    answers: {
                      some: {
                        label: { equals: query.question, mode: "insensitive" as const },
                        ...(query.answer && { value: { contains: query.answer, mode: "insensitive" as const } }),
                      },
                    },
                  },
                  // asked about the type of loan: the loan the lead itself is for counts as an answer too
                  ...(query.answer && LOAN_TYPE_QUESTION.test(query.question) ? [{ loanProduct: { name: { contains: query.answer, mode: "insensitive" as const } } }] : []),
                ],
              },
            ]
          : []),
        // words looked for in everything on the lead
        ...(query.anything
          ? [
              {
                OR: [
                  { answers: { some: { value: { contains: query.anything, mode: "insensitive" as const } } } },
                  { answers: { some: { label: { contains: query.anything, mode: "insensitive" as const } } } },
                  { notes: { contains: query.anything, mode: "insensitive" as const } },
                  { city: { contains: query.anything, mode: "insensitive" as const } },
                  { employerName: { contains: query.anything, mode: "insensitive" as const } },
                  { loanProduct: { name: { contains: query.anything, mode: "insensitive" as const } } },
                  { name: { contains: query.anything, mode: "insensitive" as const } },
                ],
              },
            ]
          : []),
      ],
      ...(query.chatbot === "true" && { chatVerifiedAt: { not: null } }),
      ...(query.assignedOfficerId && { assignedOfficerId: query.assignedOfficerId === "none" ? null : query.assignedOfficerId }),
      ...(query.sourcingPartnerId && { sourcingPartnerId: query.sourcingPartnerId === "none" ? null : query.sourcingPartnerId }),
      ...(query.channel && { channel: query.channel === "none" ? null : query.channel }),
      ...(rangeFilter(resolveRange(query)) && { createdAt: rangeFilter(resolveRange(query)) }),
      ...(query.dueOnly === "true" && { nextFollowUpAt: { lte: new Date() } }),
      ...(query.search && {
        OR: [
          { name: { contains: query.search, mode: "insensitive" } },
          { phone: { contains: query.search } },
          { email: { contains: query.search, mode: "insensitive" } },
          // who the lead was sourced by
          { channel: { contains: query.search, mode: "insensitive" } },
        ],
      }),
    };
  }

  /** Gives every lead the filters show to one relationship officer and/or sales manager. */
  async bulkAssign(query: ListLeadsQuery, dto: BulkAssignDto, user: AuthUser, ip?: string) {
    const ids = [dto.assignedOfficerId, dto.assignedManagerId].filter((v): v is string => Boolean(v));
    if (!ids.length) throw new BadRequestException("Choose who to assign these leads to");
    const people = await this.prisma.user.findMany({ where: { id: { in: ids }, active: true }, select: { id: true, name: true } });
    const nameOf = (id?: string) => {
      if (!id) return undefined;
      const found = people.find((p) => p.id === id);
      if (!found) throw new BadRequestException("That staff member is not active");
      return found.name;
    };
    const officer = nameOf(dto.assignedOfficerId);
    const manager = nameOf(dto.assignedManagerId);
    const { count } = await this.prisma.lead.updateMany({
      where: this.listWhere(query, user),
      data: { ...(officer && { assignedOfficerId: dto.assignedOfficerId }), ...(manager && { assignedManagerId: dto.assignedManagerId }) },
    });
    await this.audit.record({
      actor: user,
      action: AuditAction.UPDATE,
      entity: "Lead",
      entityId: "bulk-assign",
      entityLabel: `${count} leads assigned at once`,
      changes: {
        ...(officer && { relationshipOfficer: { from: null, to: officer } }),
        ...(manager && { salesManager: { from: null, to: manager } }),
        filters: { from: null, to: JSON.stringify(query) },
      },
      ip,
    });
    return { count };
  }

  async findAll(query: ListLeadsQuery, user: AuthUser) {
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 25, 100);

    const where = this.listWhere(query, user);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.lead.findMany({
        where,
        include: { ...LIST_INCLUDE, ...LAST_CONTACT },
        // Priority order unless another is asked for (see lead-sort.ts).
        orderBy: leadOrderBy(query.sort),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.lead.count({ where }),
    ]);

    return {
      items: items.map(({ followUps, _count, ...lead }) => ({ ...lead, lastContactAt: followUps[0]?.createdAt ?? null, contactCount: _count.followUps })),
      total,
      page,
      pageSize,
    };
  }

  /**
   * The Archived leads section: every converted or lost lead that was archived, newest archive first, with the details
   * staff look for (entry and archive dates, days in the pipeline, who archived it, the lost reason, the application it
   * became), and a summary over all of them, not just the page shown. Advisors see only their own.
   */
  async archiveView(query: ListArchivedLeadsQuery, user: AuthUser) {
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 25, 100);
    const scope: Prisma.LeadWhereInput = { ...this.scopeFor(user), archivedAt: { not: null } };
    const where: Prisma.LeadWhereInput = {
      ...scope,
      ...(query.status && { status: query.status }),
      ...(query.search && {
        OR: [
          { name: { contains: query.search, mode: "insensitive" } },
          { phone: { contains: query.search } },
          { email: { contains: query.search, mode: "insensitive" } },
        ],
      }),
    };

    const [items, total, everything] = await Promise.all([
      this.prisma.lead.findMany({
        where,
        include: { ...LIST_INCLUDE, ...LAST_CONTACT, application: { select: { id: true, seq: true, createdAt: true } } },
        orderBy: [{ archivedAt: "desc" }, { leadNo: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.lead.count({ where }),
      this.prisma.lead.findMany({ where: scope, select: { status: true, amount: true, createdAt: true, archivedAt: true, lostReason: true } }),
    ]);

    const audits = items.length
      ? await this.prisma.auditLog.findMany({
          where: { entity: "Lead", entityId: { in: items.map((l) => l.id) }, changes: { path: ["archived", "to"], equals: true } },
          select: { entityId: true, actorName: true, createdAt: true },
        })
      : [];
    const by = archivedByMap(audits);

    const converted = everything.filter((l) => l.status === LeadStatus.CONVERTED);
    const lost = everything.filter((l) => l.status === LeadStatus.LOST);
    const sum = (rows: { amount: Prisma.Decimal | null }[]) => rows.reduce((n, r) => n + (r.amount ? r.amount.toNumber() : 0), 0);

    return {
      summary: {
        total: everything.length,
        converted: converted.length,
        lost: lost.length,
        convertedAmount: sum(converted),
        lostAmount: sum(lost),
        averageDays: averageDays(everything),
        lostReasons: lostReasons(lost),
      },
      items: items.map(({ followUps, _count, application, ...lead }) => ({
        ...lead,
        lastContactAt: followUps[0]?.createdAt ?? null,
        contactCount: _count.followUps,
        daysInPipeline: lead.archivedAt ? daysInPipeline(lead.createdAt, lead.archivedAt) : null,
        archivedByName: by.get(lead.id) ?? null,
        application: application && { id: application.id, applicationNo: this.settings.applicationNo(application.seq, application.createdAt) },
      })),
      total,
      page,
      pageSize,
    };
  }

  /** How many working leads each loan type has, for the tabs above the list. */
  async loanTypeCounts(user: AuthUser) {
    const hideClosed = this.settings.get<boolean>("teams.hideClosedLeads");
    const rows = await this.prisma.lead.groupBy({
      by: ["loanProductId"],
      where: {
        ...this.scopeFor(user),
        archivedAt: null,
        ...(hideClosed && { status: { notIn: [LeadStatus.CONVERTED, LeadStatus.LOST] } }),
      },
      _count: { _all: true },
      orderBy: { loanProductId: "asc" },
    });
    const products = await this.prisma.loanProduct.findMany({
      where: { id: { in: rows.flatMap((r) => (r.loanProductId ? [r.loanProductId] : [])) } },
      select: { id: true, name: true },
      orderBy: { sortOrder: "asc" },
    });
    const name = new Map(products.map((p) => [p.id, p.name]));
    const place = new Map(products.map((p, i) => [p.id, i]));
    const services = await this.prisma.lead.groupBy({
      by: ["serviceDivision"],
      where: { ...this.scopeFor(user), archivedAt: null, serviceDivision: { not: null }, ...(hideClosed && { status: { notIn: [LeadStatus.CONVERTED, LeadStatus.LOST] } }) },
      _count: { _all: true },
      orderBy: { serviceDivision: "asc" },
    });
    // an enquiry not yet sorted into CA or legal is counted under both
    const of = (d: string) => services.filter((s) => s.serviceDivision === d || s.serviceDivision === "CA & Legal").reduce((n, s) => n + s._count._all, 0);
    return {
      services: { CA: of("CA"), Legal: of("Legal"), CIBIL: services.filter((s) => s.serviceDivision === "CIBIL").reduce((n, s) => n + s._count._all, 0) },
      total: rows.reduce((n, r) => n + r._count._all, 0),
      // the six busiest first (they are the tabs), and those in the website's order
      types: inTabOrder(
        rows
          .flatMap((r) => (r.loanProductId && name.has(r.loanProductId) ? [{ loanProductId: r.loanProductId, name: name.get(r.loanProductId)!, count: r._count._all }] : []))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
        place,
      ),
    };
  }

  /** The chosen loan's second-form questions with what is already answered, so staff can fill the rest in over time. */
  async formQuestions(id: string, user: AuthUser) {
    const lead = await this.prisma.lead.findFirst({
      where: { id, ...this.scopeFor(user) },
      select: { loanProduct: { select: { slug: true } }, answers: { select: { key: true, value: true } } },
    });
    if (!lead) throw new NotFoundException("Lead not found");
    const slug = lead.loanProduct?.slug ?? null;
    const loan = loanFor(slug);
    if (!loan) return { loanSlug: slug, title: null, kinds: [], fields: [], values: {} };
    return { loanSlug: slug, title: loan.title, kinds: loan.kinds, kindSeeds: loan.kindSeeds, fields: loan.fields, values: answersByKey(slug, lead.answers) };
  }

  /** The call questionnaire with what is already answered, and the lead's own details to start from. */
  async questionnaire(id: string, user: AuthUser) {
    const lead = await this.prisma.lead.findFirst({
      where: { id, ...this.scopeFor(user) },
      select: {
        questionnaire: true, employmentType: true, monthlyIncome: true, employerName: true, designation: true, answers: { select: { key: true, label: true, value: true, stage: true, createdAt: true, updatedAt: true }, take: 600 },
        name: true, phone: true, email: true, city: true, address: true, amount: true, source: true, createdAt: true, leadNo: true, notes: true, serviceDivision: true, serviceName: true,
        loanProduct: { select: { name: true } }, assignedOfficer: { select: { name: true } },
      },
    });
    if (!lead) throw new NotFoundException("Lead not found");
    const { questionnaire, answers, employmentType, monthlyIncome, employerName, designation, ...seed } = lead;
    return {
      // what the customer said on the website or WhatsApp is already filled in; what staff saved here wins
      data: mergeSeed(sanitiseQuestionnaire(questionnaire), questionnaireFromAnswers(answers, { employmentType, monthlyIncome, employerName, designation })),
      other: otherAnswers(answers, { employmentType, monthlyIncome, employerName, designation }),
      lead: { ...seed, amount: seed.amount === null ? null : seed.amount.toString(), loanProduct: seed.loanProduct?.name ?? null, officer: seed.assignedOfficer?.name ?? null, assignedOfficer: undefined },
    };
  }

  async saveQuestionnaire(id: string, data: unknown, user: AuthUser) {
    const lead = await this.prisma.lead.findFirst({ where: { id, ...this.scopeFor(user) }, select: { id: true, name: true } });
    if (!lead) throw new NotFoundException("Lead not found");
    const clean = sanitiseQuestionnaire(data);
    // City and area are also kept in their own columns on the lead, so lists, search and Excel have them. A blank answer
    // leaves what the lead already has.
    const city = (/^Other \((.*)\)$/.exec(clean.v["1.4"] ?? "")?.[1] ?? clean.v["1.4"] ?? "").trim();
    const address = (clean.v["1.8"] ?? "").trim();
    await this.prisma.lead.update({
      where: { id },
      data: {
        questionnaire: clean as unknown as Prisma.InputJsonValue,
        ...(city && city !== "Other" && { city: city.slice(0, 80) }),
        ...(address && { address: address.slice(0, 300) }),
        ...serviceFromAnswers(clean.v),
      },
    });
    await this.refreshSegment(id);
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "Lead", entityId: id, entityLabel: lead.name, changes: { questionnaire: { from: null, to: Object.keys(clean.v).length } } });
    return { data: clean };
  }

  /** Saves some of the second-form answers (any number, any time). A blank answer clears that question. */
  async saveFormAnswers(id: string, values: Record<string, string>, user: AuthUser) {
    const lead = await this.prisma.lead.findFirst({
      where: { id, ...this.scopeFor(user) },
      select: { id: true, name: true, loanProduct: { select: { slug: true } } },
    });
    if (!lead) throw new NotFoundException("Lead not found");
    const loan = loanFor(lead.loanProduct?.slug);
    if (!loan) throw new BadRequestException("Choose a loan type for this lead first");

    const rows: { key: string; label: string; value: string }[] = [];
    const clear: string[] = [];
    const problems: string[] = [];
    for (const [fieldKey, raw] of Object.entries(values ?? {})) {
      const field = loan.fields.find((f) => f.key === fieldKey);
      if (!field) continue;
      const key = slug(field.label);
      if (!String(raw ?? "").trim()) { clear.push(key); continue; }
      const checked = checkAnswer(field, String(raw));
      if (!checked.ok) { problems.push(`${field.label}: ${checked.hint}`); continue; }
      rows.push({ key, label: field.label.slice(0, 80), value: checked.value.slice(0, 500) });
    }
    if (problems.length) throw new BadRequestException(problems.join(" "));
    await this.prisma.$transaction(async (tx) => {
      await this.saveAnswers(tx, id, "staff", rows);
      if (clear.length) await tx.leadAnswer.deleteMany({ where: { leadId: id, key: { in: clear } } });
    });
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "Lead", entityId: id, entityLabel: lead.name, changes: { formAnswers: { from: null, to: rows.length } } });
    return this.formQuestions(id, user);
  }

  /** A partner sends a document for a case credited to them. They can add; they cannot see, change or remove anything else. */
  async partnerUpload(partnerId: string, id: string, file: { originalname: string; size: number; buffer: Buffer } | undefined, caption: string | undefined) {
    const lead = await this.prisma.lead.findFirst({ where: { id, sourcingPartnerId: partnerId, archivedAt: null }, select: { id: true } });
    if (!lead) throw new NotFoundException("Case not found");
    if (!file) throw new BadRequestException("Choose a file to upload");
    const detected = detectFile(file.buffer);
    if (!detected) throw new BadRequestException("Only PDF, JPG, PNG, WebP or HEIC files can be uploaded");
    const maxMb = this.settings.get<number>("documents.maxUploadMb");
    if (file.size > maxMb * 1024 * 1024) throw new BadRequestException(`File is larger than ${maxMb}MB`);
    if ((await this.prisma.leadFile.count({ where: { leadId: id, source: "partner" } })) >= 40) {
      throw new BadRequestException("This case already has many files from you. Please contact your relationship manager.");
    }
    const fileName = safeFileName(file.originalname, detected.extension);
    const objectKey = `leads/${id}/${randomUUID()}${detected.extension}`;
    const stored = await this.storage.put(objectKey, file.buffer, detected.mime);
    const created = await this.prisma.leadFile.create({
      data: { leadId: id, fileName, objectKey, mimeType: detected.mime, sizeBytes: stored?.size ?? file.size, source: "partner", caption: caption?.trim().slice(0, 500) || null },
      select: { id: true, fileName: true, createdAt: true },
    });
    const moved = await this.prisma.lead.updateMany({ where: { id, documentsStatus: "NONE" }, data: { documentsStatus: "PARTIAL" } });
    if (moved.count) await this.refreshSegment(id);
    this.events?.emit("LEAD_FILE_ADDED", { leadId: id, fileId: created.id });
    this.events?.emit("FOLLOW_UP_NEEDED", { leadId: id, why: "partner-info", note: `The partner uploaded a document: ${fileName}`, by: "Partner" });
    return created;
  }

  /** A partner's note about their case. It is kept with the lead's answers and the team is emailed. */
  async partnerNote(partnerId: string, id: string, text: string) {
    const lead = await this.prisma.lead.findFirst({ where: { id, sourcingPartnerId: partnerId, archivedAt: null }, select: { id: true } });
    if (!lead) throw new NotFoundException("Case not found");
    const value = String(text ?? "").trim().slice(0, 1000);
    if (!value) throw new BadRequestException("Write the information first");
    const now = new Date();
    const label = `Note from partner, ${now.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" })}`;
    await this.prisma.leadAnswer.create({ data: { leadId: id, stage: "partner", key: `partner_note_${now.getTime()}`, label, value } });
    this.events?.emit("FOLLOW_UP_NEEDED", { leadId: id, why: "partner-info", note: value, by: "Partner" });
    return { ok: true };
  }

  /** Staff upload a document to a lead (a customer's PDF from email or the office, say). Same checks as every other upload. */
  async uploadFile(id: string, file: { originalname: string; size: number; buffer: Buffer } | undefined, caption: string | undefined, user: AuthUser) {
    const lead = await this.prisma.lead.findFirst({ where: { id, ...this.scopeFor(user) }, select: { id: true, name: true } });
    if (!lead) throw new NotFoundException("Lead not found");
    if (!file) throw new BadRequestException("Choose a file to upload");
    const detected = detectFile(file.buffer);
    if (!detected) throw new BadRequestException("Only PDF, JPG, PNG, WebP or HEIC files can be uploaded");
    const maxMb = this.settings.get<number>("documents.maxUploadMb");
    if (file.size > maxMb * 1024 * 1024) throw new BadRequestException(`File is larger than ${maxMb}MB`);

    const fileName = safeFileName(file.originalname, detected.extension);
    const objectKey = `leads/${id}/${randomUUID()}${detected.extension}`;
    const stored = await this.storage.put(objectKey, file.buffer, detected.mime);
    const created = await this.prisma.leadFile.create({
      data: { leadId: id, fileName, objectKey, mimeType: detected.mime, sizeBytes: stored?.size ?? file.size, source: "staff", caption: caption?.trim().slice(0, 500) || null },
      select: { id: true, fileName: true, mimeType: true, sizeBytes: true, source: true, caption: true, createdAt: true },
    });
    await this.audit.record({ actor: user, action: AuditAction.CREATE, entity: "LeadFile", entityId: created.id, entityLabel: `${lead.name}: ${fileName}` });
    // The first document in moves "Not received" to "Some received" by itself; staff still decide when it is complete.
    const moved = await this.prisma.lead.updateMany({ where: { id, documentsStatus: "NONE" }, data: { documentsStatus: "PARTIAL" } });
    if (moved.count) await this.refreshSegment(id);
    // The document reader picks this up and fills the blank CAM boxes from it, in the background.
    this.events?.emit("LEAD_FILE_ADDED", { leadId: id, fileId: created.id, userId: user.id });
    return { ...created, category: classifyDocument(created.fileName, created.caption) };
  }

  /**
   * Deletes a lead for good, for junk and test leads. A lead that already became a loan file is refused: that file's
   * history must stay, so such a lead is archived instead. The phone-agent call that made it is kept, just unlinked.
   */
  /**
   * What deleting a lead would take with it, so the person is told before they confirm. A lead with a loan file takes the
   * file with it: its applicants, documents, sanction, disbursements and commissions.
   */
  async deletePreview(id: string, user: AuthUser) {
    const lead = await this.findOne(id, user);
    const app = lead.application;
    const [files, appDocs, disbursements, commissions, applicants, sanction] = await Promise.all([
      this.prisma.leadFile.count({ where: { leadId: id } }),
      app ? this.prisma.document.count({ where: { applicationId: app.id } }) : 0,
      app ? this.prisma.disbursement.count({ where: { applicationId: app.id } }) : 0,
      app ? this.prisma.commission.count({ where: { disbursement: { applicationId: app.id } } }) : 0,
      app ? this.prisma.applicant.count({ where: { applicationId: app.id } }) : 0,
      app ? this.prisma.sanction.count({ where: { applicationId: app.id } }) : 0,
    ]);
    return {
      leadNo: lead.leadNo,
      name: lead.name,
      answers: lead.answers.length,
      followUps: lead.followUps.length,
      files,
      application: app ? { id: app.id, status: app.status, applicationNo: app.applicationNo, applicants, documents: appDocs, sanction: sanction > 0, disbursements, commissions } : null,
    };
  }

  /**
   * Deletes a lead for good. A lead with a loan file is only deleted when `withFile` is confirmed: the file and everything on it
   * (documents, sanction, disbursements, commissions) goes too, and the audit trail says exactly what went.
   */
  async remove(id: string, user: AuthUser, ip?: string, withFile = false) {
    const lead = await this.findOne(id, user);
    const app = lead.application;
    if (app && !withFile) {
      throw new BadRequestException(`This lead has a loan file (${app.applicationNo}). Confirm that the file should be deleted with it, or archive the lead instead.`);
    }
    const files = await this.prisma.leadFile.findMany({ where: { leadId: id }, select: { objectKey: true } });
    const docs = app ? await this.prisma.document.findMany({ where: { applicationId: app.id }, select: { objectKey: true } }) : [];
    const note = app ? await this.deletePreview(id, user) : null;
    await this.prisma.$transaction([
      this.prisma.voiceCall.updateMany({ where: { leadId: id }, data: { leadId: null } }),
      ...(app ? [this.prisma.application.delete({ where: { id: app.id } })] : []),
      this.prisma.lead.delete({ where: { id } }),
    ]);
    // Rows first, then the stored files: a leftover file costs pennies, a row pointing at a missing file breaks downloads.
    for (const f of [...files, ...docs]) await this.storage.remove(f.objectKey).catch(() => undefined);
    const label = `#${lead.leadNo} ${lead.name}`;
    const withNote = note?.application ? `${label} with loan file ${note.application.applicationNo} (${note.application.documents} documents, ${note.application.disbursements} disbursements, ${note.application.commissions} commissions)` : label;
    await this.audit.record({ actor: user, action: AuditAction.DELETE, entity: "Lead", entityId: id, entityLabel: withNote, ip });
    return { ok: true };
  }

  async removeFile(leadId: string, fileId: string, user: AuthUser) {
    const file = await this.prisma.leadFile.findFirst({ where: { id: fileId, leadId, lead: this.scopeFor(user) }, include: { lead: { select: { name: true } } } });
    if (!file) throw new NotFoundException("File not found");
    // The row goes first: a leftover object costs pennies, a row pointing at a missing file breaks every download.
    await this.prisma.leadFile.delete({ where: { id: fileId } });
    await this.storage.remove(file.objectKey);
    await this.audit.record({ actor: user, action: AuditAction.DELETE, entity: "LeadFile", entityId: fileId, entityLabel: `${file.lead.name}: ${file.fileName}` });
    return { ok: true };
  }

  /** A short-lived download link for a file the customer sent, for people who may see this lead. */
  async fileDownloadUrl(leadId: string, fileId: string, user: AuthUser) {
    const file = await this.prisma.leadFile.findFirst({ where: { id: fileId, leadId, lead: this.scopeFor(user) } });
    if (!file) throw new NotFoundException("File not found");
    const minutes = this.settings.get<number>("documents.downloadLinkMinutes");
    return { url: await this.storage.signedDownloadUrl(file.objectKey, file.fileName, minutes * 60, file.mimeType) };
  }

  async findOne(id: string, user: AuthUser) {
    const lead = await this.prisma.lead.findFirst({
      where: { id, ...this.scopeFor(user) },
      include: {
        ...LIST_INCLUDE,
        application: { select: { id: true, seq: true, createdAt: true, status: true } },
        answers: { select: { key: true, label: true, value: true, stage: true, updatedAt: true }, orderBy: { createdAt: "asc" } },
        files: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true, source: true, caption: true, createdAt: true }, orderBy: { createdAt: "desc" } },
        followUps: {
          include: { user: { select: { id: true, name: true } } },
          orderBy: { createdAt: "desc" },
        },
        whatsAppConversations: { select: { id: true, insight: true, insightAt: true, insightUpTo: true, lastInboundAt: true }, orderBy: { lastMessageAt: "desc" }, take: 1 },
      },
    });
    if (!lead) throw new NotFoundException("Lead not found");

    const { application, files, whatsAppConversations, ...filled } = lead;
    // What the customer answered fills the lead's own blank boxes (work type, income, employer), whichever route the answers came by.
    const rest = { ...filled, ...(await this.fillFromAnswers(lead)) };
    return {
      ...rest,
      // Each file filed under the checklist's categories (KYC, Income proof, Bank statement ...), from its name and caption.
      files: files.map((f) => ({ ...f, category: classifyDocument(f.fileName, f.caption) })),
      missingForMeeting: missingForMeeting(lead),
      // the customer's consent to share their details and check their credit report: given or not, when, and where
      consent: consentFrom(lead.answers),
      whatsappChat: whatsAppConversations?.[0] ?? null,
      // shown only for leads the WhatsApp assistant collected answers on
      teamSummary: lead.answers.some((a) => a.stage === "whatsapp")
        ? teamSummary({ amount: lead.amount, city: lead.city, loanSlug: lead.loanProduct?.slug ?? null, loanName: lead.loanProduct?.name ?? null, answers: lead.answers })
        : null,
      application: application && {
        id: application.id,
        status: application.status,
        applicationNo: this.settings.applicationNo(application.seq, application.createdAt),
      },
    };
  }

  /**
   * Records the loans a lead asked for, each with its own amount. A loan already there keeps the amount staff gave it; one that
   * arrives with an amount fills a blank. The lead's own loan and amount fill only if still empty (the amount is then the total of
   * all of them), and each loan is also written as its own line in the customer's answers. Never lowers or replaces a staff entry.
   */
  async addRequirements(leadId: string, needs: { slug?: string | null; name: string; amount?: number | null }[], source: string, opts: { refresh?: boolean } = {}) {
    if (!needs.length) return;
    const before = await this.prisma.leadRequirement.findMany({ where: { leadId }, select: { amount: true } });
    const previousTotal = before.reduce((sum, r) => sum + Number(r.amount ?? 0), 0);
    for (const n of needs) {
      const product = n.slug ? await this.prisma.loanProduct.findUnique({ where: { slug: n.slug }, select: { id: true, name: true } }) : null;
      const productName = (product?.name ?? n.name).slice(0, 80);
      const existing = await this.prisma.leadRequirement.findUnique({ where: { leadId_productName: { leadId, productName } }, select: { id: true, amount: true, source: true } });
      if (!existing) {
        await this.prisma.leadRequirement.create({ data: { leadId, productName, loanProductId: product?.id ?? null, amount: n.amount ?? null, source } });
      } else if (n.amount && (!existing.amount || (opts.refresh && existing.source !== "staff" && Number(existing.amount) !== n.amount))) {
        // a blank is filled; a figure sent again by the customer replaces an earlier one from a form or call, never one staff keyed in
        await this.prisma.leadRequirement.update({ where: { id: existing.id }, data: { amount: n.amount } });
      }
    }
    await this.syncRequirements(leadId, previousTotal);
  }

  /** A lead made or changed by hand (staff, an import, a second WhatsApp enquiry) gets its own loan as a requirement too. */
  async mirrorPrimaryRequirement(leadId: string) {
    const lead = await this.prisma.lead.findUnique({ where: { id: leadId }, select: { amount: true, loanProduct: { select: { slug: true, name: true } }, requirements: { select: { id: true, productName: true, amount: true } } } });
    if (!lead?.loanProduct) return;
    const { slug: productSlug, name } = lead.loanProduct;
    const amount = lead.amount ? Number(lead.amount) : null;
    const reqs = lead.requirements;
    if (!reqs.length) {
      await this.addRequirements(leadId, [{ slug: productSlug, name, amount }], "staff");
    } else if (reqs.length === 1 && reqs[0]!.productName !== name) {
      // the only loan was changed: the requirement follows it
      await this.prisma.leadRequirement.update({ where: { id: reqs[0]!.id }, data: { productName: name, loanProductId: (await this.prisma.loanProduct.findUnique({ where: { slug: productSlug }, select: { id: true } }))?.id ?? null, amount, source: "staff" } });
    } else if (reqs.length === 1) {
      if (amount !== (reqs[0]!.amount ? Number(reqs[0]!.amount) : null)) await this.prisma.leadRequirement.update({ where: { id: reqs[0]!.id }, data: { amount, source: "staff" } });
    } else if (!reqs.some((r) => r.productName === name)) {
      await this.addRequirements(leadId, [{ slug: productSlug, name, amount }], "staff");
    }
    await this.syncRequirements(leadId);
  }

  /** Keeps the lead's own loan, amount and the per-loan answer lines in step with its requirements. Blanks only. */
  private async syncRequirements(leadId: string, previousTotal?: number) {
    const [lead, reqs] = await Promise.all([
      this.prisma.lead.findUnique({ where: { id: leadId }, select: { loanProductId: true, amount: true } }),
      this.prisma.leadRequirement.findMany({ where: { leadId }, orderBy: { createdAt: "asc" } }),
    ]);
    if (!lead || !reqs.length) return;
    const data: Prisma.LeadUncheckedUpdateInput = {};
    if (!lead.loanProductId) {
      const first = reqs.find((r) => r.loanProductId);
      if (first) data.loanProductId = first.loanProductId;
    }
    const total = reqs.reduce((sum, r) => sum + Number(r.amount ?? 0), 0);
    // the lead's amount is the total of its loans: filled when blank, and moved along when it was only ever the total (never a staff figure)
    if (total > 0 && (!lead.amount || (previousTotal !== undefined && Number(lead.amount) === previousTotal && previousTotal !== total))) data.amount = total;
    if (Object.keys(data).length) await this.prisma.lead.update({ where: { id: leadId }, data });
    // each loan as its own line in "what the customer answered", so it shows, and can be filtered, like any other answer
    for (const r of reqs) {
      const label = `Loan wanted: ${r.productName}`.slice(0, 80);
      const value = r.amount ? `₹${Number(r.amount).toLocaleString("en-IN")}` : "Amount not given";
      await this.prisma.leadAnswer.upsert({
        where: { leadId_key: { leadId, key: slug(label) } },
        create: { leadId, stage: "requirements", key: slug(label), label, value },
        update: { value },
      });
    }
  }

  /** Staff add a loan the lead asked for. */
  async addRequirement(id: string, dto: { loanProductId?: string; productName?: string; amount?: number }, user: AuthUser) {
    const lead = await this.prisma.lead.findFirst({ where: { id, ...this.scopeFor(user) }, select: { id: true } });
    if (!lead) throw new NotFoundException("Lead not found");
    const product = dto.loanProductId ? await this.prisma.loanProduct.findUnique({ where: { id: dto.loanProductId }, select: { slug: true, name: true } }) : null;
    const name = (product?.name ?? dto.productName ?? "").trim();
    if (!name) throw new BadRequestException("Choose the loan");
    await this.addRequirements(id, [{ slug: product?.slug ?? null, name, amount: dto.amount ?? null }], "staff");
    // a figure typed by staff is what they want, even where one was read from a call
    if (dto.amount) await this.prisma.leadRequirement.updateMany({ where: { leadId: id, productName: name }, data: { amount: dto.amount, source: "staff" } });
    await this.syncRequirements(id);
    return this.prisma.leadRequirement.findMany({ where: { leadId: id }, orderBy: { createdAt: "asc" } });
  }

  async removeRequirement(id: string, requirementId: string, user: AuthUser) {
    const lead = await this.prisma.lead.findFirst({ where: { id, ...this.scopeFor(user) }, select: { id: true } });
    if (!lead) throw new NotFoundException("Lead not found");
    const row = await this.prisma.leadRequirement.findFirst({ where: { id: requirementId, leadId: id } });
    if (!row) throw new NotFoundException("Not found");
    await this.prisma.leadRequirement.delete({ where: { id: requirementId } });
    await this.prisma.leadAnswer.deleteMany({ where: { leadId: id, key: slug(`Loan wanted: ${row.productName}`.slice(0, 80)) } });
    return this.prisma.leadRequirement.findMany({ where: { leadId: id }, orderBy: { createdAt: "asc" } });
  }

  /** The questions still open for this lead's loan (the website's detailed form, in its order), for staff to answer on a call. */
  async openQuestions(id: string, user: AuthUser) {
    const lead = await this.prisma.lead.findFirst({
      where: { id, ...this.scopeFor(user) },
      select: {
        loanProduct: { select: { slug: true, name: true } },
        requirements: { select: { loanProduct: { select: { slug: true, name: true } } }, orderBy: { createdAt: "asc" } },
        answers: { select: { key: true, label: true, value: true } },
      },
    });
    if (!lead) throw new NotFoundException("Lead not found");
    // the lead's own loan and every other loan it asked for: each has its own open questions, and shared answers count for all
    const loans = [lead.loanProduct, ...lead.requirements.map((r) => r.loanProduct)].filter((p): p is { slug: string; name: string } => Boolean(p));
    const seen = new Set<string>();
    const groups = loans
      .filter((p) => (seen.has(p.slug) ? false : Boolean(seen.add(p.slug))) && loanFor(p.slug))
      .map((p) => {
        const { fields, remaining } = nextQuestions(p.slug, answersByKey(p.slug, lead.answers), 12);
        return { loan: p.name, slug: p.slug, remaining, questions: fields.map((f) => ({ key: f.key, label: f.label, kind: f.kind, section: f.section ?? null, options: f.options ?? null, help: f.help ?? null })) };
      });
    const first = groups[0];
    return { loan: lead.loanProduct?.name ?? first?.loan ?? null, remaining: first?.remaining ?? 0, questions: first?.questions ?? [], groups };
  }

  /** Staff key in an answer to one of the form's questions. It is checked the same way as the customer's own, and kept as an answer row. */
  async saveStaffAnswer(id: string, dto: { key: string; value: string; loan?: string }, user: AuthUser) {
    const lead = await this.prisma.lead.findFirst({ where: { id, ...this.scopeFor(user) }, select: { loanProduct: { select: { slug: true } }, requirements: { select: { loanProduct: { select: { slug: true } } } } } });
    if (!lead) throw new NotFoundException("Lead not found");
    // the loan the question belongs to: one of the loans this lead asked for (the lead's own by default)
    const mine = [lead.loanProduct?.slug, ...lead.requirements.map((r) => r.loanProduct?.slug)].filter((x): x is string => Boolean(x));
    const slugOfLoan = dto.loan && mine.includes(dto.loan) ? dto.loan : (lead.loanProduct?.slug ?? null);
    const loan = loanFor(slugOfLoan);
    const field = loan?.fields.find((f) => f.key === dto.key);
    if (!loan || !field) throw new BadRequestException("That question is not on this loan's form");
    const checked = checkAnswer(field, dto.value);
    if (!checked.ok) throw new BadRequestException(checked.hint);
    const row = await this.prisma.leadAnswer.upsert({
      where: { leadId_key: { leadId: id, key: slug(field.label) } },
      create: { leadId: id, stage: "staff", key: slug(field.label), label: field.label.slice(0, 80), value: checked.value.slice(0, 500) },
      update: { stage: "staff", label: field.label.slice(0, 80), value: checked.value.slice(0, 500) },
      select: { key: true, label: true, value: true },
    });
    return row;
  }

  /** Staff correcting one of the "more the customer told us" lines. An emptied line is removed. */
  async editToldAnswer(id: string, key: unknown, value: unknown, user: AuthUser) {
    const lead = await this.prisma.lead.findFirst({ where: { id, ...this.scopeFor(user) }, select: { name: true } });
    if (!lead) throw new NotFoundException("Lead not found");
    if (typeof key !== "string" || !key) throw new BadRequestException("Choose the line to change");
    const where = { leadId_key: { leadId: id, key } };
    const row = await this.prisma.leadAnswer.findUnique({ where, select: { label: true, value: true } });
    if (!row) throw new NotFoundException("That detail is no longer on the lead");
    const next = typeof value === "string" ? value.trim().slice(0, 500) : "";
    if (next) await this.prisma.leadAnswer.update({ where, data: { value: next } });
    else await this.prisma.leadAnswer.delete({ where });
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "Lead", entityId: id, entityLabel: lead.name, changes: { [row.label]: { from: row.value, to: next } } });
    return { ok: true };
  }

  /**
   * Fills the lead's blank work type, monthly income and employer from the answers the customer gave (website, WhatsApp or phone).
   * Only blanks: a value staff entered is never replaced. Returns what it filled, so the page shows it at once. Never throws.
   */
  private async fillFromAnswers(lead: {
    id: string;
    employmentType: unknown;
    monthlyIncome: unknown;
    employerName: string | null;
    loanProduct?: { slug: string } | null;
    answers: { key: string; label: string; value: string }[];
  }): Promise<Partial<{ employmentType: EmploymentType; monthlyIncome: number; employerName: string }>> {
    try {
      if (!lead.answers.length || (lead.employmentType && lead.monthlyIncome && lead.employerName)) return {};
      const slugOfLoan = lead.loanProduct?.slug ?? null;
      const byKey = answersByKey(slugOfLoan, lead.answers);
      const applicant = lead.answers.find((a) => a.key === slug("You are"))?.value ?? null;
      const facts = leadFacts(slugOfLoan, byKey, applicant);
      const data: Partial<{ employmentType: EmploymentType; monthlyIncome: number; employerName: string }> = {};
      if (!lead.employmentType && facts.employmentType) data.employmentType = facts.employmentType as EmploymentType;
      if (!lead.monthlyIncome && facts.monthlyIncome) data.monthlyIncome = facts.monthlyIncome;
      if (!lead.employerName && facts.employerName) data.employerName = facts.employerName;
      if (Object.keys(data).length) await this.prisma.lead.update({ where: { id: lead.id }, data });
      return data;
    } catch {
      return {};
    }
  }

  async update(id: string, dto: UpdateLeadDto, user: AuthUser, ip?: string) {
    const before = await this.findOne(id, user);

    // The segment is handled on its own below: staff either pin one or hand it back to the rules.
    const { segment: requestedSegment, ...fields } = dto;
    const data: Prisma.LeadUncheckedUpdateInput = { ...fields, employmentOther: otherNote(fields.employmentType, fields.employmentOther ?? undefined) };
    if (requestedSegment === "AUTO") {
      data.segmentLocked = false;
    } else if (requestedSegment) {
      data.segment = requestedSegment;
      data.segmentLocked = true;
      data.segmentNote = `Set by ${user.name}.`;
    }
    // Clearing a field in the form stores nothing, not an empty string.
    for (const key of CLEARABLE_TEXT) {
      const v = (fields as Record<string, unknown>)[key];
      if (typeof v === "string") (data as Record<string, unknown>)[key] = v.trim() || null;
    }
    if (typeof dto.email === "string" && dto.email.trim()) data.email = dto.email.trim().toLowerCase();
    if (dto.officialEmail) data.officialEmail = dto.officialEmail.trim().toLowerCase();
    if (dto.dateOfBirth !== undefined) data.dateOfBirth = dto.dateOfBirth ? new Date(dto.dateOfBirth) : null;
    if (dto.channel !== undefined) data.channel = dto.channel?.trim() || null;
    if (dto.campaign !== undefined) data.campaign = dto.campaign?.trim() || null;
    if (dto.status === LeadStatus.LOST) {
      if (!(dto.lostReason?.trim() || before.lostReason)) {
        throw new BadRequestException("Say why this lead was lost");
      }
    } else if (dto.status && before.status === LeadStatus.LOST) {
      // Reopening a lead: the old reason no longer applies.
      data.lostReason = null;
    }

    await this.prisma.lead.update({ where: { id }, data });
    // a case newly credited to a partner is told to them
    if (dto.sourcingPartnerId && dto.sourcingPartnerId !== before.sourcingPartner?.id) this.events.emit("PARTNER_ASSIGNED", { leadId: id });
    if (data.loanProductId !== undefined || data.amount !== undefined) await this.mirrorPrimaryRequirement(id);
    await this.refreshSegment(id);
    const lead = await this.prisma.lead.findUniqueOrThrow({ where: { id }, include: LIST_INCLUDE });

    await this.audit.recordUpdate({
      actor: user,
      entity: "Lead",
      entityId: id,
      entityLabel: `#${lead.leadNo} ${lead.name}`,
      changes: maskPan(diff(before as unknown as Record<string, unknown>, data as Record<string, unknown>)),
      ip,
    });

    return lead;
  }

  /** Only closed leads may be archived — an open lead still needs working. */
  async setArchived(id: string, archived: boolean, user: AuthUser, ip?: string) {
    const lead = await this.findOne(id, user);
    if (archived && lead.status !== LeadStatus.CONVERTED && lead.status !== LeadStatus.LOST) {
      throw new BadRequestException("Only converted or lost leads can be archived");
    }
    const updated = await this.prisma.lead.update({
      where: { id },
      data: { archivedAt: archived ? new Date() : null },
      include: LIST_INCLUDE,
    });
    await this.audit.record({
      actor: user,
      action: AuditAction.UPDATE,
      entity: "Lead",
      entityId: id,
      entityLabel: `#${lead.leadNo} ${lead.name}`,
      changes: { archived: { from: !archived, to: archived } },
      ip,
    });
    return updated;
  }

  /**
   * Who already has this phone number? Shown as a warning while a lead is being
   * typed in — details are limited to what is safe to reveal to the caller.
   */
  async findDuplicates(rawPhone: string, user: AuthUser) {
    const phone = rawPhone.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
    if (!/^[6-9]\d{9}$/.test(phone)) return [];
    const staff = user.role === Role.ADVISOR;

    const [leads, applicants] = await Promise.all([
      this.prisma.lead.findMany({
        where: { phone },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, leadNo: true, name: true, status: true, createdAt: true, archivedAt: true, assignedOfficerId: true, assignedOfficer: { select: { name: true } } },
      }),
      this.prisma.applicant.findMany({
        where: { phone, isPrimary: true },
        take: 5,
        select: {
          name: true,
          application: { select: { id: true, seq: true, createdAt: true, status: true, ownerId: true, owner: { select: { name: true } } } },
        },
      }),
    ]);

    return [
      ...leads.map((l) => ({
        kind: "lead" as const,
        id: l.id,
        title: `${l.name} · lead #${l.leadNo}`,
        status: l.status,
        owner: l.assignedOfficer?.name ?? null,
        createdAt: l.createdAt,
        archived: l.archivedAt !== null,
        // Staff can only open their own records; for the rest they just learn it exists.
        canOpen: !staff || l.assignedOfficerId === user.id,
      })),
      ...applicants.map((a) => ({
        kind: "application" as const,
        id: a.application.id,
        title: `${a.name} · ${this.settings.applicationNo(a.application.seq, a.application.createdAt)}`,
        status: a.application.status,
        owner: a.application.owner?.name ?? null,
        createdAt: a.application.createdAt,
        archived: false,
        canOpen: !staff || a.application.ownerId === user.id,
      })),
    ];
  }

  /**
   * Bulk import from a spreadsheet. Rows are validated and de-duplicated one by
   * one so a single bad row never sinks the batch; the caller gets a per-row
   * outcome to fix and re-upload.
   */
  /** An uploaded Excel or CSV file, read and imported like a pasted batch; problems are reported against the file's own row numbers. */
  async importFile(file: Express.Multer.File | undefined, user: AuthUser, ip?: string) {
    if (!file) throw new BadRequestException("Choose a file to upload.");
    const { rows, sheetRows } = await parseLeadFile(file.buffer, file.originalname);
    const result = await this.bulkCreate({ rows }, user, ip);
    return { ...result, results: result.results.map((r) => ({ ...r, row: sheetRows[r.row - 1] - 1 })) };
  }

  private readonly cityJobs = new Map<string, { state: "running" | "done" | "failed"; total: number; done: number; created: number; duplicates: number; invalid: number; error?: string; at: number }>();

  /** A company list: every sheet, with how many companies each city has and how many of them have a mobile number. */
  async cityScan(file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException("Choose a file to upload.");
    return { sheets: await scanCityFile(file.buffer) };
  }

  /** Adds only the chosen sheet's chosen cities as leads. It runs in the background; the page asks how far it has got. */
  async cityStart(file: Express.Multer.File | undefined, body: { sheet?: string; cities?: string; channel?: string }, user: AuthUser, ip: string) {
    if (!file) throw new BadRequestException("Choose a file to upload.");
    let cities: string[] = [];
    try { cities = JSON.parse(body.cities ?? "[]") as string[]; } catch { /* handled below */ }
    if (!Array.isArray(cities) || !cities.length) throw new BadRequestException("Tick at least one city.");
    const { rows, noMobile } = await readCityRows(file.buffer, body.sheet ?? "", cities.map(String));
    if (!rows.length) throw new BadRequestException("None of those cities has a company with a mobile number.");
    const channel = (body.channel ?? "").trim().slice(0, 60) || "Company data";
    for (const [id, j] of this.cityJobs) if (Date.now() - j.at > 6 * 3600_000) this.cityJobs.delete(id);
    const id = randomUUID();
    const job = { state: "running" as "running" | "done" | "failed", total: rows.length, done: 0, created: 0, duplicates: 0, invalid: 0, error: undefined as string | undefined, at: Date.now() };
    this.cityJobs.set(id, job);
    void (async () => {
      try {
        for (let i = 0; i < rows.length; i += 500) {
          const chunk = rows.slice(i, i + 500).map((r) => ({ name: r.name, phone: r.phone, email: r.email, city: r.city, address: r.address, notes: r.notes, channel }));
          const res = await this.bulkCreate({ rows: chunk }, user, ip);
          job.created += res.created;
          job.duplicates += res.results.filter((r) => r.status === "duplicate").length;
          job.invalid += res.results.filter((r) => r.status === "invalid").length;
          job.done = Math.min(rows.length, i + 500);
        }
        job.state = "done";
      } catch (err) {
        job.state = "failed";
        job.error = err instanceof Error ? err.message : "Something went wrong";
        this.logger.error(`City import stopped: ${job.error}`);
      }
    })();
    return { id, total: rows.length, noMobile };
  }

  cityProgress(id: string) {
    const j = this.cityJobs.get(id);
    if (!j) throw new NotFoundException("That import is no longer being tracked.");
    return j;
  }

  /** The blank import sheet, with drop-downs of the loan types and lead sources in use. */
  async importTemplate() {
    const [products, sources] = await Promise.all([
      this.prisma.loanProduct.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" }, select: { name: true } }),
      this.sources.activeNames(),
    ]);
    return buildLeadTemplate(products.map((p) => p.name), sources);
  }

  /**
   * Loads a big prepared file in the background. The leads carry the batch name, so they raise no "new lead" or "no owner"
   * alerts and can be filtered or removed together; nobody is made their owner. Sending the same file again only adds
   * those not yet there, so a stopped load is finished by repeating it. Progress is read from cityProgress.
   */
  async batchStart(file: Express.Multer.File | undefined, user: AuthUser, ip: string) {
    if (!file) throw new BadRequestException("Choose a file to upload.");
    const rows = parseBatchFile(file.buffer);
    if ([...this.cityJobs.values()].some((j) => j.state === "running")) throw new BadRequestException("An import is already running. Wait for it to finish.");
    const batch = `sheet-${new Date().toISOString().slice(0, 10)}`;
    const id = randomUUID();
    const job = { state: "running" as "running" | "done" | "failed", total: rows.length, done: 0, created: 0, duplicates: 0, invalid: 0, error: undefined as string | undefined, at: Date.now() };
    this.cityJobs.set(id, job);
    void (async () => {
      try {
        for (let i = 0; i < rows.length; i += 200) {
          const res = await this.bulkCreate({ rows: rows.slice(i, i + 200) }, user, ip, { batch });
          job.created += res.created;
          job.duplicates += res.results.filter((r) => r.status === "duplicate").length;
          job.invalid += res.results.filter((r) => r.status === "invalid").length;
          job.done = Math.min(rows.length, i + 200);
        }
        job.state = "done";
      } catch (err) {
        job.state = "failed";
        job.error = err instanceof Error ? err.message : "Something went wrong";
        this.logger.error(`Batch import stopped: ${job.error}`);
      }
    })();
    return { id, total: rows.length };
  }

  async bulkCreate(dto: { rows: (BulkLeadsDto["rows"][number] | BatchRow)[] }, user: AuthUser, ip?: string, options?: BatchOptions) {
    const products = await this.prisma.loanProduct.findMany({ select: { id: true, slug: true, name: true } });
    const productKey = new Map<string, string>();
    for (const p of products) {
      productKey.set(p.slug.toLowerCase(), p.id);
      productKey.set(p.name.toLowerCase(), p.id);
    }

    const normalisePhone = (raw: string) => raw.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
    const officers = new Map<string, string | undefined>();
    const officerNamed = async (name: string | undefined) => {
      if (!name) return undefined;
      if (!officers.has(name)) officers.set(name, (await this.prisma.user.findFirst({ where: { name: { equals: name, mode: "insensitive" }, active: true }, select: { id: true } }))?.id);
      return officers.get(name);
    };
    const seen = new Set<string>();
    const results: { row: number; name: string; status: "created" | "duplicate" | "invalid"; message?: string }[] = [];
    const owner =
      user.role === Role.ADVISOR && this.settings.get<boolean>("pipeline.autoAssignToCreator") ? user.id : undefined;

    for (const [i, row] of dto.rows.entries()) {
      const line = i + 1;
      const phone = normalisePhone(row.phone);
      if (!/^[6-9]\d{9}$/.test(phone)) {
        results.push({ row: line, name: row.name, status: "invalid", message: "Phone must be a 10-digit Indian mobile number" });
        continue;
      }
      if (row.name.trim().length < 2) {
        results.push({ row: line, name: row.name, status: "invalid", message: "Name is too short" });
        continue;
      }
      let loanProductId: string | undefined;
      if (row.product?.trim()) {
        loanProductId = productKey.get(row.product.trim().toLowerCase());
        if (!loanProductId) {
          results.push({ row: line, name: row.name, status: "invalid", message: `Unknown loan product "${row.product}"` });
          continue;
        }
      }
      if (seen.has(phone) || (await this.prisma.lead.findFirst({ where: { phone }, select: { id: true } }))) {
        results.push({ row: line, name: row.name, status: "duplicate", message: "A lead with this phone already exists" });
        continue;
      }
      seen.add(phone);

      const named = options && "officer" in row ? await officerNamed(row.officer) : undefined;
      const imported = await this.prisma.lead.create({
        data: {
          name: row.name.trim(),
          phone,
          email: row.email?.trim().toLowerCase() || undefined,
          city: row.city?.trim() || undefined,
          address: row.address?.trim() || undefined,
          amount: row.amount,
          notes: row.notes,
          employerName: row.company?.trim() || undefined,
          designation: row.designation?.trim() || undefined,
          secondaryPhone: /^[6-9]\d{9}$/.test(normalisePhone(row.secondaryPhone ?? "")) ? normalisePhone(row.secondaryPhone!) : undefined,
          monthlyIncome: row.monthlyIncome,
          employmentType: (row.employmentType as EmploymentType | undefined) || undefined,
          currentExperienceYears: row.experienceYears,
          pincode: row.pincode || undefined,
          workLocation: row.workLocation || undefined,
          pan: row.pan || undefined,
          dateOfBirth: row.dateOfBirth ? new Date(row.dateOfBirth) : undefined,
          questionnaire: importedQuestionnaire(row.questionnaire),
          // the morning of that day, India time
          nextFollowUpAt: row.followUp ? new Date(`${row.followUp}T10:00:00+05:30`) : undefined,
          source: "bulk-upload",
          importBatch: options?.batch,
          legacyRef: "legacyRef" in row ? row.legacyRef?.slice(0, 80) : undefined,
          channel: row.channel?.trim() || undefined,
          loanProductId,
          assignedManagerId: named,
          assignedOfficerId: options ? named : (owner ?? (await this.assignment.pickOfficer(this.prisma, {})) ?? undefined),
        },
        select: { id: true },
      });
      const details = (row.details ?? []).flatMap((d) => {
        const label = String(d?.label ?? "").trim().slice(0, 80);
        const value = String(d?.value ?? "").trim().slice(0, 500);
        return label && value ? [{ key: `import:${label.toLowerCase()}`.slice(0, 80), label, value }] : [];
      });
      if (details.length) await this.saveAnswers(this.prisma, imported.id, "import", details);
      const logs = "logs" in row ? (row.logs ?? []) : [];
      if (logs.length) {
        // dated as they happened, so "last contact" does not read as today
        await this.prisma.followUp.createMany({
          data: logs.slice(0, 20).map((l) => ({ leadId: imported.id, userId: user.id, note: String(l.note).slice(0, 12000), ...(l.at && /^\d{4}-\d{2}-\d{2}$/.test(l.at) && { createdAt: new Date(`${l.at}T10:00:00+05:30`) }) })),
        });
        if (row.followUp) await this.prisma.followUp.create({ data: { leadId: imported.id, userId: user.id, note: "Follow-up date from the uploaded sheet", dueAt: new Date(`${row.followUp}T10:00:00+05:30`) } });
      } else if (row.followUp || row.log) {
        await this.prisma.followUp.create({
          data: { leadId: imported.id, userId: user.id, note: row.log || "Follow-up date from the uploaded sheet", dueAt: row.followUp ? new Date(`${row.followUp}T10:00:00+05:30`) : undefined },
        });
      }
      await this.mirrorPrimaryRequirement(imported.id);
      await this.refreshSegment(imported.id);
      results.push({ row: line, name: row.name, status: "created" });
    }

    const created = results.filter((r) => r.status === "created").length;
    if (created) {
      await this.audit.record({
        actor: user,
        action: AuditAction.CREATE,
        entity: "Lead",
        entityId: "bulk-upload",
        entityLabel: `Bulk import — ${created} lead${created === 1 ? "" : "s"}`,
        changes: { imported: { from: null, to: created } },
        ip,
      });
    }

    return {
      created,
      duplicates: results.filter((r) => r.status === "duplicate").length,
      invalid: results.filter((r) => r.status === "invalid").length,
      results: results.filter((r) => r.status !== "created"),
    };
  }

  async addFollowUp(id: string, dto: CreateFollowUpDto, user: AuthUser) {
    await this.findOne(id, user);
    const followUp = await this.prisma.followUp.create({
      data: { leadId: id, userId: user.id, note: dto.note, dueAt: dto.dueAt },
      include: { user: { select: { id: true, name: true } } },
    });

    // Logging a dated follow-up is how the next action date gets set.
    if (dto.dueAt) {
      await this.prisma.lead.update({
        where: { id },
        data: { nextFollowUpAt: dto.dueAt },
      });
      await this.refreshSegment(id);
      // A dated follow-up tells the team (and the lead's owner) that a call is planned.
      this.events.emit("FOLLOW_UP_NEEDED", { leadId: id, why: "follow-up", dueAt: new Date(dto.dueAt).toISOString(), note: dto.note, by: followUp.user?.name ?? null });
    }
    return followUp;
  }
}
