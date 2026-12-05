// What the policy sheet's fields mean for one customer: the lender's words beside the customer's figure, the loan-to-value
// for this kind and use of property, and which details are worth collecting first.
import type { Band, PolicyRule, Profile } from "./policy-matcher";

export type Fact = { label: string; lender: string; customer: string | null };
export type Needed = { key: string; label: string; lenders: number };

const KINDS: [string, RegExp][] = [
  ["Residential", /residential|\bresi\b|\bsorp\b|\bflat\b/i], ["Commercial", /commercial|\bcomm\b|\bsocp\b/i],
  ["Industrial", /industrial|\bind\b|\bsoip\b/i], ["Plot / land", /\bplots?\b|\bland\b/i],
];
const USES: [string, RegExp][] = [
  ["Self-occupied", /self[- ]?occupied|\bso[rci]p\b|\bself\b/i], ["Rented", /\brent(ed|al)?\b|leased/i], ["Vacant", /\bvacant\b/i],
];

type LtvEntry = { kinds: string[]; uses: string[]; pct: number };

/** Every line of a lender's LTV wording or tables that gives one share for a named kind of property. */
export function ltvEntries(p: Pick<PolicyRule, "programs" | "keyFields">): LtvEntry[] {
  const lines = (p.keyFields?.ltvRule ?? "").split(/;|\|/);
  for (const prog of p.programs ?? []) for (const t of prog.tables ?? []) {
    const col = t.columns.findIndex((c) => /\bltv\b/i.test(c));
    if (col > 0) for (const r of t.rows) lines.push(`${r[0]} ${r[col]}`);
  }
  return lines.flatMap((line) => {
    const pcts = [...line.matchAll(/(\d{2,3}(?:\.\d+)?)\s?%/g)].map((m) => Number(m[1]));
    const kinds = KINDS.filter(([, re]) => re.test(line)).map(([k]) => k);
    // a range or two figures on one line cannot be tied to one case
    if (pcts.length !== 1 || !kinds.length || pcts[0]! > 100) return [];
    return [{ kinds, uses: USES.filter(([, re]) => re.test(line)).map(([k]) => k), pct: pcts[0]! }];
  });
}

/** The share for this customer's property and its use; the lower figure when the lender's lines differ. */
export function usageLtv(p: Pick<PolicyRule, "programs" | "keyFields">, profile: Profile): { pct: number; of: string } | null {
  if (!profile.propertyType || !profile.propertyUsage) return null;
  const hits = ltvEntries(p).filter((e) => e.kinds.includes(profile.propertyType!) && e.uses.includes(profile.propertyUsage!));
  if (!hits.length) return null;
  return { pct: Math.min(...hits.map((e) => e.pct)), of: `${profile.propertyUsage.toLowerCase()} ${profile.propertyType.toLowerCase()} property` };
}

/** The applicant-type rows that speak for this customer. */
export function ownTerms(p: Pick<PolicyRule, "applicantTerms">, profile: Pick<Profile, "employmentType" | "applicantCategory">) {
  const rows = p.applicantTerms ?? [];
  const category = profile.applicantCategory ?? (profile.employmentType === "SALARIED" ? "SALARIED" : undefined);
  if (category === "SALARIED") return rows.filter((r) => r.applicantType === "Salaried");
  if (category) {
    const exact = rows.filter((r) => r.applicantType === category);
    return exact.length ? exact : rows.filter((r) => r.applicantType === "Self-employed");
  }
  return profile.employmentType === "SELF_EMPLOYED" ? rows.filter((r) => r.applicantType !== "Salaried") : [];
}

const rs = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const bands = (b: Band[] | null) => (b?.length ? b.map((x) => `${x.value}%`).join(" / ") : null);
const join = (...v: (string | null | undefined)[]) => v.filter(Boolean).join("; ") || null;

