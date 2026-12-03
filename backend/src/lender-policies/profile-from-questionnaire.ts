// What staff fill in on the lead page's customer questionnaire (the 13-segment call form) becomes the lender-match profile.
// The questionnaire is the most recent thing a person asked the customer, so what it states wins over older chat answers.
// Only what is clearly stated is used; a band is never turned into a precise figure.

import { sanitiseQuestionnaire } from "../leads/questionnaire-data";
import type { Profile } from "./policy-matcher";

const money = (s: string | undefined): number | undefined => {
  const n = Number(String(s ?? "").replace(/[,₹\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
const sum = (rows: Record<string, string>[], col: string) => rows.reduce((a, r) => a + (money(r[col]) ?? 0), 0) || undefined;

/** Whole months from a "2015-06" month to today. */
function monthsSince(ym: string | undefined, today: Date): number | undefined {
  const m = /^(\d{4})-(\d{2})$/.exec(ym ?? "");
  if (!m) return undefined;
  const months = (today.getUTCFullYear() - Number(m[1])) * 12 + (today.getUTCMonth() + 1 - Number(m[2]));
  return months > 0 ? months : undefined;
}

export function fillProfileFromQuestionnaire(profile: Profile, raw: unknown, today: Date = new Date()): Profile {
  const { v, tables } = sanitiseQuestionnaire(raw);
  const out: Profile = { ...profile };
  const set = <K extends keyof Profile>(key: K, value: Profile[K] | undefined) => {
    if (value !== undefined) out[key] = value;
  };
  const text = (no: string) => (v[no] ?? "").replace(/ \(.*\)$/, "").trim();

  const who = text("1.5");
  if (who === "Salaried") set("employmentType", "SALARIED");
  else if (["Proprietor", "Partner", "Director", "Professional"].includes(who)) set("employmentType", "SELF_EMPLOYED");

  const age = money(v["1.6"]);
  if (age && age >= 18 && age <= 90) set("age", age);
  set("amount", money(v["2.2"]));
  const tenure = Number(String(v["2.6"] ?? "").replace(/[^\d.]/g, ""));
  if (Number.isFinite(tenure) && tenure > 0) set("tenureMonths", Math.round(tenure * 12));

  const kind = text("3A.1") || text("3B.4") || text("3C.1");
  const type = /^(residential|flat|house)/i.test(kind) ? "Residential" : /^(commercial|office|shop)/i.test(kind) ? "Commercial" : /^industrial/i.test(kind) ? "Industrial" : /^na land|^plot|land/i.test(kind) ? "Plot / land" : undefined;
  set("propertyType", type);
  set("propertyValue", money(v["3A.11"]) ?? money(v["3C.6"]));
  set("agreementValue", money(v["3A.10"]) ?? money(v["3B.14"]));

  set("monthlyIncome", money(v["4A.6"]));
  set("constitution", text("4B.2") || text("4A.2") || undefined);
  set("businessVintageMonths", monthsSince(v["4B.9"], today));
  if (/^(trader|wholesaler|distributor|retailer)/i.test(text("4B.3"))) set("industry", "Trading");
  else if (/^manufacturer/i.test(text("4B.3"))) set("industry", "Manufacturing");
  else if (/^(service provider|contractor)/i.test(text("4B.3"))) set("industry", "Service");

  const gst = text("5.1");
  if (gst === "Yes") set("gstRegistered", true);
  else if (gst === "No") set("gstRegistered", false);
  const latest = tables.itr?.rows?.[0];
  set("annualTurnover", money(latest?.to));
  set("annualProfit", money(latest?.np));

  set("rentalIncome", sum(tables.rent?.rows ?? [], "rent"));
  if (text("9.1") === "Yes") set("existingEmi", sum(tables.loans?.rows ?? [], "emi"));
  else if (text("9.1") === "No") set("existingEmi", 0 as number);

  const score = text("10.1");
  if (/^\d{3}$/.test(score) && Number(score) >= 300 && Number(score) <= 900) set("creditScore", Number(score));
  else if (/^750/.test(score)) set("creditScore", 750);
  else if (/^700/.test(score)) set("creditScore", 700);
  else if (/^650/.test(score)) set("creditScore", 650);
  else if (/^below 650/i.test(score)) set("creditScore", 600);
  return out;
}
