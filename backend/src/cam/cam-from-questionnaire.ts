// The lead page's customer questionnaire, laid out as CAM answers so the CAM starts part filled from what was said on the call.
// Like the chat prefill it only states what is clearly given. People's own CAM entries still win (see withPrefill).

import { sanitiseQuestionnaire } from "../leads/questionnaire-data";
import type { CamData } from "./cam-schema";

type Rec = Record<string, unknown>;
const money = (s: string | undefined): number | null => {
  const n = Number(String(s ?? "").replace(/[,₹\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const loanType = (s: string): string | undefined =>
  [[/home/i, "Home loan"], [/property|lap/i, "Loan against property"], [/business/i, "Business loan"], [/personal/i, "Personal loan"], [/car|auto|vehicle/i, "Car loan"], [/education/i, "Education loan"]].find(([rx]) => (rx as RegExp).test(s))?.[1] as string | undefined;

export function prefillFromQuestionnaire(raw: unknown): CamData {
  const { v, tables } = sanitiseQuestionnaire(raw);
  const out: Record<string, Rec> = {};
  const set = (section: string, key: string, value: unknown) => {
    if (value === null || value === undefined || value === "") return;
    (out[section] ??= {})[key] = value;
  };
  const text = (no: string) => (v[no] ?? "").replace(/ \(.*\)$/, "").trim();
  const yn = (no: string) => (text(no) === "Yes" ? "Yes" : text(no) === "No" ? "No" : null);

  set("applicant", "callTime", v["1.7"]);

  // how they earn
  const business = v["4B.1"];
  set("income", "businessName", business);
  set("income", "employer", v["4A.1"] ?? business);
  set("income", "designation", v["4A.3"]);
  set("income", "grossMonthly", money(v["4A.5"]));
  set("income", "netMonthly", money(v["4A.6"]));
  if (text("4A.7")) set("income", "salaryMode", { "Bank Transfer": "Bank transfer", "Part Bank": "Part bank, part cash", "Part Cash": "Part bank, part cash", Cash: "Cash" }[text("4A.7")]);
  set("income", "constitution", text("4B.2") || text("4A.2"));
  set("income", "nature", text("4B.3") === "Professional" ? text("4B.4") || "Professional" : text("4B.3"));
  set("income", "gstRegistered", yn("5.1"));
  set("income", "itrFiled", yn("5.3"));
  const itr = (tables.itr?.rows ?? []).filter((r) => r.to || r.np);
  if (itr.length) {
    set("income", "financials", itr.map((r, i) => ({
      year: r.year || (i === 0 ? "Latest year" : "Previous year"),
      ...(money(r.to) ? { turnover: money(r.to) } : {}), ...(money(r.np) ? { netProfit: money(r.np) } : {}),
      ...(money(r.dep) ? { depreciation: money(r.dep) } : {}), ...(money(r.int) ? { bankInterest: money(r.int) } : {}),
    })));
  }
  const rent = (tables.rent?.rows ?? []).reduce((a, r) => a + (money(r.rent) ?? 0), 0);
  if (rent > 0) set("income", "rentalIncome", rent);

  // loans running now
  if (yn("9.1") === "No") set("obligations", "loans", []);
  const loans = (tables.loans?.rows ?? []).filter((r) => r.bank || r.emi || r.out).map((r) => ({
    lender: r.bank, status: "Live", ...(loanType(r.type ?? "") ? { type: loanType(r.type ?? "") } : {}),
    ...(money(r.init) ? { sanctioned: money(r.init) } : {}), ...(money(r.out) ? { outstanding: money(r.out) } : {}), ...(money(r.emi) ? { emi: money(r.emi) } : {}),
  }));
  if (loans.length) set("obligations", "loans", loans);
  const concern = yn("10.2");
  if (concern) set("obligations", "overdue", concern);
  if (concern === "Yes") set("obligations", "overdueDetails", [text("10.3"), v["10.4"]].filter(Boolean).join(": "));

  // the property
  const kind = text("3A.1") || text("3B.4") || text("3C.1");
  const ptype = [[/^residential|^flat|^house/i, "Residential flat"], [/^commercial|^office|^shop/i, "Commercial shop / office"], [/^industrial/i, "Industrial"], [/^na land|^plot|land/i, "Plot / land"], [/^other/i, "Other"]].find(([rx]) => (rx as RegExp).test(kind))?.[1];
  set("property", "type", ptype);
  const where = v["3A.2"] ?? v["3B.7"] ?? v["3C.2"];
  set("property", "address", where);
  set("property", "marketValue", money(v["3A.11"]) ?? money(v["3C.6"]));
  set("property", "agreementValue", money(v["3A.10"]) ?? money(v["3B.14"]));
  set("property", "ownerName", v["3A.12"] ?? v["3C.7"]);
  if (text("3C.5")) set("property", "usage", { "Self-Occupied": "Self-occupied", Rented: "Rented out", Vacant: "Vacant" }[text("3C.5")]);
  set("property", "existingCharge", yn("3C.8"));

  // what they want, and who applies with them
  set("loanRequest", "amount", money(v["2.2"]));
  set("loanRequest", "purpose", [text("2.3"), v["2.4"]].filter(Boolean).join(": "));
  set("loanRequest", "coApplicant", yn("6.1"));
  // only a co-applicant marked as an earning member adds income; a row with no answer is counted as before
  const co = (tables.co?.rows ?? []).filter((r) => (r.earn ?? "").trim() !== "No").reduce((a, r) => a + (money(r.net) ?? money(r.gross) ?? 0), 0);
  if (co > 0) set("loanRequest", "coApplicantIncome", co);
  const applied = yn("11.1");
  if (applied) set("loanRequest", "previousRejection", applied === "Yes" && /declin/i.test(text("11.3")) ? "Yes" : applied === "Yes" ? null : "No");
  if (applied === "Yes") set("loanRequest", "rejectionDetails", [v["11.2"], text("11.3"), v["11.4"]].filter(Boolean).join(", "));
  return out as CamData;
}
