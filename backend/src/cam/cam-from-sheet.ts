// What the customer, or the team, typed into the boxes of the application form, laid out as CAM answers. Only what is clearly
// given is filled, and only into boxes the CAM still has blank (see camFromApplication).

import { choiceOf } from "../common/other-choice";
import { parseMoney } from "../whatsapp/intake/intake.engine";
import { yearsFrom } from "./cam-from-followup";
import type { CamData } from "./cam-schema";

type Bag = Record<string, unknown>;
const NOT_GIVEN = /^(not (yet )?decided|not sure|not given|n\.?a\.?$|nil$|-+$)/i;

const pick = (value: string | null, table: [RegExp, string][]) => (value ? table.find(([rx]) => rx.test(value))?.[1] ?? null : null);
/** "Other (a houseboat)" → "a houseboat". */
const said = (v: string) => /^Other \((.*)\)$/.exec(v)?.[1] ?? v;

export function camFromSheet(person: unknown, file: unknown, slug?: string | null, now = new Date()): CamData {
  const a = (person ?? {}) as Bag;
  const f = (file ?? {}) as Bag;
  const read = (bag: Bag, key: string): string | null => {
    const v = String(bag[key] ?? "").trim();
    return v && !NOT_GIVEN.test(v) ? v : null;
  };
  const p = (key: string) => read(a, key);
  const q = (key: string) => read(f, key);
  const money = (v: string | null) => {
    const n = v ? parseMoney(v) : null;
    return n && n > 0 ? n : null;
  };
  const count = (v: string | null) => (v && /^\s*\d{1,5}\b/.test(v) ? parseInt(v.replace(/,/g, ""), 10) : null);

  const out: Record<string, Bag> = {};
  const set = (section: string, key: string, value: unknown) => {
    if (value === null || value === undefined || value === "" || (Array.isArray(value) && !value.length)) return;
    (out[section] ??= {})[key] ??= value;
  };

  // ── the person ──
  set("applicant", "gender", pick(p("gender"), [[/^male/i, "Male"], [/^female/i, "Female"], [/^transgender/i, "Other"]]));
  set("applicant", "maritalStatus", pick(p("maritalStatus"), [[/^single/i, "Single"], [/^married/i, "Married"], [/^divorced/i, "Divorced"], [/^widowed/i, "Widowed"]]));
  set("applicant", "education", pick(p("education"), [[/^below ssc/i, "Below 10th"], [/^ssc|^under-graduate/i, "10th / 12th"], [/^graduate/i, "Graduate"], [/^post-graduate/i, "Post-graduate"], [/^professional/i, "Professional (CA / doctor / engineer etc.)"]]));
  set("applicant", "dependents", count(p("dependants")));
  set("applicant", "spouseName", p("spouseName"));
  set("applicant", "residenceType", pick(p("residenceType"), [[/^self-owned/i, "Owned"], [/^owned by family/i, "Parental / family"], [/^rented/i, "Rented"], [/^company/i, "Company provided"]]));
  set("applicant", "yearsAtResidence", yearsFrom(p("yearsAtResidence") ?? p("currentSince"), now));
  set("applicant", "permanentAddress", p("permanentAddress"));

  // ── how they earn ──
  set("income", "employerType", pick(p("occupationType"), [[/public sector|government/i, "Government / PSU"]]));
  set("income", "designation", p("designation"));
  set("income", "totalExperience", yearsFrom(p("totalExperience"), now));
  set("income", "yearsInJob", yearsFrom(p("currentExperience"), now));
  set("income", "nature", p("businessActivity") ?? p("industry") ?? (p("natureOfBusiness") ? said(p("natureOfBusiness")!) : null));
  set("income", "industry", pick(p("natureOfBusiness"), [[/^manufactur/i, "Manufacturing"], [/trader/i, "Trading"], [/^service/i, "Services"], [/^real estate/i, "Construction / real estate"], [/^(agri|other)/i, "Other"]]));
  set("income", "vintageYears", yearsFrom(p("yearsInBusiness"), now));
  set("income", "businessAddress", p("businessAddress"));
  set("income", "employees", count(p("employees")));
  if (p("gstin")) {
    set("income", "gstRegistered", "Yes");
    set("income", "gstin", p("gstin"));
  }
  set("income", "udyam", p("udyam"));
  const turnover = money(p("annualTurnover"));
  const netProfit = money(p("netProfit"));
  if (turnover || netProfit) set("income", "financials", [{ year: "Last financial year", ...(turnover && { turnover }), ...(netProfit && { netProfit }) }]);

  // ── banking and credit record ──
  const bank = p("bank1Name");
  set("banking", "mainBank", bank);
  set("loanRequest", "existingBank", bank);
  set("banking", "accountType", pick(p("bank1Type"), [[/^savings/i, "Savings"], [/^current/i, "Current"], [/^overdraft/i, "Overdraft / cash credit"]]));
  const since = p("bank1Since");
  const year = since && /^(19|20)\d\d$/.test(since) ? Number(since) : since && yearsFrom(since, now) !== null ? now.getUTCFullYear() - Math.round(yearsFrom(since, now)!) : null;
  set("banking", "accountSince", year);
  const second = [p("bank2Name"), p("bank2Type") ? said(p("bank2Type")!) : null].filter(Boolean);
  if (p("bank2Name")) set("banking", "otherAccounts", second.join(", "));
  set("obligations", "overdue", pick(q("missedPayments"), [[/^yes/i, "Yes"], [/^no/i, "No"]]));

  // ── the property ──
  const owned = ["loan-against-property", "micro-lap", "dlod"].includes(slug ?? "");
  const deal = q("transactionType");
  const stage = q("propertyStatus");
  const status =
    owned && (q("propertyAddress") || q("propertyType") || q("marketValue"))
      ? "Already owned (for LAP)"
      : pick(deal, [[/^resale/i, "Resale"], [/^plot/i, "Plot purchase"], [/^self-construction/i, "Self-construction"]]) ??
        pick(stage, [[/^under construction/i, "Builder (under construction)"], [/^resale/i, "Resale"]]) ??
        (/^builder purchase/i.test(deal ?? "") && stage === "Ready" ? "Builder (ready possession)" : null);
  set("property", "status", status);
  const type = q("propertyType");
  set("property", "type", pick(type ? choiceOf(type) : null, [[/^residential/i, "Residential flat"], [/^commercial/i, "Commercial shop / office"], [/^mixed/i, "Mixed use"], [/^industrial/i, "Industrial"], [/^plot/i, "Plot / land"], [/^other/i, "Other"]]));
  set("property", "address", q("propertyAddress"));
  set("property", "city", q("propertyCity"));
  set("property", "usage", pick(q("propertyUse"), [[/^self/i, "Self-occupied"], [/^rented/i, "Rented out"], [/^vacant/i, "Vacant"], [/^under/i, "Under construction"]]));
  set("property", "builderName", q("builderName"));
  set("property", "ownerName", q("propertyOwner"));
  set("property", "ageYears", yearsFrom(q("propertyAge"), now));
  set("property", "areaSqft", count(q("propertyArea") ?? q("carpetArea")));
  set("property", "agreementValue", money(q("agreementValue") ?? q("propertyCost")));
  set("property", "marketValue", money(q("marketValue")));
  set("property", "existingCharge", pick(q("existingCharge"), [[/^no charge/i, "No"], [/^(first|second|pari)/i, "Yes"]]));

  // ── the course ──
  set("education", "studentName", q("studentName"));
  set("education", "level", pick(q("courseLevel"), [[/^undergraduate/i, "Under-graduate"], [/^postgraduate/i, "Post-graduate"], [/^doctorate/i, "Doctorate"], [/^diploma/i, "Diploma / certificate"], [/^other/i, "Other"]]));
  set("education", "course", q("courseName"));
  set("education", "institute", q("institute"));
  set("education", "country", q("studyCountry"));
  set("education", "tuition", money(q("courseCost")));

  return out as CamData;
}
