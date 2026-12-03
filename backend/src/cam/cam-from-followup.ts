// What the customer answered on the website's second form, or on the application form's "More details" step, laid out as
// CAM answers. Read by the question's key (not its wording). Only what is clearly given is filled, and anything a person
// already put in the CAM, on the lead or on the questionnaire wins (see withPrefill).

import { answersByKey, parseMoney } from "../whatsapp/intake/intake.engine";
import { INTAKE_GUIDE } from "../whatsapp/intake/intake-guide";
import type { CamData } from "./cam-schema";

type Rec = Record<string, unknown>;
const NOT_GIVEN = /^(not sure|not given|other \(not specified\))/i;

/** A CAM choice from the customer's words, or null when none fits. */
const pick = (value: string | null, table: [RegExp, string][]): string | null => (value ? table.find(([rx]) => rx.test(value))?.[1] ?? null : null);
const yesNo = (v: string | null) => (v && /^yes\b/i.test(v) ? "Yes" : v && /^no\b/i.test(v) ? "No" : null);
/** "Other (a trust)" → "a trust". */
const said = (v: string) => /^Other \((.*)\)$/.exec(v)?.[1] ?? v;

/** "5", "5 years", "18 months", "2 years 6 months", "since 2019" → years. */
export function yearsFrom(v: string | null, now = new Date()): number | null {
  if (!v) return null;
  const since = /^\D*\b((?:19|20)\d\d)\b\D*$/.exec(v);
  if (since) {
    const n = now.getUTCFullYear() - Number(since[1]);
    return n >= 0 && n <= 80 ? n : null;
  }
  const years = /(\d+(?:\.\d+)?)\s*(?:years?|yrs?)\b/i.exec(v)?.[1];
  const months = /(\d+(?:\.\d+)?)\s*(?:months?|mths?)\b/i.exec(v)?.[1];
  const bare = years === undefined && months === undefined ? /^\s*(\d+(?:\.\d+)?)\s*\+?\s*$/.exec(v)?.[1] : undefined;
  if (years === undefined && months === undefined && bare === undefined) return null;
  const n = Math.round((Number(years ?? bare ?? 0) + Number(months ?? 0) / 12) * 10) / 10;
  return n <= 80 ? n : null;
}
const countFrom = (v: string | null) => {
  const m = v ? /^\s*(\d{1,5})\b/.exec(v.replace(/,/g, "")) : null;
  return m ? Number(m[1]) : null;
};

const PROPERTY_TYPE: [RegExp, string][] = [
  [/^flat|^residential/i, "Residential flat"],
  [/^independent|^row house/i, "Independent house / bungalow"],
  [/^commercial|^office|^shop/i, "Commercial shop / office"],
  [/^industrial|^warehouse/i, "Industrial"],
  [/^mixed/i, "Mixed use"],
  [/^plot|^land/i, "Plot / land"],
  [/^other|^mall|^educational|^hotel/i, "Other"],
];
const LOAN_TYPE: [RegExp, string][] = [
  [/^home loan/i, "Home loan"],
  [/^loan against property/i, "Loan against property"],
  [/^business loan/i, "Business loan"],
  [/^personal loan/i, "Personal loan"],
  [/^vehicle|^car/i, "Car loan"],
  [/^overdraft|^credit card|^other/i, "Other"],
];
const WORK: [RegExp, string][] = [[/^salaried/i, "Salaried"], [/^runs a business/i, "Self-employed business"], [/^practises/i, "Self-employed professional"]];
const FIRM: [RegExp, string][] = [
  [/^(sole )?proprietorship/i, "Proprietorship"],
  [/^partnership( firm)?$/i, "Partnership"],
  [/^llp/i, "LLP"],
  [/^private limited/i, "Private Limited"],
  [/^(public )?limited|^huf|^trust|^other/i, "Other"],
];

