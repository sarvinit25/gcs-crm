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

