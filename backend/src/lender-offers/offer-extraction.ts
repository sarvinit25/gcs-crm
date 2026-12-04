import { cleanSheet, type SheetData } from "../lender-policies/policy-sheet-schema";
import { MAX_NOTES, cleanConditions, cleanPrograms, cleanTables, commonConditions, conditionsText, mergeConditions, mergePrograms, type Conditions, type Conflict, type Program, type ProgramTable } from "../lender-policies/policy-extras";

// What a flyer, poster or forwarded message says about a lender, as plain data. The AI only reads; everything it returns
// passes through `normalizeExtraction` here, so a bad or invented value is dropped before a person ever sees it.

import { applicantTypeOf, cleanApplicantTerms, cleanKeyFields, combineKeyFields, keyFieldsFromText, mergeApplicantTerms, mergeKeyFields, propertyTypesFromText, type ApplicantTerm, type KeyValues } from "../lender-policies/key-fields";

export type OfferKind = "LENDER_OFFER" | "SERVICE_PROVIDER" | "OTHER";

export type OfferContact = { name: string | null; designation: string | null; phone: string | null; altPhone?: string | null; email: string | null };

import type { Checks, Flag } from "./offer-verify";

export type OfferTerms = {
  /** The product's own name on the flyer (for example "Quasi" or "Property Power"). */
  scheme: string | null;
  /** A named version of the product the page is about ("HL Prime", "HL Near Prime"), so its programs stay apart from another version's. */
  productLine?: string | null;
  /** Chosen by a person: the program already held that this scheme updates, whatever the flyer calls it. */
  mergeInto?: string | null;
  /** The page's own tables for this scheme. */
  tables?: ProgramTable[];
  /** One of our loan-product slugs, or null when the flyer's product is not one we offer. */
  productSlug: string | null;
  minAmount: number | null;
  maxAmount: number | null;
  /** Percent a year. */
  minRate: number | null;
  maxRate: number | null;
  minTenureMonths: number | null;
  maxTenureMonths: number | null;
  rateType: "FLOATING" | "FIXED" | null;
  processingFee: string | null;
  loginFee?: string | null;
  employmentTypes: string[];
  gstRequired: boolean | null;
  minCreditScore: number | null;
  allIndia: boolean | null;
  cities: string[];
  propertyTypes?: string[];
  /** FOIR and rate where the page states them separately for a type of applicant. */
  applicantTerms?: ApplicantTerm[];
  /** The policy master sheet's fields, as the page words them. */
  keyFields?: KeyValues;
  ltv: string | null;
  documents: string[];
  charges: string | null;
  turnaround: string | null;
  notes: string | null;
  minAge: number | null;
  maxAge: number | null;
  /** The smallest annual turnover a borrower needs, in rupees. */
  minTurnover: number | null;
  minVintageMonths: number | null;
  /** The highest share of income that may go to EMIs, as a percentage. */
  foirPct: number | null;
  /** Who the scheme is for and how income is judged, in plain words. */
  who: string | null;
  /** Rating, DSCR, guarantee, security, moratorium, end use and the like. */
  conditions: Conditions;
  /** The exact words printed on the flyer that each figure was taken from (field name → quote). Proof for a person to compare. */
  evidence?: Record<string, string>;
};

export type Extraction = {
  kind: OfferKind;
  summary: string;
  lenderName: string | null;
  lenderType: "BANK" | "NBFC" | null;
  website: string | null;
  /** The lender's office address and city, when the page prints them. */
  address: string | null;
  city: string | null;
  contacts: OfferContact[];
  offers: OfferTerms[];
  /** The last day the offer holds (YYYY-MM-DD), when the page prints one. */
  validTill: string | null;
  /** The details of the standard policy one-pager that the page states (fees, ROI, LTV, tenure, charges and so on). Blank = not stated. */
  sheet: SheetData;
  /** How far this reading can be trusted: how many times it was read, what was read, and the figures to check. */
  checks?: Checks;
};

const KINDS: OfferKind[] = ["LENDER_OFFER", "SERVICE_PROVIDER", "OTHER"];
const EMPLOYMENT = ["Salaried", "Self-employed", "Professional", "Business"];

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const t = String(v).replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
};
const list = (v: unknown, max: number, each: number): string[] =>
  Array.isArray(v) ? [...new Set(v.map((x) => text(x, each)).filter((x): x is string => Boolean(x)))].slice(0, max) : [];

/** "₹10 Lacs", "7.5 lakh", "2 crore", "1,50,000" or a plain number, as rupees. Anything else is unknown. */
export function toRupees(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
  if (typeof v !== "string") return null;
  const m = v.toLowerCase().replace(/[₹,]/g, "").trim().replace(/^(rs\.?|inr)\s*/, "").trim().match(/^(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|l|crores?|crs?|k)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2] ?? "";
  const scale = /^(lakh|lac|l)/.test(unit) ? 1e5 : /^(crore|cr)/.test(unit) ? 1e7 : unit === "k" ? 1e3 : 1;
  return Math.round(n * scale);
}

const percent = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/%/g, "").trim()) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) / 100 : null;
};

const whole = (v: unknown, min: number, max: number): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.trim()) : NaN;
  return Number.isFinite(n) && Math.round(n) >= min && Math.round(n) <= max ? Math.round(n) : null;
};

/** A phone number as ten digits when it is an Indian number, otherwise left as the digits written. */
export function cleanPhone(v: unknown): string | null {
  return phonesOf(v)[0] ?? null;
}

