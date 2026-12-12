import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { LeadsService } from "../leads/leads.service";
import { loanSlug, readCall, type CallDetails } from "./voice-payload";
import { serviceFromCategories } from "../leads/ca-legal-lead";
import { caLegalIntent } from "../whatsapp/ca-legal";
import { EventsService } from "../events/events.service";
import { answerKey, answersByKey, loanFor, parseMoney } from "../whatsapp/intake/intake.engine";
import { bestNeed } from "../whatsapp/intake/intake.need";
import { acceptReading, acceptRequirements, amountsSaid, analyseBasics, checkNeeds, mentions, turnsOf, type Basics } from "./call-analysis";
import { CallReader } from "./call-reader";
import { OutboundService } from "./outbound/outbound.service";

/** The CA or legal services a call was about: what the agent reported, or else what its own words say. */
export function caLegalOf(c: CallDetails): { services: string[]; need: string | null } | null {
  const x = c.extra;
  const wanted = x.serviceInterest === "ca_legal" || x.serviceInterest === "both";
  const said = [x.caLegalService, x.caLegalNeed, c.summary].filter(Boolean).join(". ");
  const found = caLegalIntent(said)?.categories ?? [];
  if (!wanted && !found.length) return null;
  const services = found.length ? found : x.caLegalService ? [x.caLegalService] : ["CA & Legal"];
  return { services, need: x.caLegalNeed ?? x.caLegalService ?? null };
}

/** Why a call needs a person to ring back, or null when nothing is owed (not interested, do not call, wrong number). */
export function followUpReason(c: CallDetails): "human-callback" | "callback-later" | "ca-legal" | "details-collected" | null {
  const x = c.extra;
  if (x.doNotCall) return null;
  const o = x.outcome ?? "";
  if (o === "not_interested" || o === "wrong_number") return null;
  if (x.humanCallback) return "human-callback";
  if (x.callbackTime || o === "callback_later") return "callback-later";
  if (caLegalOf(c)) return "ca-legal";
  return "details-collected";
}

export const VOICE_SOURCE = "ai-telecaller";

export type VoiceOutcome = "LEAD_CREATED" | "LEAD_UPDATED" | "NO_LEAD" | "ERROR" | "DUPLICATE";

/** What the lead's notes say about the call: the agent's own summary first, then what it picked up. */
const rupeesOf = (n: number | null) => (n ? `₹${n.toLocaleString("en-IN")}` : "amount not given");

export function callNote(c: CallDetails, when = new Date(), basics?: Basics): string {
  // The person's own name comes first: everything below is about them.
  const name = basics ? basics.name : c.name;
  const lines = name ? [`Name given on the call: ${name}`] : [];
  lines.push(`AI phone call, ${when.toISOString().slice(0, 16).replace("T", " ")} UTC${c.durationSec ? `, ${c.durationSec}s` : ""}.`);
  if (c.summary) lines.push(c.summary);
  if (c.needs.length > 1) lines.push(`Loans asked for: ${c.needs.map((n) => `${n.name} ${rupeesOf(n.amount)}`).join("; ")}`);
  else if (c.loanType) lines.push(`Loan type: ${c.loanType}`);
  const amount = basics ? basics.amount : c.amount;
  if (amount) lines.push(`Amount: ${amount}`);
  if (basics?.flags.length) lines.push(`NEEDS A CHECK: ${basics.flags.join("; ")}.`);
  if (basics?.gaps.length) lines.push(`Still missing: ${basics.gaps.join(", ")}.`);
  const x = c.extra;
  if (x.doNotCall) lines.push("DO NOT CALL: the person asked not to be called again.");
  if (x.humanCallback) lines.push("CALL BACK: the person asked for a team member to call.");
  if (x.callbackTime) lines.push(`Best time to call: ${x.callbackTime}`);
  if (x.workPhone && x.workPhone !== c.phone) lines.push(`Work number given: ${x.workPhone}`);
  if (x.callbackNumber && x.callbackNumber !== c.phone) lines.push(`CALL BACK ON ${x.callbackNumber} (the number they asked for; they called from ${c.phone ?? "another number"})`);
  const legal = caLegalOf(c);
  if (legal) lines.push(`CA & LEGAL: the caller asked about ${legal.services.join(", ")}${legal.need ? ` (${legal.need})` : ""}. For the CA and legal team to call back.`);
  const more: [string, unknown][] = [
    ["Works as", x.employmentType?.replace("_", "-").toLowerCase()], ["Monthly income", x.monthlyIncome], ["Employer", x.employer], ["Years in job", x.yearsInJob], ["Total experience", x.totalExperience],
    ["Business", x.businessType], ["Years in business", x.businessYears], ["Yearly turnover", x.annualTurnover],
    ["EMIs now (per month)", x.existingEmi], ["CIBIL (as told)", x.cibil], ["Age / birth year", x.ageOrBirthYear],
    ["Property", x.propertyType], ["Property value", x.propertyValue], ["Loan on property", x.propertyHasLoan], ["Co-applicant", x.coApplicant],
  ];
  const told = more.filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => `${k}: ${v}`);
  if (told.length) lines.push(told.join("; "));
  return lines.join("\n").slice(0, 2000);
}

