import { INTAKE_GUIDE } from "./intake-guide";
import { conflicts, isLater, leadFacts, nextQuestions, resolveField, reviewReasons } from "./intake.engine";

const FIVE = ["home-loan", "loan-against-property", "business-loan", "overdraft-limit", "personal-loan"];
const keys = (slug: string, answers: Record<string, string>, firstChat: boolean) => nextQuestions(slug, answers, 300, firstChat).fields.map((f) => f.key);

describe("the first WhatsApp chat asks less on the five most-asked loans", () => {
  it("leaves the per-loan detail for the call-back", () => {
    const withLoans = { hasLoans: "Yes", applicantCategory: "Salaried" };
    const chat = keys("loan-against-property", withLoans, true);
    expect(chat).toContain("existingEmi"); // one total EMI figure is asked
    for (const k of ["loan1Bank", "loan1Roi", "loan1Left", "hasLoan2", "pastRejection", "extraEarner", "hasRentalIncome", "salaryMode"]) expect(chat).not.toContain(k);
    expect(keys("loan-against-property", withLoans, false)).toEqual(expect.arrayContaining(["loan1Bank", "loan1Roi"]));
  });
  it("still asks the essentials", () => {
    const chat = keys("loan-against-property", { applicantCategory: "Salaried", hasLoans: "Yes", appliedElsewhere: "Yes", coApplicant: "Yes", coApplicantWork: "Salaried" }, true);
    for (const k of ["propertyValue", "existingMortgage", "titleClear", "timeline", "netSalary", "otherIncome", "existingEmi", "creditConcern", "cibilKnown", "appliedBank", "appliedStatus", "coApplicantRelation", "coApplicantIncome", "coApplicantEmi", "age", "callTime"]) expect(chat).toContain(k);
  });
  it("keeps the existing loan's details when the loan is a balance transfer or top-up", () => {
    const chat = keys("home-loan", { homeLoanType: "Home Loan Balance Transfer", hasLoans: "Yes" }, true);
    expect(chat).toEqual(expect.arrayContaining(["loan1Bank", "loan1Outstanding", "loan1Roi"]));
    expect(isLater("home-loan", "loan1Bank", { homeLoanType: "Home Loan" })).toBe(true);
  });
  it("trims the other loans only by the shared, clearly repeated questions", () => {
    expect(keys("gold-loan-not-real", {}, true)).toEqual([]);
    for (const slug of Object.keys(INTAKE_GUIDE).filter((s) => !FIVE.includes(s) && s !== "dlod")) {
      const chat = keys(slug, { hasLoans: "Yes", hasRentalIncome: "Yes", pastRejection: "Yes" }, true);
      for (const k of ["loan1Bank", "loan1Roi", "pastRejection", "hasRentalIncome"]) expect(chat).not.toContain(k);
      // loan-specific questions are not touched
      expect(isLater(slug, "tenure", {})).toBe(false);
      expect(isLater(slug, "structure", {})).toBe(false);
    }
  });
  it("does not ask a professional for GST, turnover or bank statements", () => {
    const answers = { applicantCategory: "Self-Employed", itrYears: "3 years or more" };
    expect(keys("loan-against-property", answers, true)).toContain("gstRegistered");
    const doctor = keys("loan-against-property", answers, true).length;
    const asProfessional = nextQuestions("loan-against-property", answers, 300, true, "Professional").fields.map((f) => f.key);
    expect(asProfessional).not.toEqual(expect.arrayContaining(["gstRegistered"]));
    expect(asProfessional).not.toContain("annualTurnover");
    expect(asProfessional).toContain("annualProfit");
    expect(asProfessional.length).toBeLessThan(doctor);
  });
  it("still saves a left-out question if the customer volunteers the answer", () => {
    expect(resolveField("loan-against-property", { hasLoans: "Yes" }, "loan1Bank", "HDFC")).not.toBeNull();
  });
  it("flags an answer that disagrees with a saved one instead of replacing it", () => {
    expect(conflicts("loan-against-property", { age: "41 to 55" }, [{ key: "age", value: "25 to 40" }])).toEqual([expect.stringContaining('saved "41 to 55", now says "25 to 40"')]);
    expect(conflicts("loan-against-property", { age: "25 to 40" }, [{ key: "age", value: "25 to 40" }])).toEqual([]);
    expect(conflicts("loan-against-property", {}, [{ key: "age", value: "25 to 40" }])).toEqual([]);
    expect(conflicts("loan-against-property", { age: "Not sure (the expert will confirm)" }, [{ key: "age", value: "25 to 40" }])).toEqual([]);
  });
  it("tells the team when another lender declined, now that the chat no longer asks about past rejections", () => {
    const declined = INTAKE_GUIDE["loan-against-property"]!.fields.find((f) => f.key === "appliedStatus")!.options!.find((o) => /declin|reject/i.test(o));
    expect(reviewReasons("loan-against-property", { appliedStatus: declined! })).toContain("An application with another lender was declined");
  });
});

describe("what the answers say about the lead", () => {
  it("gives the work type, the salary and the employer, and an NRI's income", () => {
    expect(leadFacts("home-loan", { applicantCategory: "Salaried", netSalary: "85,000", employerName: "ABC Pvt Ltd" }, null)).toEqual({ employmentType: "SALARIED", monthlyIncome: 85000, employerName: "ABC Pvt Ltd" });
    expect(leadFacts("home-loan", { applicantCategory: "NRI", nriIncome: "3 lakh" }, null).monthlyIncome).toBe(300000);
  });
  it("does not take a skipped employer as a name", () => {
    expect(leadFacts("home-loan", { employerName: "Not sure (the expert will confirm)" }, "Salaried").employerName).toBeNull();
  });
});