/** Every number written in one place ("8983442557 / 8830154968", "98200 12345, 98200 54321"), in order, each cleaned on its own. */
export function phonesOf(v: unknown): string[] {
  const parts = String(v ?? "").split(/\s*(?:\/|,|;|&|\bor\b|\band\b|\n)\s*/i).filter((p) => /\d/.test(p));
  return [...new Set(parts.map(onePhone).filter((p): p is string => p !== null))];
}

function onePhone(v: string): string | null {
  const digits = String(v ?? "").replace(/\D/g, "");
  const tail = digits.length >= 12 && digits.startsWith("91") ? digits.slice(-10) : digits.length === 11 && digits.startsWith("0") ? digits.slice(1) : digits;
  return tail.length >= 8 && tail.length <= 15 ? tail : null;
}

const email = (v: unknown): string | null => {
  const t = text(v, 120)?.toLowerCase() ?? null;
  return t && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? t : null;
};

/** Keeps a range the right way round: a flyer's "10 to 5" is a misreading, not a rule. */
const ordered = (lo: number | null, hi: number | null): [number | null, number | null] => (lo !== null && hi !== null && lo > hi ? [hi, lo] : [lo, hi]);

/** The newer fields of a scheme: ages, turnover, vintage, FOIR, who it is for, and its conditions. */
function ageAndMore(raw: Record<string, unknown>): Pick<OfferTerms, "minAge" | "maxAge" | "minTurnover" | "minVintageMonths" | "foirPct" | "who" | "conditions" | "evidence"> {
  const [minAge, maxAge] = ordered(whole(raw.minAge, 18, 100), whole(raw.maxAge, 18, 100));
  const turnover = toRupees(raw.minTurnover);
  const foir = percent(raw.foirPct);
  return {
    minAge,
    maxAge,
    minTurnover: turnover ? turnover : null,
    minVintageMonths: whole(raw.minVintageMonths, 1, 600),
    foirPct: foir !== null && foir > 0 ? foir : null,
    who: text(raw.who, 300),
    conditions: cleanConditions(raw.conditions),
    evidence: cleanEvidence(raw.evidence),
  };
}

/** "Max Tenure 5 yrs" or "tenure: 20 years" written in a scheme's notes, as months. Used only when no tenure was given as a figure. */
export function tenureFromText(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const m = v.match(/tenure[^0-9]{0,15}(\d{1,3}(?:\.\d+)?)\s*(years?|yrs?|months?|mos?)\b/i);
  if (!m) return null;
  const n = Number(m[1]);
  const months = /^y/i.test(m[2]!) ? Math.round(n * 12) : Math.round(n);
  return months >= 1 && months <= 600 ? months : null;
}

function cleanEvidence(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (v && typeof v === "object" && !Array.isArray(v)) for (const [k, q] of Object.entries(v as Record<string, unknown>)) { const t = text(q, 200); if (t && k.length <= 40) out[k] = t; }
  return out;
}

function terms(raw: Record<string, unknown>, slugs: ReadonlySet<string>): OfferTerms {
  // A monthly rate (2.7% a month) is stored as the yearly figure, since that is what the matcher compares.
  const perMonth = String(raw.ratePeriod ?? "").toUpperCase() === "MONTH";
  const yearly = (n: number | null) => (n !== null && perMonth ? Math.round(n * 12 * 100) / 100 : n);
  const rate = (v: unknown) => { const n = yearly(percent(v)); return n !== null && n <= 100 ? n : null; };
  // A printed "0" or "nil" is no loan size at all; it must not read as a minimum of zero.
  const rupeesOrNull = (v: unknown) => { const n = toRupees(v); return n ? n : null; };
  const [minAmount, maxAmount] = ordered(rupeesOrNull(raw.minAmount), rupeesOrNull(raw.maxAmount));
  const [minRate, maxRate] = ordered(rate(raw.minRate), rate(raw.maxRate ?? raw.minRate));
  const [minTenureMonths, maxTenureMonths] = ordered(whole(raw.minTenureMonths, 1, 600), whole(raw.maxTenureMonths, 1, 600) ?? tenureFromText(raw.notes) ?? tenureFromText(raw.who));
  const slug = text(raw.productSlug, 60);
  const employment = list(raw.employmentTypes, 6, 40)
    .map((e) => EMPLOYMENT.find((x) => x.toLowerCase().replace(/[^a-z]/g, "") === e.toLowerCase().replace(/[^a-z]/g, "")) ?? null)
    .filter((e): e is string => Boolean(e));
  const rateType = String(raw.rateType ?? "").toUpperCase();
  return {
    scheme: text(raw.scheme, 80),
    productLine: text(raw.productLine, 40),
    mergeInto: text(raw.mergeInto, 80),
    tables: cleanTables(raw.tables),
    productSlug: slug && slugs.has(slug) ? slug : null,
    minAmount,
    maxAmount,
    minRate: minRate ?? (maxRate !== null ? maxRate : null),
    maxRate,
    minTenureMonths,
    maxTenureMonths,
    rateType: rateType === "FIXED" || rateType === "FLOATING" ? rateType : null,
    processingFee: text(raw.processingFee, 200),
    loginFee: text(raw.loginFee, 200),
    employmentTypes: [...new Set(employment)],
    gstRequired: typeof raw.gstRequired === "boolean" ? raw.gstRequired : null,
    minCreditScore: whole(raw.minCreditScore, 300, 900),
    allIndia: typeof raw.allIndia === "boolean" ? raw.allIndia : null,
    cities: list(raw.cities, 40, 60),
    propertyTypes: propertyCategories(list(raw.propertyTypes, 20, 80)),
    applicantTerms: cleanApplicantTerms(raw.applicantTerms),
    keyFields: cleanKeyFields(raw.keyFields),
    // LTV is a percentage; a property type or document list put here by mistake is dropped.
    ltv: ((t) => (t && /\d\s*%/.test(t) ? t : null))(text(raw.ltv, 700)),
    documents: list(raw.documents, 20, 120),
    charges: text(raw.charges, 300),
    turnaround: text(raw.turnaround, 120),
    notes: text(raw.notes, 1500),
    ...ageAndMore(raw),
  };
}

