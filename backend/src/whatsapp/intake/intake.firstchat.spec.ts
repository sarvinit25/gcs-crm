import { INTAKE_GUIDE } from "./intake-guide";
import { isLater, nextQuestions, resolveField } from "./intake.engine";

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
    for (const k of ["propertyValue", "existingMortgage", "titleClear", "timeline", "netSalary", "existingEmi", "latePayments", "cibilKnown", "appliedBank", "appliedStatus", "coApplicantRelation", "coApplicantIncome", "coApplicantEmi", "age", "callTime"]) expect(chat).toContain(k);
  });
  it("keeps the existing loan's details when the loan is a balance transfer or top-up", () => {
    const chat = keys("home-loan", { homeLoanType: "Home Loan Balance Transfer", hasLoans: "Yes" }, true);
    expect(chat).toEqual(expect.arrayContaining(["loan1Bank", "loan1Outstanding", "loan1Roi"]));
    expect(isLater("home-loan", "loan1Bank", { homeLoanType: "Home Loan" })).toBe(true);
  });
  it("is the same long list as before for the loans not trimmed yet", () => {
    expect(keys("gold-loan-not-real", {}, true)).toEqual([]);
    const other = Object.keys(INTAKE_GUIDE).find((s) => !FIVE.includes(s))!;
    expect(keys(other, {}, true)).toEqual(keys(other, {}, false));
  });
  it("still saves a left-out question if the customer volunteers the answer", () => {
    expect(resolveField("loan-against-property", { hasLoans: "Yes" }, "loan1Bank", "HDFC")).not.toBeNull();
  });
});
