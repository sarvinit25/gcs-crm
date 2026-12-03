// The customer's consent to share their details with banks and NBFCs and to check their credit report: whether it was
// given, when, and on which form. Read from one place so the lead page, the questionnaire and the CAM always agree.
// "Consent to be contacted" (WhatsApp) is not this consent and is never counted.

import { slug } from "../leads/lead-answers";
import { sanitiseQuestionnaire } from "../leads/questionnaire-data";

export const CONSENT_LABEL = "Consent to share details and check credit report";
/** The question as the website's second form words it. */
export const SECOND_FORM_CONSENT = "Do you confirm the details and consent to sharing and a credit check?";
export const CONSENT_HOW = ["Website enquiry form", "Website second form", "Application form", "CAM form", "In person", "Phone call", "Email", "WhatsApp", "Recorded by staff", "Other"];

export type Consent = { given: "Yes" | "No"; date: string | null; how: string | null };
export type ConsentRow = { key?: string | null; label: string; value: string; stage?: string | null; createdAt?: Date | string | null; updatedAt?: Date | string | null };

const ASKED = new Set([slug(CONSENT_LABEL), slug(SECOND_FORM_CONSENT)]);
// the website's full consent wording, ticked on an enquiry form: "yes (wording consent-2026-11-v1, 2026-12-04T10:00:00.000Z)"
const TICKED = new Set([slug("Consent given"), slug("Agreed to be contacted")]);
const TICK = /^yes\b.*\bwording consent-[\w-]+,\s*([0-9][0-9T:.+-]*Z?)/i;

const HOW_OF_STAGE: Record<string, string> = { application: "Application form", cam: "CAM form", whatsapp: "WhatsApp", staff: "Recorded by staff", "ai-telecaller-form": "Phone call" };

/** The calendar day in India, as YYYY-MM-DD. */
export function istDay(when: Date | string | null | undefined): string | null {
  const d = when ? new Date(when) : null;
  return d && !Number.isNaN(d.getTime()) ? new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10) : null;
}

const rowKey = (r: ConsentRow) => r.key || slug(r.label);

/** Whether this answer row is a statement of consent (so it is not repeated among "other answers"). */
export const isConsentRow = (r: ConsentRow) => ASKED.has(rowKey(r)) || (TICKED.has(rowKey(r)) && TICK.test((r.value ?? "").trim()));

/** What the customer's own forms say. Their latest word counts, so a later "No" replaces an earlier tick. */
export function consentFrom(rows: ConsentRow[]): Consent | null {
  let latest: (Consent & { at: number }) | null = null;
  for (const r of rows) {
    if (!isConsentRow(r)) continue;
    const value = (r.value ?? "").trim();
    const given = /^yes\b/i.test(value) ? "Yes" : /^no\b/i.test(value) ? "No" : null;
    if (!given) continue;
    const ticked = TICKED.has(rowKey(r)) ? TICK.exec(value) : null;
    const when = ticked?.[1] ?? r.updatedAt ?? r.createdAt ?? null;
    const at = when ? new Date(when).getTime() || 0 : 0;
    const how = ticked ? "Website enquiry form" : HOW_OF_STAGE[r.stage ?? ""] ?? "Website second form";
    if (!latest || at >= latest.at) latest = { given, date: istDay(when), how, at };
  }
  return latest ? { given: latest.given, date: latest.date, how: latest.how } : null;
}

/** What staff saved on the questionnaire (section 13) wins; otherwise what the customer's forms say. */
export function consentOf(rows: ConsentRow[], questionnaire?: unknown): Consent | null {
  const v = sanitiseQuestionnaire(questionnaire).v;
  const given = v["13.1"];
  if (given === "Yes" || given === "No") return { given, date: v["13.2"] || null, how: v["13.3"] || null };
  return consentFrom(rows);
}

type AnswerStore = { leadAnswer: { upsert(args: unknown): Promise<unknown> } };

/** Keeps consent the customer gave on the application form or the CAM form on the lead. */
export async function recordConsent(db: unknown, leadId: string, stage: "application" | "cam", given: "Yes" | "No") {
  const key = slug(CONSENT_LABEL);
  await (db as AnswerStore).leadAnswer.upsert({
    where: { leadId_key: { leadId, key } },
    create: { leadId, stage, key, label: CONSENT_LABEL, value: given },
    update: { stage, label: CONSENT_LABEL, value: given },
  });
}