/** What this lender says on each priority field, with what is known about the customer. Only fields the lender states. */
export function factsFor(p: PolicyRule, profile: Profile): Fact[] {
  const k = p.keyFields ?? {};
  const terms = ownTerms(p, profile).map((r) => [r.applicantType, r.foirPct !== null ? `FOIR ${r.foirPct}%` : null, r.minRate !== null ? `rate from ${r.minRate}%` : null].filter(Boolean).join(" ")).join("; ");
  const category = profile.applicantCategory ?? (profile.employmentType === "SALARIED" ? "Salaried" : profile.employmentType === "SELF_EMPLOYED" ? "Self-employed" : null);
  const all: [string, string | null | undefined, string | null | undefined][] = [
    ["Applicant Type", terms || null, category === "SALARIED" ? "Salaried" : category],
    ["Applicant Age", join(p.minAge !== null ? `at least ${p.minAge}` : null, p.maxAgeAtApplication !== null ? `up to ${p.maxAgeAtApplication} at application` : null, p.maxAgeAtMaturity !== null ? `up to ${p.maxAgeAtMaturity} when the loan ends` : null), profile.age !== undefined ? `${profile.age} years` : null],
    ["Program", k.programType, null],
    ["Eligible Monthly Income", join(p.minMonthlyIncome !== null ? `at least ${rs(p.minMonthlyIncome)}` : null, k.eligibleMonthlyIncome), profile.monthlyIncome ? rs(profile.monthlyIncome) : null],
    ["FOIR", join(bands(p.foirBands), k.foirRule), profile.existingEmi !== undefined ? `existing EMIs ${rs(profile.existingEmi)}` : null],
    ["ABB", k.abb, profile.abb ? rs(profile.abb) : null],
    ["ABB Period", k.abbPeriod, null],
    ["Industry", k.industry, profile.industry],
    ["Margin", k.margin, profile.industry],
    ["Property Type", p.acceptedPropertyTypes.join(", ") || null, join(profile.propertyType, profile.propertyUsage)],
    ["Indicative LTV", join(bands(p.ltvBands), k.ltvRule), profile.amount && profile.propertyValue ? `${Math.round((profile.amount / profile.propertyValue) * 100)}% asked` : null],
    ["CIBIL Score", p.minCreditScore !== null ? `at least ${p.minCreditScore}` : null, profile.creditScore ? String(profile.creditScore) : null],
    ["DPD in last 12 months", k.dpd12, profile.dpd12],
    ["RTR MOB (Months)", k.rtrMob, profile.rtrMonths !== undefined ? `${profile.rtrMonths} EMIs paid` : null],
    ["Existing EMI Multiplier", k.emiMultiplier, profile.existingEmi !== undefined ? rs(profile.existingEmi) : null],
  ];
  return all.filter((x): x is [string, string, string | null | undefined] => Boolean(x[1])).map(([label, lender, customer]) => ({ label, lender, customer: customer ?? null }));
}

const ESSENTIAL = ["age", "creditScore", "monthlyIncome"];
const rank = (key: string) => { const i = ESSENTIAL.indexOf(key); return i < 0 ? ESSENTIAL.length : i; };

/** Details not yet known that lenders here have rules on, the most asked first. */
export function neededDetails(policies: PolicyRule[], profile: Profile): Needed[] {
  const has = (v: unknown) => v !== undefined && v !== null && v !== "";
  const wants: [string, string, (p: PolicyRule) => boolean][] = [
    ["amount", "Loan needed", (p) => p.minAmount !== null || p.maxAmount !== null],
    ["employmentType", "Applicant type", (p) => p.employmentTypes.length > 0 || Boolean(p.applicantTerms?.length)],
    ["applicantCategory", "SEP or SENP", (p) => profile.employmentType === "SELF_EMPLOYED" && Boolean(p.applicantTerms?.some((r) => r.applicantType === "SEP" || r.applicantType === "SENP"))],
    ["monthlyIncome", "Monthly income", (p) => p.minMonthlyIncome !== null || Boolean(p.foirBands?.length) || Boolean(p.applicantTerms?.some((r) => r.foirPct !== null))],
    ["existingEmi", "Existing EMIs", (p) => Boolean(p.foirBands?.length) || Boolean(p.applicantTerms?.some((r) => r.foirPct !== null))],
    ["creditScore", "CIBIL score", (p) => p.minCreditScore !== null],
    ["age", "Age", (p) => p.minAge !== null || p.maxAgeAtApplication !== null || p.maxAgeAtMaturity !== null],
    ["city", "City", (p) => !p.allIndia && p.cities.length > 0],
    ["propertyType", "Property type", (p) => p.acceptedPropertyTypes.length > 0 || ltvEntries(p).length > 0],
    ["propertyValue", "Property value", (p) => Boolean(p.ltvBands?.length) || ltvEntries(p).length > 0],
    ["propertyUsage", "Property use (self-occupied, rented or vacant)", (p) => ltvEntries(p).some((e) => e.uses.length > 0)],
    ["businessVintageMonths", "Business vintage", (p) => p.minBusinessVintageMonths !== null],
    ["abb", "Average bank balance (ABB)", (p) => Boolean(p.keyFields?.abb)],
    ["dpd12", "Any DPD in last 12 months", (p) => Boolean(p.keyFields?.dpd12)],
    ["rtrMonths", "EMIs already paid (RTR MOB)", (p) => Boolean(p.keyFields?.rtrMob)],
    ["industry", "Industry", (p) => Boolean(p.keyFields?.margin || p.keyFields?.industry)],
  ];
  return wants
    .filter(([key]) => !has((profile as Record<string, unknown>)[key]))
    .map(([key, label, want]) => ({ key, label, lenders: policies.filter(want).length }))
    // The basics every lender asks are listed first, whether or not this lender's own limit is on file yet.
    .filter((n) => n.lenders > 0 || ESSENTIAL.includes(n.key))
    .sort((a, b) => rank(a.key) - rank(b.key) || b.lenders - a.lenders);
}
