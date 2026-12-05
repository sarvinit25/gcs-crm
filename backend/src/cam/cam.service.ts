import { detailsFromCam } from "../lender-policies/profile-from-lead";
import { buildMasterCam } from "./cam-master";
import { prefillFromAnswers } from "./cam-from-chat";
import { camFromFollowUp } from "./cam-from-followup";
import { consentFrom, istDay, recordConsent } from "../common/consent";
import { prefillFromQuestionnaire } from "./cam-from-questionnaire";
import { EventsService } from "../events/events.service";
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { AuditAction, AuditActorType, Prisma, Role } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { SettingsService } from "../settings/settings.service";
import { LenderPoliciesService } from "../lender-policies/lender-policies.service";
import { decryptSecret, encryptSecret } from "../security/secret-box";
import { checkFormSession, generateFormCode, generateFormToken, hashFormCode, hashFormToken, looksLikeFormToken, maskEmail, signFormSession } from "../customer-form/form-token";
import { AlertsService } from "../alerts/alerts.service";
import { ConfigService } from "@nestjs/config";
import { timingSafeEqual } from "node:crypto";
import { formatDateTimeIST } from "../common/date.util";
import type { AuthUser } from "../auth/auth.decorators";
import { analyse } from "./cam-analysis";
import { buildCamWorkbook } from "./cam-workbook";
import { camFromApplication } from "./cam-from-application";
import { camFromProfile } from "./cam-from-profile";
import { readStatement } from "./statement-read";
import { StatementError } from "./statement-parse";
import {
  FAMILIES,
  FAMILY_LABEL,
  familyOfSlug,
  mergePatch,
  missingCore,
  progress,
  sectionsFor,
  type CamData,
  type Family,
} from "./cam-schema";

const DAY_MS = 86_400_000;
const CODE_VALID_MINUTES = 10;
const CODE_MAX_TRIES = 5;
const CODE_RESEND_SECONDS = 60;
const SESSION_HOURS = 3;
/** Best fit first in the lender sheet. */
const RANK: Record<string, number> = { STRONG: 0, POSSIBLE: 1, EXPERT_REVIEW: 2, EXCLUDED: 3 };

const LEAD_SELECT = {
  id: true,
  leadNo: true,
  name: true,
  phone: true,
  secondaryPhone: true,
  email: true,
  city: true,
  source: true,
  amount: true,
  dateOfBirth: true,
  pan: true,
  address: true,
  pincode: true,
  employmentType: true,
  monthlyIncome: true,
  employerName: true,
  designation: true,
  experienceYears: true,
  currentExperienceYears: true,
  assignedOfficerId: true,
  loanProductId: true,
  loanProduct: { select: { id: true, slug: true, name: true } },
  // what the customer said on WhatsApp or in the website's second form: lays out the CAM so nobody is asked twice
  answers: { select: { key: true, label: true, value: true, stage: true, createdAt: true, updatedAt: true }, take: 600 },
  questionnaire: true,
} satisfies Prisma.LeadSelect;
type LeadRow = Prisma.LeadGetPayload<{ select: typeof LEAD_SELECT }>;

const blank = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

/** What the lead already knows, laid out as CAM answers, so nobody is asked twice. */
export function prefillFromLead(l: Omit<LeadRow, "answers"> & { answers?: { key?: string; label: string; value: string; stage?: string; createdAt?: Date; updatedAt?: Date }[] }): CamData {
  const profile = l.employmentType === "SALARIED" ? "Salaried" : l.employmentType === "PROFESSIONAL" ? "Self-employed professional" : l.employmentType === "BUSINESS" || l.employmentType === "SELF_EMPLOYED" ? "Self-employed business" : null;
  const dob = l.dateOfBirth ? l.dateOfBirth.toISOString().slice(0, 10) : null;
  const own: CamData = {
    applicant: { fullName: l.name, mobile: l.phone, altMobile: l.secondaryPhone, email: l.email, city: l.city, pan: l.pan, dob, address: l.address, pincode: l.pincode },
    loanRequest: { amount: l.amount ? Number(l.amount) : null },
    income: {
      profile,
      declaredMonthly: profile && profile !== "Salaried" && l.monthlyIncome ? Number(l.monthlyIncome) : null,
      employer: profile === "Salaried" ? l.employerName : null,
      designation: profile === "Salaried" ? l.designation : null,
      netMonthly: profile === "Salaried" && l.monthlyIncome ? Number(l.monthlyIncome) : null,
      yearsInJob: profile === "Salaried" && l.currentExperienceYears ? Number(l.currentExperienceYears) : null,
      totalExperience: l.experienceYears ? Number(l.experienceYears) : null,
    },
  };
  const consent = consentFrom(l.answers ?? []);
  if (consent) own.consent = { ...consent };
  // The lead's own details win; then what staff took on the call, then what the customer said in a form, then in a chat.
  const customer = withPrefill(prefillFromAnswers(l.answers ?? []), camFromFollowUp(l.loanProduct?.slug, l.answers ?? []));
  return withPrefill(withPrefill(customer, prefillFromQuestionnaire(l.questionnaire)), own);
}