export function camFromFollowUp(loanSlug: string | null | undefined, rows: { key?: string; value: string }[], now = new Date()): CamData {
  if (!loanSlug || !INTAKE_GUIDE[loanSlug]) return {};
  const answers = answersByKey(loanSlug, rows.flatMap((r) => (r.key ? [{ key: r.key, value: r.value }] : [])));
  if (!Object.keys(answers).length) return {};
  const labels = new Map(INTAKE_GUIDE[loanSlug].fields.map((f) => [f.key, f.label]));
  const get = (...keys: string[]): string | null => {
    for (const k of keys) {
      const v = (answers[k] ?? "").trim();
      if (v && !NOT_GIVEN.test(v)) return v;
    }
    return null;
  };
  /** The answer, only when this loan words the question this way (one key can ask different things on different loans). */
  const when = (key: string, wording: RegExp) => (wording.test(labels.get(key) ?? "") ? get(key) : null);
  const money = (...keys: string[]) => {
    const v = get(...keys);
    const n = v ? parseMoney(v) : null;
    return n && n > 0 ? n : null;
  };

  const out: Record<string, Rec> = {};
  const set = (section: string, key: string, value: unknown) => {
    if (value === null || value === undefined || value === "" || (Array.isArray(value) && !value.length)) return;
    (out[section] ??= {})[key] = value;
  };
  const row = (r: Rec) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null && v !== undefined && v !== ""));

  // ── the person ──
  set("applicant", "maritalStatus", pick(get("maritalStatus"), [[/^single/i, "Single"], [/^married/i, "Married"], [/^divorced/i, "Divorced"], [/^widowed/i, "Widowed"]]));
  set("applicant", "education", pick(get("education"), [[/^below ssc/i, "Below 10th"], [/^ssc|^under-graduate/i, "10th / 12th"], [/^graduate/i, "Graduate"], [/^post-graduate/i, "Post-graduate"], [/^professional/i, "Professional (CA / doctor / engineer etc.)"]]));
  set("applicant", "dependents", countFrom(get("dependants")));
  set("applicant", "residenceType", pick(get("residenceType") ?? when("residence", /^present residence$/i), [[/^self-owned|^in my own/i, "Owned"], [/^owned by family|^with my parents/i, "Parental / family"], [/^rented|^in a rented/i, "Rented"], [/^(in )?company/i, "Company provided"]]));
  set("applicant", "yearsAtResidence", yearsFrom(get("yearsAtResidence"), now));
  set("applicant", "callTime", pick(get("callTime"), [[/^morning/i, "Morning (9 am to 12 noon)"], [/^afternoon/i, "Afternoon (12 noon to 4 pm)"], [/^evening/i, "Evening (4 pm to 8 pm)"], [/^any time/i, "Any time"]]));

  // ── what they want ──
  const chosen = get("purposeBusiness") ?? when("purpose", /^purpose/i);
  const meant = chosen && /^other\b/i.test(chosen) ? get("purposeOther") ?? said(chosen) : chosen;
  const endUse = get("endUse");
  set("loanRequest", "purpose", [meant, endUse && endUse.toLowerCase() !== meant?.toLowerCase() ? endUse : null].filter(Boolean).join(": "));
  set("loanRequest", "tenureYears", yearsFrom(get("tenure"), now));
  set("loanRequest", "timeline", pick(get("timeline"), [[/^immediately|within a week/i, "Within a week"], [/^within a month/i, "Within a month"], [/1 to 3 months/i, "1 to 3 months"], [/exploring|^later/i, "Just exploring"]]));
  const rejected = yesNo(get("pastRejection"));
  set("loanRequest", "previousRejection", rejected);
  if (rejected === "Yes") set("loanRequest", "rejectionDetails", get("pastRejectionNote"));

  // ── who applies with them ──
  const co = yesNo(get("coApplicant"));
  set("loanRequest", "coApplicant", co);
  const people: Rec[] = [];
  if (co !== "No") {
    for (const n of ["", "2", "3"]) {
      const name = get(`coApplicant${n}Name`);
      if (!name) continue;
      const relation = get(`coApplicant${n}Relation`);
      people.push(row({ name, relation: relation ? said(relation) : null, profile: pick(get(`coApplicant${n}Work`), WORK), monthlyIncome: money(`coApplicant${n}Income`), emi: money(`coApplicant${n}Emi`) }));
    }
  }
  set("loanRequest", "coApplicants", people);
  if (people.length) {
    set("loanRequest", "coApplicant", "Yes");
    set("loanRequest", "coApplicantName", people[0]!.name);
    set("loanRequest", "coApplicantRelation", people[0]!.relation);
  } else if (co === "Yes") set("loanRequest", "coApplicantIncome", money("coApplicantIncome", "coIncome"));

  // ── how they earn ──
  const kind = get("applicantType", "applicantCategory");
  const constitution = get("entityType", "constitution");
  const trade = get("businessNature");
  const professional = /professional/i.test(`${trade ?? ""} ${constitution ?? ""}`);
  const profile = !kind ? null : /^salaried/i.test(kind) ? "Salaried" : /^(self-employed|partnership|pvt)/i.test(kind) ? (professional ? "Self-employed professional" : "Self-employed business") : null;
  set("income", "profile", profile);
  const employer = get("employerName");
  if (profile === "Salaried" || !profile) set("income", "employer", employer);
  if (profile !== "Salaried") set("income", "businessName", employer);
  set("income", "employerType", pick(get("employerType"), [[/^government/i, "Government / PSU"], [/^listed/i, "Listed company / MNC"], [/^private limited/i, "Private limited"], [/^small firm/i, "Proprietorship / partnership firm"], [/^other/i, "Other"]]));
  set("income", "designation", get("designation"));
  set("income", "yearsInJob", yearsFrom(get("yearsInJob"), now));
  set("income", "totalExperience", yearsFrom(get("totalExperience"), now));
  set("income", "grossMonthly", money("grossSalary"));
  set("income", "netMonthly", money("netSalary", "nriIncome"));
  set("income", "otherIncome", money("otherIncome"));
  set("income", "salaryMode", pick(get("salaryMode"), [[/^credited/i, "Bank transfer"], [/^partly/i, "Part bank, part cash"], [/^cash/i, "Cash"]]));
  set("income", "constitution", pick(constitution, FIRM));
  set("income", "nature", get("businessType") ?? (trade ? said(trade) : null));
  set("income", "industry", pick(trade ?? when("nature", /industry|business do/i), [[/^manufactur/i, "Manufacturing"], [/trad/i, "Trading"], [/^retail/i, "Retail"], [/^service/i, "Services"], [/construction/i, "Construction / real estate"], [/^professional/i, "Professional practice"], [/^other/i, "Other"]]));
  set("income", "vintageYears", yearsFrom(get("yearsInBusiness", "vintage"), now));
  set("income", "businessAddress", get("officeLocation"));
  set("income", "gstRegistered", yesNo(get("gstRegistered")));
  set("income", "itrFiled", pick(get("itrYears"), [[/^(2 years|3 years)/i, "Yes"], [/^(none|1 year)/i, "No"]]));
  set("income", "employees", countFrom(get("staffCount")));
  set("income", "existingWcLimit", money("presentLimit"));
  set("income", "projectedSales", money("projectedTurnover"));
  const rent = (money("rentalMonthly") ?? 0) + (money("rental2Monthly") ?? 0) + (money("rental3Monthly") ?? 0);
  if (rent > 0) set("income", "rentalIncome", rent);
  const latest = row({ turnover: money("annualTurnover"), netProfit: money("annualProfit"), depreciation: money("depreciation"), interestPaid: money("bankInterest") });
  const before = row({ turnover: money("previousTurnover"), netProfit: money("previousProfit") });
  set("income", "financials", [
    ...(Object.keys(latest).length ? [{ year: "Last financial year", ...latest }] : []),
    ...(Object.keys(before).length ? [{ year: "Year before", ...before }] : []),
  ]);

  // ── banking and credit record ──
  const bank = get("primaryBank") ?? when("bank", /main bank/i);
  set("banking", "mainBank", bank);
  set("loanRequest", "existingBank", bank);
  const cibil = Number(/^\s*(\d{3})\s*$/.exec(get("cibilKnown") ?? "")?.[1]);
  if (cibil >= 300 && cibil <= 900) set("obligations", "cibilScore", cibil);
  const concern = get("creditConcern");
  const note = get("creditConcernNote");
  const late = get("latePayments");
  if (concern && /emi delay|emi bounce|overdue|cheque bounce/i.test(concern)) {
    set("obligations", "overdue", "Yes");
    set("obligations", "overdueDetails", [concern, note].filter(Boolean).join(": "));
  } else if (late) {
    set("obligations", "overdue", yesNo(late));
    if (yesNo(late) === "Yes") set("obligations", "overdueDetails", late);
  } else if (concern && /^nothing that i know of$/i.test(concern)) set("obligations", "overdue", "No");
  if (concern && /settlement|write-off/i.test(concern)) {
    set("obligations", "settled", "Yes");
    set("obligations", "settledDetails", [concern, note].filter(Boolean).join(": "));
  }

  // ── loans running now ──
  const loans: Rec[] = [];
  for (let n = 1; n <= 5; n++) {
    const lender = get(`loan${n}Bank`);
    const emi = money(`loan${n}Emi`);
    const outstanding = money(`loan${n}Outstanding`);
    if (!lender && !emi && !outstanding) continue;
    loans.push(row({ lender, type: pick(get(`loan${n}Type`), LOAN_TYPE), sanctioned: money(`loan${n}Original`), outstanding, emi, status: "Live" }));
  }
  // the loan they want moved is a loan running now that this one will close
  const moving = get("btLender") ?? when("bank", /^present lender/i) ?? when("presentLender", /^present lender$/i);
  if (moving) loans.push(row({ lender: moving, outstanding: money("outstanding", "btOutstanding"), emi: money("emi"), status: "Will be closed from this loan" }));
  set("obligations", "loans", loans);

  // ── the property ──
  const dream = when("purpose", /^type of property$/i);
  set("property", "status", ["loan-against-property", "micro-lap", "dlod"].includes(loanSlug)
    ? "Already owned (for LAP)"
    : pick(dream, [[/^under-construction/i, "Builder (under construction)"], [/^resale/i, "Resale"], [/^plot/i, "Plot purchase"], [/^self-construction/i, "Self-construction"]]));
  const type = pick(get("propertyKind"), PROPERTY_TYPE);
  set("property", "type", type);
  set("property", "usage", pick(get("propertyUse"), [[/^self/i, "Self-occupied"], [/^rented/i, "Rented out"], [/^vacant/i, "Vacant"]]));
  set("property", "monthlyRent", money("monthlyRent"));
  const address = get("propertyArea");
  set("property", "address", address);
  const area = countFrom(get("areaSqft"));
  set("property", "areaSqft", area && area > 0 ? area : null);
  set("property", "agreementValue", money("agreementValue"));
  set("property", "marketValue", money("propertyValue", "lrdPropertyValue"));
  set("property", "ageYears", yearsFrom(get("propertyAge"), now));
  set("property", "builderName", get("builderName"));
  set("property", "ownership", pick(get("ownership"), [[/^my own/i, "Sole"], [/^jointly/i, "Joint with family"], [/^my company/i, "Company / firm"]]));
  set("property", "ownerName", get("presentOwner"));
  const mortgaged = yesNo(get("existingMortgage"));
  set("property", "existingCharge", mortgaged);
  if (mortgaged === "Yes") set("property", "existingChargeAmount", money("mortgageOutstanding"));
  set("property", "titleClear", pick(get("titleClear"), [[/^yes/i, "Yes"], [/^some documents/i, "No"]]));
  if (type && address) set("loanRequest", "security", `${type} at ${address}`);

  // ── the course ──
  if (loanSlug === "education-loan") {
    set("education", "level", pick(get("level"), [[/^undergraduate/i, "Under-graduate"], [/^postgraduate/i, "Post-graduate"], [/^doctorate/i, "Doctorate"], [/^diploma/i, "Diploma / certificate"], [/^other/i, "Other"]]));
    set("education", "course", get("courseName"));
    set("education", "institute", get("institution"));
    set("education", "country", get("country"));
    set("education", "admission", pick(get("admission"), [[/^confirmed/i, "Admission received"], [/^(waiting|applied)/i, "Applied, waiting"], [/^not yet/i, "Not applied yet"]]));
    const length = yearsFrom(get("duration"), now);
    set("education", "durationMonths", length ? Math.round(length * 12) : null);
    // the form asks for the whole cost in one figure; it goes in the first cost box so the total is right
    set("education", "tuition", money("totalCost"));
    set("education", "ownContribution", money("ownFunds"));
    set("education", "scholarship", money("scholarshipAmount"));
    set("education", "lastDegree", get("marks"));
    const security = get("collateral");
    if (security) {
      const offered = !/^(nothing|no)\b/i.test(security);
      set("education", "collateral", offered ? "Yes" : "No");
      if (offered) set("education", "collateralDetails", security.replace(/^yes,\s*/i, ""));
    }
    set("education", "coIncomeSource", get("coWork", "coApplicantWork"));
  }

  return out as CamData;
}
