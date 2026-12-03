// The fields a lender's credit policy is recorded under, in the wording of the policy master sheet. The priority ones are
// shown on every policy and every flyer reading. Also: the FOIR and rate kept separately for each type of applicant.

export type KeyField = { key: string; label: string; priority: boolean };
const f = (key: string, label: string, priority = false): KeyField => ({ key, label, priority });

export const KEY_FIELDS: KeyField[] = [
  f("programType", "Program", true), f("eligibleMonthlyIncome", "Eligible Monthly Income", true), f("foirRule", "FOIR", true),
  f("abb", "ABB", true), f("abbPeriod", "ABB Period", true), f("industry", "Industry", true), f("margin", "Margin", true),
  f("ltvRule", "Indicative LTV", true), f("dpd12", "DPD in last 12 months", true), f("rtrMob", "RTR MOB (Months)", true),
  f("emiMultiplier", "Existing EMI Multiplier", true),
  f("loanPurpose", "Loan Purpose"), f("employmentVintage", "Employment Vintage"), f("rentalIncome", "Rental Income"),
  f("additionalIncome", "Additional Income"), f("existingEmi", "Existing Monthly EMI"), f("proposedEmi", "Proposed EMI"),
  f("bankAccounts", "Bank Accounts"), f("gstTurnover", "Annual GST Turnover"), f("propertyOccupancy", "Property Occupancy"),
  f("marketValue", "Property Market Value"), f("agreementValue", "Agreement Value"), f("legalStatus", "Legal Status"),
  f("technicalStatus", "Technical Status"), f("policyDeviation", "Policy Deviation"), f("deviationApproval", "Deviation Approval"),
  f("policyStatus", "Policy Confirmation Status"), f("loginMode", "Login Mode"),
];
export type KeyValues = Record<string, string>;

export const APPLICANT_TYPES = ["Salaried", "SEP", "SENP", "Self-employed"] as const;
export type ApplicantType = (typeof APPLICANT_TYPES)[number];
export type ApplicantTerm = { applicantType: ApplicantType; foirPct: number | null; minRate: number | null; maxRate: number | null };

const MAX_VALUE = 300;
const clean = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim().slice(0, MAX_VALUE) : "");

export function cleanKeyFields(raw: unknown): KeyValues {
  const r = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const out: KeyValues = {};
  for (const { key } of KEY_FIELDS) {
    const v = clean(r[key]);
    if (v && !/^(null|n\/?a|not (stated|mentioned|available)|-)$/i.test(v)) out[key] = v;
  }
  return out;
}

/** "Self-employed Non-Professional", "SENP", "Self employed professional", "SEP", "Salaried" as one of our names. */
export function applicantTypeOf(v: unknown): ApplicantType | null {
  const t = clean(v).toLowerCase();
  if (!t) return null;
  if (/\bsenp\b|non[- ]?professional/.test(t)) return "SENP";
  if (/\bsep\b|professional/.test(t)) return "SEP";
  if (/self[- ]?employed|business/.test(t)) return "Self-employed";
  return /salaried/.test(t) ? "Salaried" : null;
}

const pct = (v: unknown, min: number, max: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[%\s]/g, "")) : NaN;
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
const low = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));
const high = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.max(a, b));

/** One row per applicant type. Several figures for one type keep the highest FOIR and the whole rate range. */
export function cleanApplicantTerms(raw: unknown): ApplicantTerm[] {
  const by = new Map<ApplicantType, ApplicantTerm>();
  for (const x of Array.isArray(raw) ? raw.slice(0, 60) : []) {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const applicantType = applicantTypeOf(o.applicantType);
    if (!applicantType) continue;
    const row = { applicantType, foirPct: pct(o.foirPct, 1, 100), minRate: pct(o.minRate, 1, 60), maxRate: pct(o.maxRate, 1, 60) };
    if (row.foirPct === null && row.minRate === null && row.maxRate === null) continue;
    const have = by.get(applicantType);
    by.set(applicantType, have ? { applicantType, foirPct: high(have.foirPct, row.foirPct), minRate: low(have.minRate, row.minRate), maxRate: high(have.maxRate, row.maxRate) } : row);
  }
  return APPLICANT_TYPES.map((t) => by.get(t)).filter((r): r is ApplicantTerm => Boolean(r));
}

/** Adds applicant types and figures that are blank; never replaces one already held. */
export function mergeApplicantTerms(held: ApplicantTerm[], incoming: ApplicantTerm[]): { rows: ApplicantTerm[]; added: string[] } {
  const rows = held.map((r) => ({ ...r }));
  const added: string[] = [];
  for (const inc of incoming) {
    const have = rows.find((r) => r.applicantType === inc.applicantType);
    if (!have) { rows.push({ ...inc }); added.push(inc.applicantType); continue; }
    let any = false;
    for (const k of ["foirPct", "minRate", "maxRate"] as const) if (have[k] === null && inc[k] !== null) { have[k] = inc[k]; any = true; }
    if (any) added.push(inc.applicantType);
  }
  return { rows: cleanApplicantTerms(rows), added };
}

export function mergeKeyFields(held: KeyValues, incoming: KeyValues): { values: KeyValues; added: string[] } {
  const values = { ...held };
  const added: string[] = [];
  for (const { key, label } of KEY_FIELDS) if (!values[key] && incoming[key]) { values[key] = incoming[key]!; added.push(label); }
  return { values, added };
}

/** Joins what several schemes say about each field, without repeating. */
export function combineKeyFields(all: KeyValues[]): KeyValues {
  const out: KeyValues = {};
  for (const { key } of KEY_FIELDS) {
    const v = [...new Set(all.map((k) => k[key]).filter(Boolean))].join("; ").slice(0, MAX_VALUE);
    if (v) out[key] = v;
  }
  return out;
}