/**
 * The customer's own CAM form never arrives with consent already answered: it shows only the answer they gave on this
 * form, and they choose it themselves.
 */
export function customerData(prefill: CamData, stored: CamData): CamData {
  const open: CamData = { ...prefill };
  delete open.consent;
  const kept: CamData = { ...stored };
  const how = kept.consent?.how;
  if (how && how !== "CAM form") delete kept.consent;
  return withPrefill(open, kept);
}

/** A consent answer typed on the customer's form is undated until they send the form in. */
function asChosen(next: CamData, patch: unknown): CamData {
  const typed = (patch as { consent?: Record<string, unknown> } | null | undefined)?.consent;
  return typed && "given" in typed ? { ...next, consent: { given: next.consent?.given ?? null, date: null, how: null } } : next;
}

/** Stored answers win; the lead's own details fill only what is still blank. */
export function withPrefill(prefill: CamData, stored: CamData): CamData {
  const out: CamData = {};
  for (const id of new Set([...Object.keys(prefill), ...Object.keys(stored)])) {
    if (id === "_meta") { out[id] = stored[id] ?? {}; continue; }
    const merged: Record<string, unknown> = { ...(prefill[id] ?? {}) };
    for (const [k, v] of Object.entries(stored[id] ?? {})) if (!blank(v) || !(k in merged)) merged[k] = v;
    for (const k of Object.keys(merged)) if (blank(merged[k])) delete merged[k];
    out[id] = merged;
  }
  return out;
}

type LinkState = "open" | "submitted" | "expired" | "revoked";

