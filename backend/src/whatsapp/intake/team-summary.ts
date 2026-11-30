// The one-glance summary of a WhatsApp enquiry for the team: what the customer said, and what to confirm on the call.
// Pure, built from the saved answers each time the lead is opened, so it can never fall behind them.
import { answersByKey, loanFor, parseMoney, reviewReasons, rupees } from "./intake.engine";

export type TeamSummary = { rows: [string, string][]; confirm: string[] };

type Lead = { amount: unknown; city: string | null; loanSlug: string | null; loanName: string | null; answers: { key: string; label: string; value: string }[] };

const UNKNOWN = /^(not (sure|given)|don'?t know|prefer not)/i;

export function teamSummary(lead: Lead): TeamSummary | null {
  const a = answersByKey(lead.loanSlug, lead.answers);
  if (!lead.loanSlug || !loanFor(lead.loanSlug) || !Object.keys(a).length) return null;
  const row = (label: string) => lead.answers.find((r) => r.label === label)?.value ?? "";
  const said = (...keys: string[]) => keys.map((k) => (a[k] ?? "").trim()).find((v) => v && !UNKNOWN.test(v)) ?? "";
  const rows: [string, string][] = [];
  const add = (label: string, value: string | null | undefined) => {
    if (value) rows.push([label, value]);
  };

  const amount = Number(lead.amount ?? 0);
  const range = row("Loan amount asked (range chosen)");
  add("Loan", lead.loanName);
  // a middle figure stands in for a tapped range, so the range itself is shown unless an exact figure came later
  add("Amount asked", range && !row("Loan amount given exactly") && [500000, 750000, 1750000, 3750000, 7500000, 30000000, 70000000].includes(amount) ? `${range} (range chosen)` : amount ? rupees(amount) : range);
  add("Purpose", said("purpose", "odPurpose", "homeLoanType"));
  add("Purchase", said("purchaseType"));
  add("Present lender", said("bank"));
  add("Property", said("propertyKind", "propertyType"));
  add("Property value", said("propertyValue", "agreementValue"));
  add("Property location", said("propertyArea"));
  add("City", lead.city ?? said("location"));
  add("Ownership", said("ownership", "chatOwner", "ownershipStatus"));
  add("Loan on the property", said("existingMortgage", "chatLoanOnIt"));
  add("Title documents", said("titleClear"));
  add("Applicant", [row("You are"), said("applicantCategory", "applicantType")].filter(Boolean).filter((v, i, all) => all.indexOf(v) === i).join(", "));
  add("Company", said("employerName"));
  add("Business", [said("businessType", "practiceName", "nature"), said("yearsInBusiness", "practiceYears", "vintage") && `running ${said("yearsInBusiness", "practiceYears", "vintage")}`].filter(Boolean).join(", "));
  add("Take-home salary (a month)", said("netSalary"));
  add("Other income such as rent (a month)", said("otherIncome", "rentalMonthly"));
  add("Profit or income as per ITR (a year)", said("annualProfit"));
  add("Turnover (a year)", said("annualTurnover"));
  add("GST", said("gstRegistered"));
  add("ITR filed", said("itrYears"));
  add("Co-applicant", [said("coApplicant") === "No" ? "None" : said("coApplicantRelation"), said("coApplicantWork")].filter(Boolean).join(", "));
  add("Co-applicant income (a month)", said("coApplicantIncome"));
  add("Co-applicant EMI (a month)", said("coApplicantEmi"));
  const noLoans = said("hasLoans") === "No";
  add("Applicant's EMIs (a month)", noLoans ? "No running loans" : said("existingEmi"));
  const own = parseMoney(a["existingEmi"] ?? "");
  const co = parseMoney(a["coApplicantEmi"] ?? "");
  if (own !== null && co !== null) add("Total disclosed EMI (a month)", rupees(own + co));
  add("CIBIL", said("cibilKnown"));
  add("Credit concern", [said("creditConcern", "latePayments"), said("creditConcernNote")].filter(Boolean).join(": "));
  add("Applied elsewhere", said("appliedElsewhere") === "No" ? "No" : [said("appliedBank"), said("appliedStatus")].filter(Boolean).join(", "));
  add("Reason given", said("appliedRemarks"));
  add("Needed", said("timeline"));
  add("Call at", said("callTime"));

  const confirm = [...reviewReasons(lead.loanSlug, a)];
  const clash = row("To confirm on the call");
  if (clash) confirm.push(...clash.split("; "));
  if (said("annualProfit")) confirm.push("Whether the yearly income is the ITR figure or the professional or business net profit");
  if (said("propertyValue", "agreementValue", "propertyKind")) confirm.push("Property ownership and title documents");
  if (said("hasLoans") === "Yes") confirm.push("All running loans and card dues, one by one");
  if (/range|about/i.test(a["existingEmi"] ?? "")) confirm.push("The exact total EMI (only a range was chosen)");
  if (/declin|reject/i.test(said("appliedStatus"))) confirm.push("Why the other lender declined, before choosing a lender");
  const missing = lead.answers.filter((r) => UNKNOWN.test(r.value)).map((r) => r.label);
  if (missing.length) confirm.push(`Not given on WhatsApp: ${missing.join("; ")}`);
  return { rows, confirm: [...new Set(confirm)] };
}