const SEGMENTS: [string, RegExp][] = [
  ["eligibleMonthlyIncome", /\b((min(imum)?|eligible|net)\.? (monthly )?(income|salary))\b[^\n]*\d/i],
  ["foirRule", /\bfoir\b[^\n]*\d/i],
  ["abb", /\b(abb|average bank balance)\b/i],
  ["abbPeriod", /\b(abb|average bank balance|banking)\b[^\n]*\b\d+\s*months?\b/i],
  ["margin", /\b(industry|gross|profit|manufactur\w*|trad\w+|service)\b[^\n]*\bmargin\b|\bmargin\b[^\n]*\b(manufactur|trad|service)/i],
  ["ltvRule", /\bltv\b[^\n]*\d/i],
  ["dpd12", /\b(dpd|bounces?|overdue)\b/i],
  ["rtrMob", /\b(rtr|mob)\b/i],
  ["emiMultiplier", /\bemi\b[^\n]*(multiplier|\d(\.\d+)?\s*(x\b|times))|\bmultiplier\b[^\n]*\bemi\b/i],
  ["rentalIncome", /\brent(al)? income\b/i],
  ["employmentVintage", /\b(work|job|employment) (experience|vintage|stability|continuity)\b/i],
  ["loginMode", /\b(scan|physical) log[- ]?in\b|\blog[- ]?in mode\b/i],
];
const PROGRAMS: [string, RegExp][] = [
  ["Income", /\b(income|itr) (program|scheme)\b/i], ["Banking", /\bbanking (program|scheme|surrogate)\b|\bbanking\b(?= *(,|\/|\|))/i],
  ["Gross Margin", /\bgross (margin|profit|receipts?)\b/i], ["RTR", /\brtr\b/i], ["Commercial Purchase", /\bcommercial (property )?purchase\b/i],
  ["Low LTV", /\blow[- ]ltv\b/i], ["GST", /\bgst (program|scheme|surrogate)\b/i],
];

/** What a flyer's or a note's own lines say about these fields, copied as written. */
export function keyFieldsFromText(text: string): KeyValues {
  const parts = text.split(/\n|\||;|(?<=[a-z%)])\.\s/i).map((p) => p.replace(/[*_#•]+/g, " ").replace(/\s+/g, " ").trim()).filter((p) => p.length > 3 && p.length <= 220);
  const raw: KeyValues = {};
  for (const [key, re] of SEGMENTS) {
    const hits = [...new Set(parts.filter((p) => re.test(p)))].slice(0, 3);
    if (hits.length) raw[key] = hits.join("; ");
  }
  const programs = PROGRAMS.filter(([, re]) => re.test(text)).map(([name]) => name);
  if (programs.length) raw.programType = programs.join(", ");
  return cleanKeyFields(raw);
}

const KINDS: [string, RegExp][] = [
  ["Residential", /(?<!non[- ])\bresidential\b(?![^,;/&]*\b(plot|land)s?\b)/i],
  ["Commercial", /\bcommercial\b(?![^,;/&]*\b(plot|land)s?\b)/i],
  ["Industrial", /\bindustrial\b/i],
  ["Plot / land", /\b(plots?|na land|land)\b/i],
];
const MENTIONS: [string, RegExp][] = [
  ["Residential", /\bresidential\b/i], ["Commercial", /\bcommercial\b/i], ["Industrial", /\bindustrial\b/i], ["Plot / land", /\b(plots?|na land)\b/i],
];
const kindsIn = (s: string) => KINDS.filter(([, re]) => re.test(s)).map(([k]) => k);

/**
 * The kinds of property a page says it lends against. Property types rule customers out in the lender match, so only a
 * clear statement counts: a labelled list ("Property: Residential, Commercial"), or a share of value given for two or more
 * kinds ("Residential 75%, Commercial 65%"). A passing mention ("commercial purchase") says nothing about the rest.
 */
export function propertyTypesFromText(text: string): string[] {
  const lines = text.split(/\n|\|/).map((l) => l.replace(/[*_#•]+/g, " ").trim()).filter((l) => l && !/\b(not|negative|excluded?|no)\b[^.]{0,30}\b(accept|fund|allow|consider|propert)|\bnot\b/i.test(l));
  const found = new Set<string>();
  const labelled = /\b(?:(?:eligible|accepted|acceptable)\s+(?:collateral\s+)?propert(?:y|ies)(?:\s+types?)?(?:\s+include)?|propert(?:y|ies)(?:\s+types?)?\s*(?:accepted|covered|funded|considered|eligible|:)|collaterals?\s*(?:accepted|:))\s*[:\-–]?\s*(.{0,200})/i;
  const priced: string[] = [];
  for (const line of lines) {
    const m = line.match(labelled);
    if (m) for (const k of kindsIn(m[1]!.split(/\.\s|;/)[0]!)) found.add(k);
    for (const bit of line.split(/,(?!\d)|;|\//)) if (/\d{2}\s?%/.test(bit) && !/purchase/i.test(bit)) priced.push(...kindsIn(bit));
  }
  if (new Set(priced).size >= 2) for (const k of priced) found.add(k);
  if (!found.size) return [];
  // A list that leaves a kind out would rule customers out, so once a page clearly lists property, every kind it
  // mentions anywhere is taken as accepted. Land alone is never enough to say that nothing else is.
  const page = lines.join("\n").replace(/non[- ]residential/gi, "");
  for (const [k, re] of MENTIONS) if (re.test(page)) found.add(k);
  if (found.size === 1 && found.has("Plot / land")) return [];
  return KINDS.map(([k]) => k).filter((k) => found.has(k));
}
