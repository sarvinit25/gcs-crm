// What the customer answered themselves (website second form, WhatsApp) laid out as answers to the call questionnaire, so staff
// see one form: what the customer already said is filled in, and they ask only what is left. Staff answers saved on the
// questionnaire win over these (see mergeSeed).

import { consentFrom, isConsentRow } from "../common/consent";
import { labelsFor } from "../common/legacy-labels";
import { parseMoney } from "../whatsapp/intake/intake.engine";
import type { QuestionnaireData } from "./questionnaire-data";

type Row = { key?: string; label: string; value: string; stage?: string; createdAt?: Date; updatedAt?: Date };
type LeadBits = { employmentType?: string | null; monthlyIncome?: unknown; employerName?: string | null; designation?: string | null };

const NOT_GIVEN = /^Not (sure|given)/i;

function build(rows: Row[], lead: LeadBits): { data: QuestionnaireData; used: Set<string> } {
  const used = new Set<string>();
  const by = new Map<string, string>();
  for (const r of rows) {
    const v = (r.value ?? "").trim();
    if (v && !NOT_GIVEN.test(v)) for (const l of r.key ? labelsFor(r.key, r.label) : [r.label]) if (!by.has(l.trim().toLowerCase()) || l === r.label) by.set(l.trim().toLowerCase(), v);
  }
  const get = (...starts: string[]): string | undefined => {
    for (const start of starts) for (const [k, v] of by) if (k.startsWith(start.toLowerCase())) { used.add(k); return v; }
    return undefined;
  };
  const money = (...starts: string[]) => {
    const v = get(...starts);
    const n = v ? parseMoney(v) : null;
    return n && n > 0 ? String(n) : undefined;
  };
  const yn = (v: string | undefined) => (v && /^yes/i.test(v) ? "Yes" : v && /^no\b/i.test(v) ? "No" : undefined);

  const v: Record<string, string> = {};
  const put = (no: string, value: string | undefined) => { if (value) v[no] = value.slice(0, 300); };

  if (lead.employmentType === "SALARIED") { put("1.5", "Salaried"); put("4A.6", lead.monthlyIncome ? String(Math.round(Number(lead.monthlyIncome))) : undefined); put("4A.1", lead.employerName ?? undefined); put("4A.3", lead.designation ?? undefined); }

  const age = get("Your age");
  if (age && /^\d{2}$/.test(age.trim())) put("1.6", age.trim());

  put("2.4", get("What do you need the money for?", "What is the loan for?", "What will you use the money for?", "What is the top-up for?"));
  const tenure = get("Preferred repayment period");
  if (tenure && /^\d+(\.\d+)?$/.test(tenure.trim())) put("2.6", tenure.trim());

  const ptype = get("Type of property", "What kind of property?");
  put("3A.1", ptype); put("3C.1", ptype); put("3B.4", ptype);
  const where = get("Location of the property");
  put("3A.2", where); put("3B.7", where); put("3C.2", where);
  const mv = money("Approximate market value");
  put("3A.11", mv); put("3C.6", mv);
  put("3A.10", money("Property price / agreement value"));
  put("3B.14", money("Property price / agreement value"));
  const owner = get("Whose name is the property in?");
  put("3A.12", owner); put("3C.7", owner);
  const use = get("How is the property used today?");
  if (use) put("3C.5", /self/i.test(use) ? "Self-Occupied" : /rented/i.test(use) ? "Rented" : /vacant/i.test(use) ? "Vacant" : undefined);
  put("3C.8", yn(get("Is there already a loan on")));

  const who = get("Name of your employer or business");
  put("4B.1", who); put("4A.1", v["4A.1"] ?? who);
  put("4B.3", get("Your business or profession"));
  put("4B.2", get("How is your business set up?", "How is your business or practice set up?", "How is your enterprise set up?"));

  put("5.1", yn(get("Is your business registered under GST?")));
  const itr = get("ITR filed for how many years?");
  if (itr) put("5.3", /none|^no\b/i.test(itr) ? "No" : "Yes");

  const emiTotal = money("Total EMIs you pay every month", "What is your total existing EMI", "Total repayments the business makes every month");
  const running = get("Is there another running loan", "Do you have any running loans");
  if (emiTotal || (running && yn(running))) put("9.1", emiTotal ? "Yes" : yn(running));

  const cibil = get("Roughly what is your CIBIL", "Your approximate CIBIL");
  if (cibil) {
    const n = /^\s*(\d{3})\s*$/.test(cibil) ? Number(cibil) : undefined;
    put("10.1", n && n >= 300 && n <= 900 ? String(n) : n ? (n >= 750 ? "750+" : n >= 700 ? "700–749" : n >= 650 ? "650–699" : "Below 650") : /750/.test(cibil) ? "750+" : /700/.test(cibil) ? "700–749" : /below 650/i.test(cibil) ? "Below 650" : /650/.test(cibil) ? "650–699" : /not sure|don.?t/i.test(cibil) ? "Don't Know" : undefined);
  }
  const late = get("Any late or missed EMI or card payments");
  if (late) put("10.2", yn(late) ?? (/yes/i.test(late) ? "Yes" : undefined));
  const declined = [...by.entries()].find(([k]) => k.endsWith("application of yours been declined before?"));
  if (declined) { used.add(declined[0]); put("11.1", yn(declined[1])); }

  put("1.7", get("Best time for our expert to call you"));
  const consent = consentFrom(rows);
  if (consent) {
    put("13.1", consent.given);
    put("13.2", consent.date ?? undefined);
    put("13.3", consent.how ?? undefined);
  }
  for (const r of rows) if (isConsentRow(r)) used.add(r.label.trim().toLowerCase());

  const tables: QuestionnaireData["tables"] = {};
  const turnover = money("Annual turnover");
  const profit = money("Net profit as shown");
  if (turnover || profit) tables.itr = { cols: [], rows: [{ ...(turnover ? { to: turnover } : {}), ...(profit ? { np: profit } : {}) }] };
  const bank = get("Bank or NBFC of your biggest running loan");
  if (bank || emiTotal) tables.loans = { cols: [], rows: [{ ...(bank ? { bank } : {}), ...(money("Its monthly EMI") ?? emiTotal ? { emi: (money("Its monthly EMI") ?? emiTotal)! } : {}), ...(money("Amount still to be repaid") ? { out: money("Amount still to be repaid")! } : {}) }] };
  return { data: { v, tables }, used };
}

export const questionnaireFromAnswers = (rows: Row[], lead: LeadBits = {}): QuestionnaireData => build(rows, lead).data;

/** The customer's answers the questionnaire has no place for. They are shown with the enquiry instead, so nothing the customer said is lost. */
export function otherAnswers(rows: Row[], lead: LeadBits = {}): { label: string; value: string }[] {
  const { used } = build(rows, lead);
  return rows
    .filter((r) => (r.value ?? "").trim() && !NOT_GIVEN.test(r.value.trim()))
    .filter((r) => !(r.key ? labelsFor(r.key, r.label) : [r.label]).some((l) => used.has(l.trim().toLowerCase())))
    .map((r) => ({ label: r.label, value: r.value.trim() }));
}

/** What staff saved wins; the customer's own answers fill what is still blank, and a table is taken whole only when staff have none. */
export function mergeSeed(saved: QuestionnaireData, seed: QuestionnaireData): QuestionnaireData {
  const tables = { ...seed.tables };
  for (const [k, t] of Object.entries(saved.tables)) if (t.rows.some((r) => Object.keys(r).length) || t.cols.length) tables[k] = t;
  return { v: { ...seed.v, ...saved.v }, tables };
}