@Injectable()
export class CamService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private settings: SettingsService,
    private policies: LenderPoliciesService,
    private events?: EventsService,
    private alerts?: AlertsService,
    private config?: ConfigService,
  ) {}

  private get secret() {
    return this.config!.getOrThrow<string>("JWT_SECRET");
  }

  /** The email the code goes to: the customer's, on file. None on file means the link opens without a code. */
  private emailOn(lead: { email: string | null }): string | null {
    return lead.email?.trim().toLowerCase() || null;
  }

  private requireSession(c: { id: string; lead: { email: string | null } }, session: string | undefined) {
    if (this.emailOn(c.lead) && !checkFormSession(this.secret, c.id, session)) throw new ForbiddenException({ message: "Please confirm your email to continue.", code: "SESSION" });
  }

  /** Emails a one-time code to the address on file. The answer is the same whether or not the address matched. */
  async sendCode(token: string, email: string) {
    const c = await this.openCase(token);
    const on = this.emailOn(c.lead);
    if (!on) return { sent: false as const, codeRequired: false as const };
    if (c.otpSentAt && Date.now() - c.otpSentAt.getTime() < CODE_RESEND_SECONDS * 1000) throw new BadRequestException("A code was sent a moment ago. Please check your email, or wait a minute for another.");
    if (String(email ?? "").trim().toLowerCase() === on) {
      const code = generateFormCode();
      await this.prisma.camCase.update({ where: { id: c.id }, data: { otpHash: hashFormCode(this.secret, c.id, code), otpExpiresAt: new Date(Date.now() + CODE_VALID_MINUTES * 60_000), otpAttempts: 0, otpSentAt: new Date() } });
      if (!(await this.alerts!.formCodeEmail(on, code, CODE_VALID_MINUTES))) throw new ServiceUnavailableException("We could not send the email just now. Please try again in a few minutes.");
    }
    return { sent: true as const, validMinutes: CODE_VALID_MINUTES };
  }

  /** Checks the emailed code and, if right, hands back a pass that opens this link for a few hours. */
  async verifyCode(token: string, email: string, code: string) {
    const c = await this.openCase(token);
    const on = this.emailOn(c.lead);
    const pass = () => ({ session: signFormSession(this.secret, c.id, Date.now() + SESSION_HOURS * 3_600_000) });
    if (!on) return pass();
    const bad = new BadRequestException("That code is not right, or it has expired. Please ask for a new one.");
    if (!c.otpHash || !c.otpExpiresAt || c.otpExpiresAt <= new Date() || c.otpAttempts >= CODE_MAX_TRIES || String(email ?? "").trim().toLowerCase() !== on) throw bad;
    const given = Buffer.from(hashFormCode(this.secret, c.id, String(code ?? "")));
    const stored = Buffer.from(c.otpHash);
    if (given.length !== stored.length || !timingSafeEqual(given, stored)) {
      await this.prisma.camCase.update({ where: { id: c.id }, data: { otpAttempts: { increment: 1 } } });
      throw bad;
    }
    await this.prisma.camCase.update({ where: { id: c.id }, data: { otpHash: null, otpExpiresAt: null, otpAttempts: 0 } });
    return pass();
  }

  private company() {
    return { name: this.settings.get<string>("org.name"), phone: this.settings.get<string>("org.phone"), email: this.settings.get<string>("org.email") };
  }

  private async leadFor(id: string, user: AuthUser) {
    const lead = await this.prisma.lead.findFirst({ where: { id, ...(user.role === Role.ADVISOR ? { assignedOfficerId: user.id } : {}) }, select: LEAD_SELECT });
    if (!lead) throw new NotFoundException("Lead not found");
    return lead;
  }

  private async caseFor(leadId: string) {
    return (await this.prisma.camCase.findUnique({ where: { leadId } })) ?? (await this.prisma.camCase.create({ data: { leadId } }));
  }

  /** Reading must not create a record for every lead somebody glances at: a lead with no CAM yet reads as an empty one. */
  private async peek(leadId: string) {
    const found = await this.prisma.camCase.findUnique({ where: { leadId } });
    return found ?? { data: {} as Prisma.JsonValue, tokenHash: null, tokenEnc: null, tokenExpiresAt: null, tokenRevokedAt: null, linkCreatedAt: null, customerOpenedAt: null, customerSavedAt: null, customerSubmittedAt: null, updatedAt: new Date(0), updatedByName: null };
  }

  /** The application raised from this lead, if any, whose newer details fill the CAM's blank boxes. */
  private applicationOf(leadId: string) {
    return this.prisma.application?.findUnique({
      where: { leadId },
      include: {
        applicants: { orderBy: { isPrimary: "desc" } },
        existingLoans: { orderBy: { createdAt: "asc" } },
        references: true,
        documents: { select: { category: true, fileName: true }, orderBy: [{ category: "asc" }, { createdAt: "asc" }] },
        sanction: true,
        disbursements: { orderBy: { disbursedAt: "asc" } },
        lender: { select: { name: true } },
      },
    });
  }

  /** The CAM as it reads: what was saved, over what the lead knows, with blanks filled from the application. */
  private async dataFor(lead: LeadRow, stored: CamData) {
    const base = withPrefill(prefillFromLead(lead), stored);
    const application = (await this.applicationOf(lead.id)) ?? null;
    const fromFile = application ? camFromApplication(base, application, lead.loanProduct?.slug) : base;
    // The lead's loan-profile answers, with anything newer the customer typed on the application form over them.
    const answers = Object.fromEntries((lead.answers ?? []).flatMap((x) => (x.key?.startsWith("lp-") ? [[x.key.slice(3), x.value]] : [])));
    const invite = application ? await this.prisma.applicationInvite?.findFirst({ where: { applicationId: application.id, submittedAt: { not: null } }, orderBy: { submittedAt: "desc" }, select: { profileDraft: true } }) : null;
    for (const [k, v] of Object.entries((invite?.profileDraft ?? {}) as Record<string, unknown>)) if (k.startsWith("lp-") && typeof v === "string") answers[k.slice(3)] = v;
    const place = (lead.answers ?? []).find((x) => x.key === "location")?.value;
    return { data: camFromProfile(fromFile, answers, place), application };
  }

  private familyOf(lead: LeadRow, stored: CamData): Family {
    const chosen = String(stored._meta?.family ?? "");
    return (FAMILIES as string[]).includes(chosen) ? (chosen as Family) : familyOfSlug(lead.loanProduct?.slug);
  }

  private linkState(c: { tokenHash: string | null; tokenExpiresAt: Date | null; tokenRevokedAt: Date | null; customerSubmittedAt: Date | null }, now = new Date()): LinkState | null {
    if (!c.tokenHash) return null;
    if (c.tokenRevokedAt) return "revoked";
    if (c.customerSubmittedAt) return "submitted";
    if (c.tokenExpiresAt && c.tokenExpiresAt <= now) return "expired";
    return "open";
  }

  // ── staff side ──────────────────────────────────────────────

  /** Every lead that has a CAM started, newest first, with where each one stands. Advisors see only their own leads. */
  async list(user: AuthUser, search?: string) {
    const term = (search ?? "").trim().slice(0, 80);
    const cases = await this.prisma.camCase.findMany({
      where: {
        lead: {
          ...(user.role === Role.ADVISOR ? { assignedOfficerId: user.id } : {}),
          ...(term && { OR: [{ name: { contains: term, mode: "insensitive" as const } }, { phone: { contains: term } }] }),
        },
      },
      orderBy: { updatedAt: "desc" },
      take: 200,
      include: { lead: { select: LEAD_SELECT } },
    });
    return cases.map((c) => {
      const stored = (c.data ?? {}) as CamData;
      const family = this.familyOf(c.lead, stored);
      const data = withPrefill(prefillFromLead(c.lead), stored);
      return {
        leadId: c.leadId,
        leadNo: c.lead.leadNo,
        name: c.lead.name,
        phone: c.lead.phone,
        productName: c.lead.loanProduct?.name ?? null,
        familyLabel: FAMILY_LABEL[family],
        progress: progress(family, data),
        linkState: this.linkState(c),
        submittedAt: c.customerSubmittedAt,
        updatedAt: c.updatedAt,
        updatedByName: c.updatedByName,
      };
    });
  }

  async get(leadId: string, user: AuthUser) {
    const lead = await this.leadFor(leadId, user);
    const c = await this.peek(leadId);
    const stored = (c.data ?? {}) as CamData;
    const family = this.familyOf(lead, stored);
    const { data } = await this.dataFor(lead, stored);
    const state = this.linkState(c);
    return {
      lead: { id: lead.id, leadNo: lead.leadNo, name: lead.name, phone: lead.phone, productName: lead.loanProduct?.name ?? null },
      family,
      familyLabel: FAMILY_LABEL[family],
      families: FAMILIES.map((f) => ({ value: f, label: FAMILY_LABEL[f] })),
      sections: sectionsFor(family),
      data,
      analysis: analyse(family, data),
      progress: progress(family, data),
      missing: missingCore(family, data),
      link: {
        state,
        // Who the code goes to; blank means the link opens without one.
        codeTo: this.emailOn(lead) ? maskEmail(this.emailOn(lead)!) : null,
        token: state === "open" || state === "submitted" ? (c.tokenEnc ? decryptSecret(c.tokenEnc) : null) : null,
        expiresAt: c.tokenExpiresAt,
        createdAt: c.linkCreatedAt,
        openedAt: c.customerOpenedAt,
        lastSavedAt: c.customerSavedAt,
        submittedAt: c.customerSubmittedAt,
      },
      updatedAt: c.updatedAt,
      updatedByName: c.updatedByName,
    };
  }

  async save(leadId: string, body: unknown, user: AuthUser, ip?: string) {
    const lead = await this.leadFor(leadId, user);
    const c = await this.caseFor(leadId);
    const b = (body && typeof body === "object" ? body : {}) as { family?: unknown; data?: unknown };
    const stored = (c.data ?? {}) as CamData;
    let next = mergePatch(stored, b.data, this.allSections());
    const live = consentFrom(lead.answers ?? []);
    if (live && next.consent && next.consent.given === live.given && (next.consent.date ?? null) === live.date && (next.consent.how ?? null) === live.how) delete next.consent;
    if (typeof b.family === "string" && (FAMILIES as string[]).includes(b.family)) next = { ...next, _meta: { ...(next._meta ?? {}), family: b.family } };
    await this.prisma.camCase.update({ where: { id: c.id }, data: { data: next as Prisma.InputJsonValue, updatedByName: user.name } });
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "Lead", entityId: lead.id, entityLabel: `${lead.name} · CAM`, ip });
    return this.get(leadId, user);
  }

  /** Every section, for the staff who may touch all of them (the customer is held to the customer sections instead). */
  private allSections() {
    return FAMILIES.flatMap((f) => sectionsFor(f)).filter((s, i, a) => a.findIndex((x) => x.id === s.id) === i);
  }

  async createLink(leadId: string, user: AuthUser, ip?: string) {
    const lead = await this.leadFor(leadId, user);
    if (!/^[6-9]\d{9}$/.test(lead.phone.replace(/\D/g, "").slice(-10))) throw new BadRequestException("Add the customer's mobile number first: the link is meant for that person");
    const c = await this.caseFor(leadId);
    const token = generateFormToken();
    const days = this.settings.get<number>("forms.linkValidDays");
    const now = new Date();
    await this.prisma.camCase.update({
      where: { id: c.id },
      data: { tokenHash: hashFormToken(token), tokenEnc: encryptSecret(token), tokenExpiresAt: new Date(now.getTime() + days * DAY_MS), tokenRevokedAt: null, linkSentById: user.id, linkCreatedAt: now, customerSubmittedAt: null, otpHash: null, otpExpiresAt: null, otpAttempts: 0, otpSentAt: null },
    });
    await this.audit.record({ actor: user, action: AuditAction.CREATE, entity: "Lead", entityId: lead.id, entityLabel: `${lead.name} · CAM link`, ip });
    return this.get(leadId, user);
  }

  /** Emails the live CAM link to the customer's address on file. Only this lead's current link can be sent. */
  async emailLink(leadId: string, url: string, user: AuthUser, ip?: string) {
    const lead = await this.leadFor(leadId, user);
    const c = await this.prisma.camCase.findUnique({ where: { leadId } });
    if (!c?.tokenEnc || this.linkState(c) !== "open") throw new BadRequestException("There is no live link to send. Create one first.");
    const to = this.emailOn(lead);
    if (!to) throw new BadRequestException("Add the customer's email on the lead first.");
    const token = decryptSecret(c.tokenEnc);
    let ok = false;
    try {
      const u = new URL(url);
      ok = (u.protocol === "https:" || u.protocol === "http:") && u.pathname.endsWith(`/cam/${token}`) && !u.search && !u.hash;
    } catch {
      ok = false;
    }
    if (!ok) throw new BadRequestException("That is not this customer's link.");
    const until = (c.tokenExpiresAt ?? new Date()).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
    const sent = await this.alerts!.applicationFormLinkEmail(to, lead.name.split(/\s+/)[0] ?? "there", url, lead.loanProduct?.name ?? "loan", until, true);
    if (!sent) throw new ServiceUnavailableException("The email could not be sent. Check the mail settings.");
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "Lead", entityId: lead.id, entityLabel: `${lead.name} · CAM link emailed`, ip });
    return { sent: true as const, to: maskEmail(to) };
  }

  async revokeLink(leadId: string, user: AuthUser, ip?: string) {
    const lead = await this.leadFor(leadId, user);
    const c = await this.prisma.camCase.findUnique({ where: { leadId } });
    if (c?.tokenHash && !c.tokenRevokedAt) {
      await this.prisma.camCase.update({ where: { id: c.id }, data: { tokenRevokedAt: new Date() } });
      await this.audit.record({ actor: user, action: AuditAction.DELETE, entity: "Lead", entityId: lead.id, entityLabel: `${lead.name} · CAM link withdrawn`, ip });
    }
    return this.get(leadId, user);
  }

  /** The Excel CAM: every sheet, with the numbers worked out and the lenders that may fit. */
  /** Reads an uploaded bank statement for a lead the caller may see. The file and its rows are neither stored nor logged. */
  async readStatement(leadId: string, file: { buffer: Buffer; originalname: string } | undefined, user: AuthUser) {
    await this.leadFor(leadId, user);
    if (!file?.buffer?.length) throw new BadRequestException("Choose a bank statement to read.");
    try {
      return await readStatement(file.buffer, file.originalname ?? "statement");
    } catch (e) {
      if (e instanceof StatementError) throw new BadRequestException(e.message);
      throw new BadRequestException("That statement could not be read. Try the Excel or CSV version.");
    }
  }

  /** The lenders whose recorded rules this customer's CAM meets, best fit first. Shared by the CAM screen and the Excel. */
  private async matchLenders(lead: LeadRow, data: CamData, analysis: ReturnType<typeof analyse>) {
    let match: Awaited<ReturnType<LenderPoliciesService["previewMatch"]>> | null = null;
    let matchNote: string | null = null;
    if (!lead.loanProductId) matchNote = "No loan type is set on this lead, so there is nothing to match against. Set the loan type and try again.";
    else if (!analysis.requested) matchNote = "The loan amount is not known yet, so the lenders cannot be matched. Fill it in and try again.";
    else {
      match = await this.policies.previewMatch(lead.loanProductId, {
        amount: analysis.requested,
        ...(typeof data.applicant?.city === "string" && { city: data.applicant.city }),
        ...(analysis.profile && { employmentType: analysis.profile }),
        ...(analysis.age !== null && { age: analysis.age }),
        ...(analysis.monthlyIncome !== null && { monthlyIncome: analysis.monthlyIncome }),
        existingEmi: analysis.existingEmi,
        ...(analysis.cibil !== null && { creditScore: analysis.cibil }),
        ...(analysis.property.value !== null && { propertyValue: analysis.property.value }),
        // the CAM's words ("Residential flat") brought to the names lenders' rules use, with use, ABB, DPD and the rest
        ...detailsFromCam(data),
        ...(typeof data.income?.constitution === "string" && { constitution: data.income.constitution }),
        ...(typeof data.income?.vintageYears === "number" && { businessVintageMonths: Math.round(data.income.vintageYears * 12) }),
        ...(analysis.financials[0]?.turnover != null && { annualTurnover: analysis.financials[0].turnover }),
        ...(analysis.financials[0]?.netProfit != null && { annualProfit: analysis.financials[0].netProfit }),
        ...(data.income?.gstRegistered === "Yes" && { gstRegistered: true }),
        tenureMonths: analysis.tenureMonths,
      });
      if (!match.length) matchNote = "No lender rules are recorded for this loan type yet.";
      else match = [...match].sort((x, y) => RANK[x.status] - RANK[y.status] || (y.score ?? -1) - (x.score ?? -1) || x.lenderName.localeCompare(y.lenderName));
    }
    return { match, matchNote };
  }

  /** For the CAM screen: the saved answers matched against the lender rules, nothing written. */
  async matchForScreen(leadId: string, user: AuthUser) {
    const lead = await this.leadFor(leadId, user);
    const c = await this.peek(leadId);
    const stored = (c.data ?? {}) as CamData;
    const family = this.familyOf(lead, stored);
    const { data } = await this.dataFor(lead, stored);
    const analysis = analyse(family, data);
    const { match, matchNote } = await this.matchLenders(lead, data, analysis);
    return {
      note: matchNote,
      requested: analysis.requested,
      productName: lead.loanProduct?.name ?? null,
      results: (match ?? []).map((m) => ({ lenderId: m.lenderId, lender: m.lenderName, status: m.status, score: m.score, reasons: m.reasons, checks: m.checks, policyNeedsReview: m.policyNeedsReview, programs: (m.programFit ?? []).length })),
    };
  }

  async exportXlsx(leadId: string, user: AuthUser) {
    const lead = await this.leadFor(leadId, user);
    const c = await this.peek(leadId);
    const stored = (c.data ?? {}) as CamData;
    const family = this.familyOf(lead, stored);
    const { data, application } = await this.dataFor(lead, stored);
    const analysis = analyse(family, data);

    const { match, matchNote } = await this.matchLenders(lead, data, analysis);

    const buffer = await buildCamWorkbook({
      application: application && {
        applicationNo: this.settings.applicationNo(application.seq, application.createdAt),
        status: application.status,
        lender: application.lender?.name ?? null,
        bankReferenceNo: application.bankReferenceNo,
        bankLoginAt: application.bankLoginAt,
        sanction: application.sanction,
        disbursements: application.disbursements,
      },
      lead: { leadNo: lead.leadNo, name: lead.name, phone: lead.phone, email: lead.email, city: lead.city, productName: lead.loanProduct?.name ?? null, productSlug: lead.loanProduct?.slug ?? null, source: lead.source },
      family,
      data,
      analysis,
      match: match?.map((m) => ({ lender: m.lenderName, status: m.status, score: m.score, reasons: m.reasons.map((r) => `${r.ok ? "✓" : "✗"} ${r.text}`).join("\n"), checks: m.checks.join("\n") })) ?? null,
      matchNote,
      company: this.company(),
      generatedBy: user.name,
      generatedAt: formatDateTimeIST(new Date()),
      customerSubmittedAt: c.customerSubmittedAt ? formatDateTimeIST(c.customerSubmittedAt) : null,
    });
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "Lead", entityId: lead.id, entityLabel: `${lead.name} · CAM downloaded` }).catch(() => undefined);
    const safe = lead.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "customer";
    return { buffer, fileName: `CAM-${lead.leadNo}-${safe}.xlsx` };
  }

  /** The team's Master CAM layout, filled from the same figures as the CRM's own CAM. */
  async exportMasterXlsx(leadId: string, user: AuthUser) {
    const lead = await this.leadFor(leadId, user);
    const c = await this.peek(leadId);
    const stored = (c.data ?? {}) as CamData;
    const family = this.familyOf(lead, stored);
    const { data, application } = await this.dataFor(lead, stored);
    const analysis = analyse(family, data);
    const file = application ? await this.prisma.application.findUnique({ where: { leadId }, include: { applicants: { orderBy: { isPrimary: "desc" } }, references: true, existingLoans: { orderBy: { createdAt: "asc" } } } }) : null;
    const documents = ((data.documents?.list ?? []) as { document?: string; status?: string }[]).filter((d) => d.document && !/received|not needed|waived/i.test(d.status ?? ""));
    const sanction = application?.sanction;
    // the CRM's own sheets, with the one for this loan service, follow the Master CAM's
    const own = await this.exportXlsx(leadId, user);
    const buffer = await buildMasterCam({
      crmSheets: Buffer.from(own.buffer),
      data,
      leadName: lead.name,
      productName: lead.loanProduct?.name ?? "",
      lenderName: application?.lender?.name ?? "",
      amount: sanction?.sanctionedAmount ? Number(sanction.sanctionedAmount) : file ? Number(file.requestedAmount) : analysis.requested,
      rate: sanction?.interestRate ? Number(sanction.interestRate) : analysis.rate,
      tenureMonths: sanction?.tenureMonths ?? analysis.tenureMonths,
      people: file?.applicants ?? [],
      references: file?.references ?? [],
      loans: file?.existingLoans ?? [],
      firstEmi: sanction?.firstEmiDate ?? null,
      pending: [...documents.map((d) => d.document!), ...missingCore(family, data).map((m) => `${m.section}: ${m.label}`)],
      today: new Date(),
    });
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "Lead", entityId: lead.id, entityLabel: `${lead.name} · Master CAM downloaded` }).catch(() => undefined);
    const safe = lead.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "customer";
    return { buffer, fileName: `Master-CAM-${lead.leadNo}-${safe}.xlsx` };
  }

  // ── customer side (no login; the link is the credential) ────

  private async loadByToken(token: string) {
    if (!looksLikeFormToken(token)) throw new NotFoundException("This link is not valid.");
    const c = await this.prisma.camCase.findUnique({ where: { tokenHash: hashFormToken(token) }, include: { lead: { select: LEAD_SELECT } } });
    if (!c) throw new NotFoundException("This link is not valid.");
    return c;
  }

  private async openCase(token: string) {
    const c = await this.loadByToken(token);
    const state = this.linkState(c);
    if (state === "submitted") throw new ConflictException("This form has already been sent in. Thank you!");
    if (state !== "open") throw new ConflictException("This link is no longer active. Please ask us for a new one.");
    return c;
  }

  async viewPublic(token: string, session?: string) {
    const c = await this.loadByToken(token);
    const state = this.linkState(c)!;
    const company = this.company();
    const firstName = c.lead.name.split(/\s+/)[0] ?? c.lead.name;
    if (state !== "open") return { state, company, firstName };
    // With an email on file the form stays shut until the emailed code has been entered.
    const on = this.emailOn(c.lead);
    if (on && !checkFormSession(this.secret, c.id, session)) return { state: "code" as const, company, emailHint: maskEmail(on), validMinutes: CODE_VALID_MINUTES };
    if (!c.customerOpenedAt) await this.prisma.camCase.update({ where: { id: c.id }, data: { customerOpenedAt: new Date() } });
    const stored = (c.data ?? {}) as CamData;
    const family = this.familyOf(c.lead, stored);
    const data = customerData(prefillFromLead(c.lead), stored);
    const secs = sectionsFor(family, true);
    // the customer never receives staff-only answers
    const visibleData: CamData = {};
    for (const s of secs) if (data[s.id]) visibleData[s.id] = data[s.id]!;
    return {
      state: "open" as const,
      company,
      firstName,
      familyLabel: FAMILY_LABEL[family],
      expiresAt: c.tokenExpiresAt,
      sections: secs,
      data: visibleData,
      progress: progress(family, data, true),
      missing: missingCore(family, data, true),
    };
  }

  async savePublic(token: string, body: unknown, session?: string) {
    const c = await this.openCase(token);
    this.requireSession(c, session);
    const stored = (c.data ?? {}) as CamData;
    const family = this.familyOf(c.lead, stored);
    const b = (body && typeof body === "object" ? body : {}) as { data?: unknown };
    const next = asChosen(mergePatch(stored, b.data, sectionsFor(family, true)), b.data);
    await this.prisma.camCase.update({ where: { id: c.id }, data: { data: next as Prisma.InputJsonValue, customerSavedAt: new Date() } });
    const data = customerData(prefillFromLead(c.lead), next);
    return { ok: true, progress: progress(family, data, true), missing: missingCore(family, data, true) };
  }

  async submitPublic(token: string, body: unknown, session?: string) {
    const c = await this.openCase(token);
    this.requireSession(c, session);
    const stored = (c.data ?? {}) as CamData;
    const family = this.familyOf(c.lead, stored);
    const b = (body && typeof body === "object" ? body : {}) as { data?: unknown };
    const next = b.data !== undefined ? asChosen(mergePatch(stored, b.data, sectionsFor(family, true)), b.data) : stored;
    const data = customerData(prefillFromLead(c.lead), next);
    const missing = missingCore(family, data, true);
    if (missing.length) throw new BadRequestException(`Please answer: ${missing.slice(0, 5).map((m) => m.label).join("; ")}${missing.length > 5 ? " and more" : ""}`);
    const now = new Date();
    const given = data.consent?.given === "Yes" || data.consent?.given === "No" ? data.consent.given : null;
    if (given) next.consent = { given, date: istDay(now), how: "CAM form" };
    await this.prisma.camCase.update({ where: { id: c.id }, data: { data: next as Prisma.InputJsonValue, customerSavedAt: now, customerSubmittedAt: now } });
    if (given) await recordConsent(this.prisma, c.lead.id, "cam", given).catch((e) => console.error(`Could not keep the consent from the CAM form: ${(e as Error).message}`));
    await this.audit.record({ actor: { id: c.lead.id, name: c.lead.name }, actorType: AuditActorType.CLIENT, action: AuditAction.UPDATE, entity: "Lead", entityId: c.lead.id, entityLabel: `${c.lead.name} · CAM form submitted` });
    this.events?.emit("CAM_SUBMITTED", { leadId: c.lead.id });
    return { ok: true };
  }
}