/**
 * Takes the voice agent's end-of-call message, keeps it as received, and turns a connected call from a real
 * mobile number into a lead (or adds to the one that number already has).
 */
@Injectable()
export class VoiceService {
  private readonly log = new Logger("VoiceCalls");

  constructor(
    private prisma: PrismaService,
    private leads: LeadsService,
    private events?: EventsService,
    private reader?: CallReader,
    private outbound?: OutboundService,
  ) {}

  private readonly pending = new Set<Promise<unknown>>();

  /** Lets the slow part (the language model) run after the webhook has answered, and lets a test wait for it. */
  private later(work: Promise<unknown>) {
    const tracked: Promise<unknown> = work.finally(() => this.pending.delete(tracked));
    this.pending.add(tracked);
  }

  idle() {
    return Promise.all([...this.pending]).then(() => undefined);
  }

  /**
   * Reads the call against the loan's own form questions and keeps only what passes every check (see call-analysis.ts): the
   * caller's own words quoted, the value valid for that question, nothing already answered replaced. What was kept and what was
   * not is written on the lead. Never throws, and an AI problem never costs the lead.
   */
  /**
   * A call about more than one person ("my father needs a home loan, and I need a personal loan") makes a lead for each, never one
   * lead with mixed details. The second person's name must really be in the call; they share the phone, so the CRM flags that.
   */
  private async otherClients(firstLeadId: string, call: CallDetails) {
    const whole = call.transcript ?? "";
    for (const o of call.others) {
      try {
        if (!/^[\p{L} .'-]{2,}$/u.test(o.name) || /^(jiya|ria|gia|riya|assistant)$/i.test(o.name.trim())) continue;
        if (whole && !mentions(whole, o.name)) continue; // a name nobody said is not a second person
        const withAmounts = o.needs.filter((n) => n.amount);
        const total = o.needs.length > 1 && withAmounts.length ? withAmounts.reduce((sum, n) => sum + (n.amount ?? 0), 0) : (o.needs[0]?.amount ?? undefined);
        const lead = await this.leads.intake({
          name: o.name,
          phone: call.phone,
          amount: total ?? undefined,
          productSlug: o.needs.find((n) => n.slug)?.slug ?? undefined,
          needs: o.needs.map((n) => ({ productSlug: n.slug ?? undefined, name: n.name, amount: n.amount ?? undefined })),
          source: VOICE_SOURCE,
          detail: `Name given on the call: ${o.name}\nSecond person on the same phone call as lead ${firstLeadId}: the call was about them too.`,
        } as never);
        if (o.needs.length && lead.id !== firstLeadId) await this.leads.addRequirements(lead.id, o.needs, VOICE_SOURCE);
      } catch (err) {
        this.log.warn(`Could not make a lead for a second person on a call: ${(err as Error).message.slice(0, 160)}`);
      }
    }
  }

  async understand(leadId: string, call: CallDetails): Promise<void> {
    try {
      if (!this.reader?.enabled() || !call.transcript) return;
      const turns = turnsOf(call.transcript);
      const caller = turns.filter((t) => t.role === "caller").map((t) => t.text).join("\n");
      if (caller.split(/\s+/).filter(Boolean).length < 25) return; // too short to learn anything from
      const lead = await this.prisma.lead.findUnique({
        where: { id: leadId },
        select: { name: true, city: true, amount: true, loanProduct: { select: { slug: true } }, answers: { select: { key: true, value: true } } },
      });
      if (!lead) return;
      const slug = [loanSlug(call.loanType, call.summary), bestNeed(caller), lead.loanProduct?.slug].find((v) => v && loanFor(v)) ?? null;
      const have = slug ? answersByKey(slug, lead.answers) : {};
      const reading = await this.reader.read(turns, slug, have);
      if (!reading) return;

      // the lead's own basics: only to fill what is still empty, and only from words the caller said
      const data: Prisma.LeadUpdateInput = {};
      const name = typeof reading.name === "string" ? reading.name.trim() : "";
      if (/^(phone enquiry|whatsapp enquiry|unknown)$/i.test(lead.name) && name.length >= 2 && !/^(jiya|ria|gia|riya)$/i.test(name) && mentions(caller, name)) data.name = name.slice(0, 120);
      const city = typeof reading.city === "string" ? reading.city.trim() : "";
      if (!lead.city && city.length >= 2 && mentions(caller, city)) data.city = city.slice(0, 80);
      const amount = reading.loan_amount !== null && reading.loan_amount !== undefined ? parseMoney(String(reading.loan_amount)) : null;
      if (!lead.amount && amount && amountsSaid(caller).includes(amount)) data.amount = amount;
      if (Object.keys(data).length) await this.prisma.lead.update({ where: { id: leadId }, data });

      // every loan the caller asked for, each with its own amount, as the caller's own words show it
      const found = acceptRequirements(reading, caller);
      if (found.length) await this.leads.addRequirements(leadId, found, "ai-telecaller-reading");

      if (!slug) return;
      const { accepted, rejected } = acceptReading(slug, have, reading, caller);
      for (const a of accepted) {
        await this.prisma.leadAnswer.upsert({
          where: { leadId_key: { leadId, key: a.key } },
          create: { leadId, stage: "ai-telecaller-form", key: a.key, label: a.label.slice(0, 80), value: a.value.slice(0, 500) },
          update: {}, // never replaces an answer that is already there
        });
      }
      if (accepted.length || rejected.length) {
        const parts = [
          accepted.length ? `${accepted.length} answer${accepted.length === 1 ? "" : "s"} read from the call and saved (${accepted.map((a) => a.label).join("; ")})` : "nothing could be saved from the call",
          rejected.length ? `not saved, check on the call-back: ${rejected.slice(0, 6).map((r) => `${r.label} (${r.why})`).join("; ")}` : "",
        ].filter(Boolean);
        const label = "Read from the phone call";
        await this.prisma.leadAnswer.upsert({
          where: { leadId_key: { leadId, key: answerKey(label) } },
          create: { leadId, stage: "ai-telecaller-form", key: answerKey(label), label, value: parts.join(". ").slice(0, 480) },
          update: { value: parts.join(". ").slice(0, 480) },
        });
      }
    } catch (err) {
      this.log.warn(`Could not read a call: ${(err as Error).message.slice(0, 200)}`);
    }
  }

  /** Puts what the agent learnt into the lead's own fields, but only where the lead has nothing yet: staff's entries stay. */
  private async fillBlanks(leadId: string, c: CallDetails) {
    try {
      const x = c.extra;
      const now = await this.prisma.lead.findUnique({ where: { id: leadId }, select: { phone: true, secondaryPhone: true, email: true, employmentType: true, monthlyIncome: true, employerName: true, experienceYears: true, currentExperienceYears: true } });
      if (!now) return;
      const data: Prisma.LeadUpdateInput = {};
      if (!now.email && x.email) data.email = x.email;
      // A separate work number, or a number they asked to be called on, is registered as the lead's second number. The number
      // they called from stays the main one unless staff change it, and a number staff entered is never replaced.
      const other = [x.workPhone, x.callbackNumber].find((n) => n && n !== now.phone && n !== c.phone);
      if (!now.secondaryPhone && other) data.secondaryPhone = other;
      if (!now.employmentType && x.employmentType) data.employmentType = x.employmentType;
      if (!now.monthlyIncome && x.monthlyIncome && x.monthlyIncome < 1e8) data.monthlyIncome = x.monthlyIncome;
      if (!now.employerName && x.employer) data.employerName = x.employer;
      // Years in the current job are the current experience; total experience is only set when the caller gave it.
      if (!now.currentExperienceYears && x.yearsInJob && x.yearsInJob < 80) data.currentExperienceYears = x.yearsInJob;
      if (!now.experienceYears && x.totalExperience && x.totalExperience < 80) data.experienceYears = x.totalExperience;
      if (Object.keys(data).length) await this.prisma.lead.update({ where: { id: leadId }, data });
    } catch (err) {
      this.log.warn(`Could not fill lead fields from a call: ${(err as Error).message.slice(0, 200)}`);
    }
  }

  /** A CA or legal enquiry on a call is kept on the lead the same way as one on WhatsApp, so staff see it in one place. */
  private async saveCaLegal(leadId: string, c: CallDetails) {
    const legal = caLegalOf(c);
    if (!legal) return;
    try {
      await this.prisma.lead.updateMany({ where: { id: leadId, serviceDivision: null }, data: serviceFromCategories(legal.services) });
      const put = (key: string, label: string, value: string) =>
        this.prisma.leadAnswer.upsert({
          where: { leadId_key: { leadId, key } },
          create: { leadId, stage: "ai-telecaller-ca-legal", key, label, value: value.slice(0, 500) },
          update: { stage: "ai-telecaller-ca-legal", label, value: value.slice(0, 500) },
        });
      await put("ca-legal-service", "CA & Legal service asked about", legal.services.join(", "));
      if (legal.need) await put("ca-legal-need", "What they need (CA & Legal)", legal.need);
      await put("ca-legal-request", "CA & Legal request", "Asked on a phone call: for the CA and legal team to call");
    } catch (err) {
      this.log.warn(`Could not keep the CA & Legal details from a call: ${(err as Error).message.slice(0, 200)}`);
    }
  }

  async accept(payload: unknown): Promise<{ outcome: VoiceOutcome; leadId?: string }> {
    const call = readCall(payload);

    if (call.callId && (await this.prisma.voiceCall.findUnique({ where: { callId: call.callId }, select: { id: true } }))) {
      return { outcome: "DUPLICATE" };
    }

    let outcome: VoiceOutcome = "NO_LEAD";
    let leadId: string | undefined;
    let error: string | undefined;

    // A call where the caller never said a word (they hung up on the greeting) is not an enquiry, so no lead is made from it.
    const callerSpoke = !call.transcript || /^(user|customer|caller)\s*:/im.test(call.transcript);
    if (call.connected && call.phone && callerSpoke) {
      try {
        // The details the agent reported are checked against what was really said before they go on the lead.
        const basics = analyseBasics(call);
        // Every loan asked for, each with its own amount: the lead's own amount is then the total of them.
        const checked = checkNeeds(call);
        const needs = checked.needs;
        if (checked.flags.length) basics.flags.push(...checked.flags);
        const withAmounts = needs.filter((n) => n.amount);
        const total = needs.length > 1 && withAmounts.length ? withAmounts.reduce((sum, n) => sum + (n.amount ?? 0), 0) : null;
        const lead = await this.leads.intake({
          name: basics.name ?? "Phone enquiry",
          phone: call.phone,
          city: basics.city ?? undefined,
          amount: (total ?? basics.amount) ?? undefined,
          productSlug: (needs.find((n) => n.slug)?.slug ?? loanSlug(call.loanType, call.summary)) ?? undefined,
          source: VOICE_SOURCE,
          detail: callNote(call, new Date(), basics),
        } as never);
        leadId = lead.id;
        if (needs.length) await this.leads.addRequirements(lead.id, needs, VOICE_SOURCE);
        // Another person the call was for gets a lead of their own, with their own loans (the same phone, a different name).
        await this.otherClients(lead.id, call);
        await this.fillBlanks(lead.id, call);
        await this.saveCaLegal(lead.id, call);
        this.later(this.understand(lead.id, call));
        outcome = "isNew" in lead && lead.isNew ? "LEAD_CREATED" : "LEAD_UPDATED";
        const why = followUpReason(call);
        if (why) this.events?.emit("FOLLOW_UP_NEEDED", { leadId: lead.id, why, callbackTime: call.extra.callbackTime, callbackNumber: call.extra.callbackNumber && call.extra.callbackNumber !== call.phone ? call.extra.callbackNumber : null, note: call.summary });
      } catch (err) {
        outcome = "ERROR";
        error = (err as Error).message.slice(0, 500);
        this.log.error(`Could not turn a call into a lead: ${error}`);
      }
    }

    // A call we placed: the contact's status follows the call, and a person who says do not call is never rung again.
    if (this.outbound) {
      await this.outbound.recordResult({ contactId: call.outboundId, phone: call.phone, connectivity: call.connectivity, connected: call.connected, callId: call.callId, leadId: leadId ?? null });
      if (call.extra.doNotCall && call.phone) await this.outbound.addDoNotCall(call.phone, "Asked not to be called, on a call", "call").catch(() => undefined);
    }

    try {
      await this.prisma.voiceCall.create({
        data: {
          callId: call.callId,
          phone: call.phone,
          status: call.status,
          durationSec: call.durationSec,
          outcome,
          leadId,
          error,
          summary: call.summary,
          transcript: call.transcript,
          payload: payload as Prisma.InputJsonValue,
        },
      });
    } catch (err) {
      // The same call delivered twice at once: the other copy won.
      if ((err as { code?: string }).code === "P2002") return { outcome: "DUPLICATE", leadId };
      throw err;
    }
    return { outcome, leadId };
  }
}
