// What a phone call tells us, checked against the call's own transcript before the CRM accepts it.
//
// The preset flow (all in code, no AI):
//  1. The caller's own lines are separated from the agent's.
//  2. The details the agent reported (name, city, amount) are checked against what was actually said. A detail that matches is
//     accepted; one that cannot be found in the call is still kept but marked "needs a check"; an amount that differs from the
//     figure the caller said is replaced by the figure they said, and flagged.
//  3. Anything a language model reads out of the transcript (see call-reader.ts) goes through the same strict door: it must quote
//     the caller's own words, the quote must be in the transcript, and the value must pass the same check a website form answer does.
// Nothing here decides a loan, and nothing replaces what staff have entered.

import { loanSlug } from "./voice-payload";
import { answerKey, checkAnswer, hasFigure, nextQuestions, parseMoney, resolveField, supportedBy, type Answers } from "../whatsapp/intake/intake.engine";
import { isReference } from "../whatsapp/intake/intake.refs";
import type { CallDetails } from "./voice-payload";

export type Turn = { role: "agent" | "caller"; text: string };

const CALLER = /^(user|customer|caller|client)\s*:/i;
const AGENT = /^(agent|assistant|bot|ai)\s*:/i;

/** The call as turns, the agent's and the caller's kept apart. Lines that carry neither label continue the turn before. */
export function turnsOf(transcript: string | null | undefined): Turn[] {
  const turns: Turn[] = [];
  for (const raw of String(transcript ?? "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const role = CALLER.test(line) ? "caller" : AGENT.test(line) ? "agent" : null;
    if (role) turns.push({ role, text: line.replace(/^[^:]*:\s*/, "") });
    else if (turns.length) turns[turns.length - 1]!.text += ` ${line}`;
  }
  return turns;
}

export const callerText = (transcript: string | null | undefined) => turnsOf(transcript).filter((t) => t.role === "caller").map((t) => t.text).join("\n");
export const callText = (transcript: string | null | undefined) => turnsOf(transcript).map((t) => t.text).join("\n");

/** Every amount the caller said ("20 lakh", "1.5 Cr", "4000000"), in the order said. Years, ages and phone numbers are not amounts. */
export function amountsSaid(text: string): number[] {
  const out: number[] = [];
  const re = /(?<![\d.])(\d[\d,]*(?:\.\d+)?)\s*(crores?|crs?|lakhs?|lacs?|lks?|l|k|thousand|hazaar)?(?![\p{L}\d])/giu;
  for (const m of text.matchAll(re)) {
    const unit = m[2];
    const n = parseMoney(`${m[1]}${unit ?? ""}`);
    if (!n) continue;
    // a bare number is an amount only if it is big enough to be one (not "3 years", "45", or a mobile number of ten digits)
    if (!unit && (n < 100_000 || String(m[1]).replace(/\D/g, "").length >= 10)) continue;
    if (n >= 10_000 && n <= 1_000_000_000) out.push(n);
  }
  return out;
}

/** Is this name or place mentioned anywhere in the text? Lenient on spelling: the first few letters of each word are enough. */
export function mentions(text: string, value: string): boolean {
  const hay = text.toLowerCase();
  return value
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length >= 3)
    .some((w) => hay.includes(w.slice(0, Math.min(4, w.length))));
}

const AGENT_NAMES = /^(jiya|ria|gia|riya|assistant|growth capital( services)?|gcs|ai assistant|phone enquiry|unknown)$/i;

export type Basics = {
  /** The name to use for the lead, or null to leave it unnamed. */
  name: string | null;
  city: string | null;
  amount: number | null;
  /** What needs a person's eye, in plain words. Written on the lead. */
  flags: string[];
  /** What a useful enquiry still lacks, in plain words. */
  gaps: string[];
};

const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/**
 * The call's basics, checked against the transcript. Without a transcript nothing can be checked, so the agent's own
 * report is taken as it is.
 */
/**
 * The loans the model found in the transcript, kept only when the caller's own words name the loan (a quote) and any amount is a
 * figure the caller really said. Never invents a loan or an amount.
 */
export function acceptRequirements(reading: Reading | null, caller: string): { slug: string | null; name: string; amount: number | null }[] {
  const out: { slug: string | null; name: string; amount: number | null }[] = [];
  const said = new Set(amountsSaid(caller));
  for (const r of Array.isArray(reading?.requirements) ? reading!.requirements! : []) {
    const name = String(r?.loan ?? "").trim().slice(0, 80);
    if (!name || !supportedBy(caller, r?.evidence)) continue;
    const slug = loanSlug(name, String(r?.evidence ?? ""));
    const amount = r?.amount !== null && r?.amount !== undefined ? parseMoney(String(r.amount)) : null;
    const key = slug ?? name.toLowerCase();
    if (out.some((o) => (o.slug ?? o.name.toLowerCase()) === key)) continue;
    out.push({ slug, name, amount: amount && said.has(amount) ? amount : null });
  }
  return out.slice(0, 6);
}

/**
 * The loans the caller asked for, checked against what the caller said: an amount that is not among the figures the caller said is
 * left out (and flagged) rather than put against the wrong loan.
 */