/** A printed date as YYYY-MM-DD, or null when it is not a real date. */
const isoDate = (v: unknown): string | null => {
  const t = typeof v === "string" ? v.trim() : "";
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(`${t}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== t ? null : t;
};

/** "ASM :- Alok Gupta" is a title and a name printed together: they are kept apart. */
function person(name: string | null, designation: string | null): { name: string | null; designation: string | null } {
  const m = name?.match(/^(ASM|RSM|ZSM|TSM|BSM|SM|RM|BM|TL|DSM)\s*[:\-–—]+\s*(.+)$/i);
  return m ? { name: m[2]!.trim(), designation: designation ?? m[1]!.toUpperCase() } : { name, designation };
}

/**
 * For the AI's reading only: a box headed "₹3 Crore" states a ceiling, and "₹5 Crore audited / ₹1 Crore unaudited" states
 * two ceilings. A smallest loan is kept only when the words quoted for it say it is one.
 */
export function dropFalseMinimums(x: Extraction): Extraction {
  const offers = x.offers.map((o) => {
    if (o.minAmount === null) return o;
    const quote = o.evidence?.minAmount ?? "";
    const saysMinimum = /\b(min(imum)?|from|above|onwards?|start\w*|between|to)\b|\d\s*[a-z.]*\s*[-–]|\+|>/i.test(quote) && !/net\s*worth|turnover/i.test(quote);
    return saysMinimum && o.minAmount !== o.maxAmount ? o : { ...o, minAmount: null };
  });
  return { ...x, offers };
}

/** "Normal Income Program| Up to ₹10 Cr" rows of a pasted message, as program names with their funding limit in rupees. */
export function programRowsFromText(input: string): { name: string; maxAmount: number; ltv: string | null; who: string | null }[] {
  const rows: { name: string; maxAmount: number; ltv: string | null; who: string | null }[] = [];
  let inTable = false;
  for (const line of input.split(/\n/)) {
    if (/^\s*programs?\s*\|/i.test(line)) { inTable = true; continue; }
    if (!line.trim()) inTable = false;
    const m = /^\s*(?:\d+\s*[).]\s*)?(.{3,90}?)\s*\|\s*(?:up\s*to\s*)?(?:₹|rs\.?)?\s*([\d.]+)\s*(crores?|crs?|lakhs?|lacs?|l)\b/i.exec(line);
    if (!m || !(inTable || /program|scheme/i.test(m[1]!))) continue;
    const n = Number(m[2]);
    if (!Number.isFinite(n) || n <= 0) continue;
    const unit = /^c/i.test(m[3]!) ? 10_000_000 : 100_000;
    const name = m[1]!.replace(/\s+/g, " ").trim();
    const ltv = /\((\d{2,3})\s*%\s*ltv\)/i.exec(name)?.[1];
    const who = /\(([^)]*\d\s*x[^)]*)\)/i.exec(name)?.[1]?.trim();
    rows.push({ name, maxAmount: Math.round(n * unit), ltv: ltv ? `${ltv}%` : null, who: who ?? null });
  }
  return rows;
}

/**
 * Two things a reading gets wrong however it is asked, mended from the page itself: "8.00% onwards" is a starting rate and
 * not a range of 8 to 8, and a "Program | Funding Limit" table is a list of programs, not notes.
 */
export function withTextFixes(x: Extraction, pasted: string | undefined, slugs: ReadonlySet<string>): Extraction {
  let offers = x.offers.map((o) => {
    const quote = o.evidence?.minRate ?? "";
    return o.minRate !== null && o.maxRate === o.minRate && /onwards?|upwards|starting|\+/i.test(quote) ? { ...o, maxRate: null } : o;
  });
  // What the scheme's own words say, where the reading left the box empty.
  offers = offers.map((o) => {
    const own = [o.notes, o.who].filter(Boolean).join("\n");
    const onlyOne = new Set(offers.map((x) => x.productSlug)).size === 1;
    const page = onlyOne && pasted ? `${own}\n${pasted}` : own;
    return {
      ...o,
      propertyTypes: o.propertyTypes?.length ? o.propertyTypes : propertyTypesFromText(page),
      keyFields: mergeKeyFields(o.keyFields ?? {}, keyFieldsFromText(offers.length === 1 ? page : own)).values,
    };
  });
  const rows = pasted ? programRowsFromText(pasted) : [];
  const first = offers.find((o) => o.productSlug);
  if (rows.length >= 2 && first?.productSlug) {
    const have = new Set(offers.map((o) => (o.scheme ?? "").toLowerCase()));
    const fresh = rows.filter((r) => !have.has(r.name.toLowerCase())).map((r) => terms({ scheme: r.name, productSlug: first.productSlug, maxAmount: r.maxAmount, ltv: r.ltv, who: r.who }, slugs));
    // a loan-to-value that belongs to one program must not become the product's
    offers = offers.map((o) => (o.ltv && /program|scheme/i.test(o.ltv) ? { ...o, ltv: null } : o));
    offers = [...offers, ...fresh].slice(0, 20);
  }
  return { ...x, offers };
}

/** True when the page itself says the offer has ended before `today` (YYYY-MM-DD). */
export const offerEnded = (validTill: string | null | undefined, today: string) => Boolean(validTill && validTill < today);

/** Turns whatever the model returned into a safe Extraction. `slugs` are the loan types this CRM knows. */
function cleanChecks(raw: unknown): Checks {
  const c = raw as Partial<Checks>;
  const flags = (Array.isArray(c.flags) ? c.flags : []).slice(0, 80).filter((f) => f && typeof f === "object").map((f) => ({
    scheme: text(f.scheme, 80) ?? "", field: text(f.field, 60) ?? "", label: text(f.label, 80) ?? "",
    reason: (["readings-differ", "out-of-range", "proof-mismatch", "scheme-in-one-reading"].includes(f.reason) ? f.reason : "readings-differ") as Flag["reason"],
    readingA: text(f.readingA, 200), readingB: text(f.readingB, 200), evidence: text(f.evidence, 200),
  }));
  return { readings: c.readings === 2 ? 2 : 1, input: c.input === "pdf" || c.input === "image" ? c.input : "text", flags };
}

export function normalizeExtraction(raw: unknown, slugs: ReadonlySet<string>): Extraction {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const kind = KINDS.includes(r.kind as OfferKind) ? (r.kind as OfferKind) : "OTHER";
  const contacts = (Array.isArray(r.contacts) ? r.contacts : [])
    .map((c): OfferContact => {
      const o = (c ?? {}) as Record<string, unknown>;
      const numbers = phonesOf(`${o.phone ?? ""} / ${o.altPhone ?? ""}`);
      return { ...person(text(o.name, 120), text(o.designation, 80)), phone: numbers[0] ?? null, altPhone: numbers[1] ?? null, email: email(o.email) };
    })
    .filter((c) => c.phone || c.email)
    .slice(0, 10);
  const offers = kind === "LENDER_OFFER" ? (Array.isArray(r.offers) ? r.offers : []).slice(0, 20).map((o) => terms((o ?? {}) as Record<string, unknown>, slugs)) : [];
  const type = String(r.lenderType ?? "").toUpperCase();
  return {
    kind,
    summary: text(r.summary, 400) ?? "",
    lenderName: text(r.lenderName, 120),
    lenderType: type === "BANK" || type === "NBFC" ? type : null,
    website: text(r.website, 200),
    address: text(r.address, 300),
    city: text(r.city, 60),
    contacts,
    offers,
    validTill: isoDate(r.validTill),
    sheet: kind === "LENDER_OFFER" ? cleanSheet(r.sheet ?? r.policySheet) : {},
    ...(r.checks && typeof r.checks === "object" ? { checks: cleanChecks(r.checks) } : {}),
  };
}

const LEGAL = new Set(["private", "pvt", "limited", "ltd", "co", "company", "corp", "corporation", "and", "the", "of"]);
/** Words that many different lenders share, so they can only be ignored when that leaves exactly one lender standing. */
const GENERIC = new Set(["bank", "finance", "financial", "services", "investment", "holdings"]);
const words = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w && !LEGAL.has(w));
const compact = (ws: string[]) => ws.join("");

/**
 * The lender already in the CRM that this name means, or null when it is not certain.
 * First the whole name must match (only "Ltd", "Pvt" and the like are ignored), so "Axis Finance" is never taken for
 * "Axis Bank". Failing that, words such as Bank and Finance are ignored, but only if exactly ONE lender is left standing:
 * "Bajaj Housing Finance Ltd" finds "Bajaj Housing", while a bare "Axis" matches nobody because two lenders fit.
 */
export function bestLender<T extends { id: string; name: string; shortName?: string | null }>(name: string | null, lenders: T[]): T | null {
  if (!name) return null;
  const target = words(name);
  if (!target.length) return null;
  const names = (l: T) => [l.name, ...(l.shortName ? [l.shortName] : [])].map(words).filter((w) => w.length);
  const exact = lenders.filter((l) => names(l).some((w) => compact(w) === compact(target)));
  if (exact.length) return exact.length === 1 ? exact[0]! : null;
  // "Jio Credit Ltd. HL Near Prime" is Jio Credit with a product's name after it. Only a lender whose whole name (two words
  // or more) opens the text counts, and not when what follows names another kind of business.
  const opens = lenders.filter((l) => names(l).some((w) => w.length >= 2 && w.length < target.length && w.every((x, i) => target[i] === x) && !target.slice(w.length).some((x) => GENERIC.has(x) || x === "housing" || x === "home")));
  if (opens.length === 1) return opens[0]!;
  const loose = (ws: string[]) => compact(ws.filter((w) => !GENERIC.has(w)));
  const key = loose(target);
  if (!key) return null;
  const fits = lenders.filter((l) => names(l).some((w) => loose(w) === key));
  return fits.length === 1 ? fits[0]! : null;
}

const lo = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));
const hi = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.max(a, b));

export type PolicyDraft = {
  productSlug: string;
  minAmount: number | null;
  maxAmount: number | null;
  minRate: number | null;
  maxRate: number | null;
  minTenureMonths: number | null;
  maxTenureMonths: number | null;
  rateType: "FLOATING" | "FIXED" | null;
  processingFee: string | null;
  loginFee?: string | null;
  specialScheme: string | null;
  employmentTypes: string[];
  gstRequired: boolean;
  minCreditScore: number | null;
  allIndia: boolean;
  cities: string[];
  propertyTypes?: string[];
  applicantTerms?: ApplicantTerm[];
  keyFields?: KeyValues;
  notes: string | null;
  schemes: number;
  minAge: number | null;
  maxAge: number | null;
  minAnnualTurnover: number | null;
  minBusinessVintageMonths: number | null;
  foirPct: number | null;
  /** The page is about a named version of the product ("HL Affordable"): its limits stay with its own programs. */
  versioned?: boolean;
  /** One entry per named scheme, kept only when the flyer lists two or more under this loan type. */
  programs: Program[];
  conditions: Conditions;
};

/** A flyer's scheme as a program entry: its own figures, so they are not blurred into the loan type's range. */
const programName = (g: OfferTerms) => {
  if (g.mergeInto) return g.mergeInto;
  if (!g.scheme) return g.productLine ?? null;
  return g.productLine && !squash(g.scheme).includes(squash(g.productLine)) ? `${g.productLine}: ${g.scheme}` : g.scheme;
};
/** Our four applicant types as the two a program records. */
const programTypes = (types: string[] = []) => [...new Set(types.map((t) => (t === "Salaried" ? "SALARIED" : "SELF_EMPLOYED")))];
/** The FOIR and rate rows of one scheme: those it states per applicant type, else its own figures when it is for one type only. */
function applicantRows(g: OfferTerms): ApplicantTerm[] {
  if (g.applicantTerms?.length) return g.applicantTerms;
  const only = g.employmentTypes.length === 1 ? g.employmentTypes[0]! : null;
  const named = applicantTypeOf(g.scheme);
  const type = named ?? (only === "Professional" ? "SEP" : applicantTypeOf(only));
  return type ? cleanApplicantTerms([{ applicantType: type, foirPct: g.foirPct, minRate: g.minRate, maxRate: g.maxRate }]) : [];
}
const programOf = (g: OfferTerms): Program | null =>
  programName(g)
    ? cleanPrograms([{ name: programName(g), propertyTypes: g.propertyTypes, employmentTypes: programTypes(g.employmentTypes), tables: g.tables, maxFoirPct: g.foirPct, minCreditScore: g.minCreditScore, minBusinessVintageMonths: g.minVintageMonths, minAmount: g.minAmount, maxAmount: g.maxAmount, minRate: g.minRate, maxRate: g.maxRate, minTenureMonths: g.minTenureMonths, maxTenureMonths: g.maxTenureMonths, ltv: g.ltv, minAge: g.minAge, maxAge: g.maxAge, who: g.who, documents: g.documents, conditions: [g.minTurnover ? `Minimum turnover ₹${g.minTurnover.toLocaleString("en-IN")}` : null, g.notes, conditionsText(g.conditions ?? {})].filter(Boolean).join("; ").slice(0, 500) || null, fee: g.processingFee }])[0] ?? null
    : null;

/**
 * One policy per loan type: several schemes on one flyer (a lender's "Quasi", "Property Power" and "Micro LAP") widen the
 * ranges, and each scheme's own figures are kept in the notes so nothing the flyer said is lost.
 */
/** A scheme that carries nothing to record: just a name. Adding it would only make an empty policy. */
export const hasTerms = (o: OfferTerms) =>
  [o.minAmount, o.maxAmount, o.minRate, o.maxRate, o.minTenureMonths, o.maxTenureMonths, o.minCreditScore].some((n) => n !== null) ||
  Boolean(o.processingFee || o.loginFee || o.ltv || o.charges || o.turnaround || o.notes || o.rateType) ||
  o.employmentTypes.length > 0 || Boolean(o.applicantTerms?.length) || Object.keys(o.keyFields ?? {}).length > 0 || Boolean(o.propertyTypes?.length) || o.documents.length > 0 || o.cities.length > 0 || o.gstRequired !== null || o.allIndia !== null ||
  [o.minAge, o.maxAge, o.minTurnover, o.minVintageMonths, o.foirPct].some((n) => n !== null) || Boolean(o.who) || Boolean(o.tables?.length) || Object.keys(o.conditions ?? {}).length > 0;

/** A reading stored before a field existed has no value for it: that is "not stated", not a missing value. */
/** The flyer's own wording ("Industrial Property - Purchase & Mortgage", "Commercial and Residential NA Plots") brought to the names the lender match uses. Kinds with no such name (nursing homes, bars) stay in the notes. */
export function propertyCategories(items: string[]): string[] {
  const out = new Set<string>();
  for (const t of items) {
    const x = t.toLowerCase();
    if (/residential|flat|house|apartment/.test(x) && !/plot|land/.test(x)) out.add("Residential");
    if (/commercial|office|shop|retail/.test(x) && !/plot|land/.test(x)) out.add("Commercial");
    if (/industrial|factory|warehouse/.test(x)) out.add("Industrial");
    if (/plot|\bland\b|\bna\b/.test(x)) out.add("Plot / land");
  }
  return [...out];
}

const NOT_STATED: Partial<OfferTerms> = {
  scheme: null, productSlug: null, minAmount: null, maxAmount: null, minRate: null, maxRate: null, minTenureMonths: null, maxTenureMonths: null,
  rateType: null, processingFee: null, loginFee: null, employmentTypes: [], gstRequired: null, minCreditScore: null, allIndia: null, cities: [], ltv: null,
  documents: [], charges: null, turnaround: null, notes: null, minAge: null, maxAge: null, minTurnover: null, minVintageMonths: null,
  foirPct: null, who: null, conditions: {},
};
const complete = (o: OfferTerms): OfferTerms => ({ ...(NOT_STATED as OfferTerms), ...o });

/**
 * A flyer for one version of a product speaks for that version only. Nothing that would narrow who qualifies (FOIR, credit
 * score, smallest loan, tenure, age, turnover, vintage, applicant type, GST, conditions) is said of the whole loan type,
 * which other versions share. The version's programs hold those figures.
 */
const ofVersion = (p: PolicyDraft): PolicyDraft => ({
  ...p, versioned: true, minAmount: null, minTenureMonths: null, maxTenureMonths: null, minCreditScore: null, foirPct: null, minAge: null, maxAge: null,
  minAnnualTurnover: null, minBusinessVintageMonths: null, employmentTypes: [], applicantTerms: [], gstRequired: false, conditions: {},
});

export function mergeOffers(offers: OfferTerms[]): { policies: PolicyDraft[]; skipped: number; empty: number } {
  const bySlug = new Map<string, OfferTerms[]>();
  let skipped = 0;
  let empty = 0;
  for (const o of offers.map(complete)) {
    if (!o.productSlug) { skipped += 1; continue; }
    if (!hasTerms(o)) { empty += 1; continue; }
    bySlug.set(o.productSlug, [...(bySlug.get(o.productSlug) ?? []), o]);
  }
  const policies = [...bySlug.entries()].map(([productSlug, group]): PolicyDraft => {
    const schemes = group.map((g) => g.scheme).filter((s): s is string => Boolean(s));
    const notes = group
      .map((g) => {
        const bits = [
          g.scheme && group.length > 1 ? g.scheme : null,
          g.minAmount !== null || g.maxAmount !== null ? `amount ₹${(g.minAmount ?? g.maxAmount)?.toLocaleString("en-IN")}${g.maxAmount !== null && g.maxAmount !== g.minAmount ? ` to ₹${g.maxAmount.toLocaleString("en-IN")}` : ""}` : null,
          g.minRate !== null ? `rate ${g.minRate}${g.maxRate !== null && g.maxRate !== g.minRate ? `% to ${g.maxRate}` : ""}%` : null,
          g.ltv ? `LTV ${g.ltv}` : null,
          g.turnaround ? `turnaround ${g.turnaround}` : null,
          g.charges ? `charges: ${g.charges}` : null,
          g.documents.length ? `documents: ${g.documents.join(", ")}` : null,
          g.notes,
        ].filter(Boolean);
        return bits.join("; ");
      })
      .filter(Boolean)
      .join(" | ")
      .slice(0, 4000);
    // Several schemes can disagree (one says "1 crore", another "up to 60 lakh"): a minimum above the maximum is dropped.
    const amountLowStated = group.reduce<number | null>((a, g) => lo(a, g.minAmount), null);
    // A requirement is stated for the loan type only when EVERY scheme states it. If one scheme says nothing, its requirement is
    // unknown, so a figure from the others would wrongly speak for it. Each scheme's own figure stays in its program entry.
    const stated = (pick: (g: OfferTerms) => number | null) => group.every((g) => pick(g) !== null);
    const whenAllState = <T extends number | null>(value: T, pick: (g: OfferTerms) => number | null): T | null => (stated(pick) ? value : null);
    // A scheme that says "from 10 Cr" or "5 Cr and above" has no upper limit. Another scheme's cap ("up to 5 Cr") must not
    // become the ceiling for the whole loan type, so the ceiling is left unrecorded; each program keeps its own figures.
    // (Only when the schemes agree: a minimum above another scheme's maximum is a contradiction, handled just below.)
    const cap = group.reduce<number | null>((a, g) => hi(a, g.maxAmount), null);
    const openEnded = group.some((g) => g.minAmount !== null && g.maxAmount === null);
    const contradiction = amountLowStated !== null && cap !== null && amountLowStated > cap;
    const amountLow = contradiction ? null : whenAllState(amountLowStated, (g) => g.minAmount);
    const amountHigh = openEnded && !contradiction ? null : cap;
    return {
      productSlug,
      minAmount: amountLow !== null && amountHigh !== null && amountLow > amountHigh ? null : amountLow,
      maxAmount: amountHigh,
      minRate: group.reduce<number | null>((a, g) => lo(a, g.minRate), null),
      maxRate: group.reduce<number | null>((a, g) => hi(a, g.maxRate), null),
      // One program's tenure, FOIR or credit score is never said of the whole loan type.
      minTenureMonths: whenAllState(group.reduce<number | null>((a, g) => lo(a, g.minTenureMonths), null), (g) => g.minTenureMonths),
      maxTenureMonths: whenAllState(group.reduce<number | null>((a, g) => hi(a, g.maxTenureMonths), null), (g) => g.maxTenureMonths),
      rateType: group.every((g) => g.rateType === group[0]!.rateType) ? group[0]!.rateType : null,
      processingFee: [...new Set(group.map((g) => g.processingFee).filter(Boolean))].join("; ").slice(0, 200) || null,
      loginFee: [...new Set(group.map((g) => g.loginFee).filter(Boolean))].join("; ").slice(0, 200) || null,
      specialScheme: schemes.length ? [...new Set(schemes)].join(", ").slice(0, 200) : null,
      employmentTypes: [...new Set(group.flatMap((g) => g.employmentTypes))],
      // Needed only when every scheme on the flyer says so; a flyer that says "no GST needed" never sets it.
      gstRequired: group.every((g) => g.gstRequired === true),
      minCreditScore: whenAllState(group.reduce<number | null>((a, g) => lo(a, g.minCreditScore), null), (g) => g.minCreditScore),
      allIndia: group.some((g) => g.allIndia === true),
      cities: [...new Set(group.flatMap((g) => g.cities))].slice(0, 40),
      propertyTypes: [...new Set(group.flatMap((g) => g.propertyTypes ?? []))],
      applicantTerms: cleanApplicantTerms(group.flatMap(applicantRows)),
      keyFields: combineKeyFields(group.map((g) => g.keyFields ?? {})),
      notes: notes || null,
      schemes: group.length,
      minAge: whenAllState(group.reduce<number | null>((a, g) => lo(a, g.minAge), null), (g) => g.minAge),
      maxAge: whenAllState(group.reduce<number | null>((a, g) => hi(a, g.maxAge), null), (g) => g.maxAge),
      minAnnualTurnover: whenAllState(group.reduce<number | null>((a, g) => lo(a, g.minTurnover), null), (g) => g.minTurnover),
      minBusinessVintageMonths: whenAllState(group.reduce<number | null>((a, g) => lo(a, g.minVintageMonths), null), (g) => g.minVintageMonths),
      foirPct: group.every((g) => g.foirPct === group[0]!.foirPct) ? group[0]!.foirPct : null,
      programs: group.length >= 2 || group.some((g) => g.productLine || g.mergeInto || g.tables?.length) ? cleanPrograms(group.map(programOf).filter((p): p is Program => p !== null)) : [],
      // Only what every scheme says, the same way, is said of the loan type; each scheme's own rules are kept in its program entry.
      conditions: commonConditions(group.map((g) => g.conditions ?? {})),
    };
  });
  return { policies: policies.map((p) => (bySlug.get(p.productSlug)!.some((g) => g.productLine || g.mergeInto) ? ofVersion(p) : p)), skipped, empty };
}

/** What a policy already holds, in the shapes this file works with. */
export type ExistingPolicy = {
  applicantTerms?: ApplicantTerm[];
  keyFields?: KeyValues;
  minAmount: number | null;
  maxAmount: number | null;
  minRate: number | null;
  maxRate: number | null;
  minTenureMonths: number | null;
  maxTenureMonths: number | null;
  rateType: string | null;
  processingFee: string | null;
  loginFee?: string | null;
  specialScheme: string | null;
  employmentTypes: string[];
  cities: string[];
  propertyTypes?: string[];
  gstRequired: boolean;
  allIndia: boolean;
  minCreditScore: number | null;
  notes: string | null;
  minAge: number | null;
  maxAgeAtMaturity: number | null;
  minAnnualTurnover: number | null;
  minBusinessVintageMonths: number | null;
  hasFoir: boolean;
  programs: Program[];
  conditions: Conditions;
};

const rupees = (n: number) => "₹" + n.toLocaleString("en-IN");
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const union = (a: string[], b: string[]) => {
  const out = [...a];
  for (const x of b) if (!out.some((y) => same(x, y))) out.push(x);
  return out;
};
const splitList = (s: string | null) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * How a newly read flyer adds to a policy that already exists. Nothing is replaced and nothing is duplicated: a range only
 * widens, a list only gains the entries it lacked, a blank is filled, and a note already recorded is not written twice.
 * `changes` says in plain words what is new, and is empty when the flyer told us nothing we did not already hold.
 */
export function mergeIntoPolicy(existing: ExistingPolicy, draft: PolicyDraft, today: string, replace: ReadonlySet<string> = new Set()): { fields: Record<string, unknown>; changes: string[]; conflicts: Conflict[] } {
  const fields: Record<string, unknown> = {};
  const changes: string[] = [];
  const range = (label: string, loKey: "minAmount" | "minRate" | "minTenureMonths", hiKey: "maxAmount" | "maxRate" | "maxTenureMonths", show: (n: number) => string) => {
    const lowAfter = lo(existing[loKey], draft[loKey]);
    const highAfter = hi(existing[hiKey], draft[hiKey]);
    if (lowAfter !== existing[loKey] || highAfter !== existing[hiKey]) {
      if (lowAfter !== null) fields[loKey] = lowAfter;
      if (highAfter !== null) fields[hiKey] = highAfter;
      const a = lowAfter !== null ? show(lowAfter) : null;
      const b = highAfter !== null ? show(highAfter) : null;
      changes.push(`${label} now ${a && b && a !== b ? `${a} to ${b}` : (a ?? b)}`);
    }
  };
  range("amount", "minAmount", "maxAmount", rupees);
  range("rate", "minRate", "maxRate", (n) => `${n}%`);
  range("tenure", "minTenureMonths", "maxTenureMonths", (n) => `${n} months`);

  if (draft.minCreditScore !== null && (existing.minCreditScore === null || draft.minCreditScore < existing.minCreditScore)) {
    fields.minCreditScore = draft.minCreditScore;
    changes.push(`minimum credit score ${draft.minCreditScore}`);
  }
  if (!existing.rateType && draft.rateType) {
    fields.rateType = draft.rateType;
    changes.push(`rate type ${draft.rateType.toLowerCase()}`);
  }
  if (draft.processingFee && (!existing.processingFee || (!squash(existing.processingFee).includes(squash(draft.processingFee)) && existing.processingFee.length + draft.processingFee.length + 2 <= 200))) {
    fields.processingFee = existing.processingFee ? `${existing.processingFee}; ${draft.processingFee}` : draft.processingFee;
    changes.push(`processing fee: ${draft.processingFee}`);
  }
  if (draft.loginFee && !existing.loginFee) {
    fields.loginFee = draft.loginFee;
    changes.push(`login fee: ${draft.loginFee}`);
  }
  const schemes = union(splitList(existing.specialScheme), splitList(draft.specialScheme));
  if (schemes.length > splitList(existing.specialScheme).length && schemes.join(", ").length <= 200) {
    fields.specialScheme = schemes.join(", ");
    changes.push(`schemes: ${schemes.slice(splitList(existing.specialScheme).length).join(", ")}`);
  }
  const props = union(existing.propertyTypes ?? [], draft.propertyTypes ?? []);
  if (props.length > (existing.propertyTypes ?? []).length) {
    fields.acceptedPropertyTypes = props;
    changes.push(`property types added: ${props.slice((existing.propertyTypes ?? []).length).join(", ")}`);
  }
  for (const key of ["employmentTypes", "cities"] as const) {
    const merged = union(existing[key], draft[key]);
    if (merged.length > existing[key].length) {
      fields[key] = merged;
      changes.push(`${key === "cities" ? "cities" : "who can apply"} added: ${merged.slice(existing[key].length).join(", ")}`);
    }
  }
  // A lender that asks for GST on one scheme but not on another does not need it on the product as a whole.
  if (existing.gstRequired && !draft.gstRequired && !draft.versioned) {
    fields.gstRequired = false;
    changes.push("GST no longer required");
  }
  if (!existing.allIndia && draft.allIndia) {
    fields.allIndia = true;
    changes.push("available all India");
  }
  // Ages, turnover and vintage only widen; a rule is never made stricter by a new flyer.
  const widen = (label: string, key: "minAge" | "maxAgeAtMaturity" | "minAnnualTurnover" | "minBusinessVintageMonths", incoming: number | null, pick: (a: number | null, b: number | null) => number | null, show: (n: number) => string) => {
    const after = pick(existing[key], incoming);
    if (after !== null && after !== existing[key]) { fields[key] = after; changes.push(`${label} ${show(after)}`); }
  };
  widen("minimum age", "minAge", draft.minAge, lo, (n) => `${n}`);
  widen("maximum age at maturity", "maxAgeAtMaturity", draft.maxAge, hi, (n) => `${n}`);
  widen("minimum annual turnover", "minAnnualTurnover", draft.minAnnualTurnover, lo, rupees);
  widen("minimum business vintage", "minBusinessVintageMonths", draft.minBusinessVintageMonths, lo, (n) => `${n} months`);
  if (!existing.hasFoir && draft.foirPct !== null) {
    fields.foirBands = [{ upTo: null, value: draft.foirPct }];
    changes.push(`FOIR up to ${draft.foirPct}%`);
  }
  const progs = mergePrograms(existing.programs, draft.programs, replace);
  if (progs.added.length || progs.filled.length || progs.updated.length) {
    fields.programs = progs.programs;
    if (progs.added.length) changes.push(`programs added: ${progs.added.join(", ")}`);
    if (progs.filled.length) changes.push(`programs completed: ${progs.filled.join(", ")}`);
    if (progs.updated.length) changes.push(`programs updated from the flyer: ${progs.updated.join(", ")}`);
  }
  const applicants = mergeApplicantTerms(existing.applicantTerms ?? [], draft.applicantTerms ?? []);
  if (applicants.added.length) {
    fields.applicantTerms = applicants.rows;
    changes.push(`FOIR and rate added for: ${applicants.added.join(", ")}`);
  }
  const keys = mergeKeyFields(existing.keyFields ?? {}, draft.keyFields ?? {});
  if (keys.added.length) {
    fields.keyFields = keys.values;
    changes.push(`policy fields added: ${keys.added.join(", ")}`);
  }
  const conds = mergeConditions(existing.conditions, draft.conditions);
  if (conds.filled.length) {
    fields.conditions = conds.conditions;
    changes.push(`conditions added: ${conds.filled.join(", ")}`);
  }
  if (draft.notes && !squash(existing.notes ?? "").includes(squash(draft.notes))) {
    const next = [existing.notes, `From flyer ${today}: ${draft.notes}`].filter(Boolean).join("\n");
    if (next.length <= MAX_NOTES) {
      fields.notes = next;
      changes.push("new notes from the flyer (schemes, charges, documents)");
    } else {
      // Never dropped silently: the person is told, and the flyer stays with the reading.
      changes.push("NOT ADDED: this flyer's notes, because the policy's notes are full. Shorten them and add the new terms by hand");
    }
  }
  return { fields, changes, conflicts: progs.conflicts };
}

/**
 * Lenders that may be the same company under another spelling ("Chola" and "Cholamandalam", "SBI" and "SBI Home Loans"):
 * shown to a person before a new lender is made, never merged by itself.
 */
export function similarLenders<T extends { id: string; name: string; shortName?: string | null }>(name: string | null, lenders: T[]): T[] {
  const target = words(name ?? "").filter((w) => !GENERIC.has(w));
  if (!target.length) return [];
  const a = compact(target);
  return lenders.filter((l) => [l.name, l.shortName ?? ""].some((n) => {
    const other = words(n).filter((w) => !GENERIC.has(w));
    if (!other.length) return false;
    const b = compact(other);
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    return a === b || (short.length >= 5 && long.startsWith(short)) || (other[0] === target[0] && target[0]!.length >= 3 && (other.length === 1 || target.length === 1));
  })).slice(0, 5);
}

/** Fills only the blanks of a contact already on file; says what it filled. */
export function fillContact(
  have: { name: string | null; designation: string | null; phone: string | null; altPhone?: string | null; email: string | null; segments: string[] },
  incoming: OfferContact,
  segments: string[],
): { data: Record<string, unknown>; filled: string[] } {
  const data: Record<string, unknown> = {};
  const filled: string[] = [];
  const placeholder = !have.name || /^contact from flyer$/i.test(have.name);
  if (incoming.name && placeholder) { data.name = incoming.name; filled.push("name"); }
  if (incoming.designation && !have.designation) { data.designation = incoming.designation; filled.push("designation"); }
  if (incoming.phone && !have.phone) { data.phone = incoming.phone; filled.push("phone"); }
  if (incoming.altPhone && !have.altPhone && incoming.altPhone !== have.phone) { data.altPhone = incoming.altPhone; filled.push("second number"); }
  if (incoming.email && !have.email) { data.email = incoming.email; filled.push("email"); }
  const merged = union(have.segments, segments);
  if (merged.length > have.segments.length) { data.segments = merged; filled.push("loan types"); }
  return { data, filled };
}

/** The same thing put in twice, however it is spaced or capitalised, gives the same fingerprint. */
export const normalizedForHash = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
