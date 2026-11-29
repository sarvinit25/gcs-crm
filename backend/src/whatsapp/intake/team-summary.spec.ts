import { answerKey, loanFor, nextQuestions, type Answers } from "./intake.engine";
import { teamSummary } from "./team-summary";
import { optionsFor, parseTap } from "./intake.options";

const rowsFor = (slug: string, answers: Record<string, string>) =>
  Object.entries(answers).map(([k, value]) => {
    const label = loanFor(slug)!.fields.find((f) => f.key === k)!.label;
    return { key: answerKey(label), label, value };
  });

describe("the team's summary of an enquiry", () => {
  const slug = "loan-against-property";
  const summary = teamSummary({
    amount: 8_600_000, city: "Mumbai", loanSlug: slug, loanName: "Loan Against Property",
    answers: rowsFor(slug, { hasLoans: "Yes", existingEmi: "20000", coApplicant: "Yes", coApplicantRelation: "Parent", coApplicantIncome: "90000", coApplicantEmi: "30000", appliedElsewhere: "Yes", appliedBank: "IDFC", appliedStatus: loanFor(slug)!.fields.find((f) => f.key === "appliedStatus")!.options!.find((o) => /declin|reject/i.test(o))!, propertyValue: "17000000", netSalary: "Not sure (the expert will confirm)" }),
  })!;
  const row = (label: string) => summary.rows.find((r) => r[0] === label)?.[1];
  it("says whether money figures are monthly, and adds the EMIs", () => {
    expect(row("Amount asked")).toContain("86");
    expect(row("Co-applicant income (a month)")).toBe("90000");
    expect(row("Total disclosed EMI (a month)")).toContain("50,000");
  });
  it("lists what to confirm on the call", () => {
    expect(summary.confirm).toEqual(expect.arrayContaining(["Property ownership and title documents", "Why the other lender declined, before choosing a lender"]));
    expect(summary.confirm.join()).toContain("Not given on WhatsApp");
  });
  it("is empty for a lead with nothing answered", () => {
    expect(teamSummary({ amount: 0, city: null, loanSlug: null, loanName: null, answers: [] })).toBeNull();
  });
});

describe("the shorter question list", () => {
  const keys = (slug: string, answers: Answers) => nextQuestions(slug, answers, 300, true).fields.map((f) => f.key);
  it("does not take a ready-to-move home for a transfer of a loan", () => {
    expect(keys("home-loan", { purpose: "Ready-to-move flat or house", hasLoans: "Yes" })).not.toContain("loan1Bank");
    expect(keys("home-loan", { homeLoanType: "Home Loan Balance Transfer", hasLoans: "Yes" })).toContain("loan1Bank");
  });
  it("asks about credit once, and still asks about other income such as rent", () => {
    const k = keys("loan-against-property", { hasLoans: "Yes", applicantCategory: "Salaried", existingMortgage: "Yes" });
    expect(k).toContain("creditConcern");
    expect(k).not.toEqual(expect.arrayContaining(["latePayments"]));
    expect(k).toContain("otherIncome");
    expect(k).not.toContain("mortgageOutstanding");
  });
  it("keeps turnover for a business loan, and trims the drop-line overdraft", () => {
    expect(keys("business-loan", {})).toContain("annualTurnover");
    expect(keys("dlod", { hasLoans: "Yes" })).not.toContain("loan1Bank");
  });
  it("offers EMI ranges with an exact figure", () => {
    const o = optionsFor("existingEmi", { kind: "amount" })!;
    expect(o.choices.length).toBeLessThanOrEqual(10);
    expect(o.choices.every((c) => c.english.length <= 24)).toBe(true);
    expect(parseTap(o.choices[1]!.id)).toMatchObject({ kind: "emi", label: expect.stringContaining("10,000") });
    expect(parseTap("emi|type")).toEqual({ kind: "emi-type" });
  });
});