export function checkNeeds(call: CallDetails): { needs: CallDetails["needs"]; flags: string[] } {
  const caller = callerText(call.transcript);
  const said = caller.trim().length >= 10 ? new Set(amountsSaid(caller)) : null;
  const flags: string[] = [];
  const needs = call.needs.map((n) => {
    if (n.amount && said && said.size && !said.has(n.amount)) {
      flags.push(`${n.name}: the amount ${n.amount.toLocaleString("en-IN")} was not said in the call, so it was left out`);
      return { ...n, amount: null };
    }
    return n;
  });
  return { needs, flags };
}

export function analyseBasics(call: CallDetails): Basics {
  const flags: string[] = [];
  const gaps: string[] = [];
  const caller = callerText(call.transcript);
  const whole = callText(call.transcript);
  const checkable = Boolean(call.transcript && caller.trim().length >= 10);

  // name
  let name = call.name && call.name.length >= 2 && !AGENT_NAMES.test(call.name.trim()) && !isReference(call.name) ? call.name.trim() : null;
  if (name && checkable && !mentions(whole, name)) flags.push(`The name "${name}" is not in the call's transcript: check it`);

  // city
  let city = call.city && call.city.length >= 2 ? call.city.trim() : null;
  if (city && checkable && !mentions(whole, city)) flags.push(`The city "${city}" is not in the call's transcript: check it`);

  // amount: the figure the caller actually said beats a figure the summary produced
  let amount = call.amount && call.amount > 0 ? call.amount : null;
  if (checkable) {
    const said = [...new Set(amountsSaid(caller))];
    if (amount !== null && said.length && !said.includes(amount)) {
      if (said.length === 1) {
        flags.push(`The call's summary says ${money(amount)} but the caller said ${money(said[0]!)}: ${money(said[0]!)} is used`);
        amount = said[0]!;
      } else {
        flags.push(`The call's summary says ${money(amount)} but the caller said ${said.map(money).join(", ")}: check the amount`);
      }
    } else if (amount === null && said.length === 1) {
      amount = said[0]!;
    } else if (amount === null && said.length > 1) {
      flags.push(`The caller said several amounts (${said.map(money).join(", ")}) and none was marked as the loan: check`);
    }
  }

  const wantsLoan = call.extra.serviceInterest !== "ca_legal";
  if (!name) gaps.push("the caller's name");
  if (wantsLoan && !amount) gaps.push("the loan amount");
  if (wantsLoan && !call.loanType && !call.summary) gaps.push("which loan they need");

  return { name, city, amount, flags, gaps };
}

// -- reading by a language model, accepted only through strict checks ---------------------------

export type Reading = {
  name?: string | null;
  city?: string | null;
  loan_amount?: string | number | null;
  requirements?: { loan?: string; amount?: string | number | null; evidence?: string }[] | null;
  answers?: { key?: string; value?: string; evidence?: string }[] | null;
};

export type Accepted = { key: string; label: string; value: string; evidence: string };
export type Rejected = { label: string; why: string };

/**
 * Which of a model's readings may go on the lead. For each: it must belong to a question that is open on this loan's form, the
 * quoted words must really be in what the CALLER said, an amount or a rate needs a figure in those words, the value must pass the
 * same check a website answer does, and a question that already has an answer is never overwritten.
 */
export function acceptReading(loanSlug: string, have: Answers, reading: Reading | null, caller: string): { accepted: Accepted[]; rejected: Rejected[] } {
  const accepted: Accepted[] = [];
  const rejected: Rejected[] = [];
  const seen = new Set<string>();
  const open = new Set(nextQuestions(loanSlug, have, 200).fields.map((f) => f.key));
  for (const a of Array.isArray(reading?.answers) ? reading!.answers! : []) {
    const key = String(a?.key ?? "");
    const field = resolveField(loanSlug, have, key, String(a?.value ?? ""));
    if (!field) {
      if (key) rejected.push({ label: key, why: "not a question on this loan's form" });
      continue;
    }
    if (seen.has(field.key)) continue;
    seen.add(field.key);
    if ((have[field.key] ?? "").trim() !== "") continue; // already answered: never overwritten
    if (!open.has(field.key)) {
      rejected.push({ label: field.label, why: "that question does not apply to this case" });
      continue;
    }
    const evidence = String(a?.evidence ?? "").trim();
    if (!supportedBy(caller, evidence)) {
      rejected.push({ label: field.label, why: "no matching words from the caller" });
      continue;
    }
    if ((field.kind === "amount" || field.kind === "percent") && !hasFigure(evidence)) {
      rejected.push({ label: field.label, why: "no figure in the caller's words" });
      continue;
    }
    const value = String(a?.value ?? "");
    if (isReference(value)) {
      rejected.push({ label: field.label, why: "the caller pointed back at something said earlier" });
      continue;
    }
    const checked = checkAnswer(field, value);
    if (!checked.ok) {
      rejected.push({ label: field.label, why: checked.hint.slice(0, 120) });
      continue;
    }
    accepted.push({ key: answerKey(field.label), label: field.label, value: checked.value, evidence: evidence.slice(0, 200) });
  }
  return { accepted, rejected };
}
