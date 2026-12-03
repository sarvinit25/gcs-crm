import { slug } from "../leads/lead-answers";
import { INTAKE_GUIDE } from "../whatsapp/intake/intake-guide";
import { camFromFollowUp, yearsFrom } from "./cam-from-followup";

/** Rows as the CRM keeps them: under the question's own wording. */
const rows = (loan: string, answers: Record<string, string>) =>
  Object.entries(answers).map(([key, value]) => {
    const field = INTAKE_GUIDE[loan]!.fields.find((f) => f.key === key);
    if (!field) throw new Error(`${loan} has no question ${key}`);
    return { key: slug(field.label), value };
  });

describe("yearsFrom", () => {
  it("reads years, months and a starting year, and nothing else", () => {
    const now = new Date("2026-12-04");
    expect([yearsFrom("5", now), yearsFrom("2 years 6 months", now), yearsFrom("18 months", now), yearsFrom("since 2019", now), yearsFrom("a long time", now), yearsFrom("200", now)]).toEqual([5, 2.5, 1.5, 7, null, null]);
  });
});

describe("camFromFollowUp", () => {
  it("fills the CAM from a salaried loan-against-property second form", () => {
    const cam = camFromFollowUp("loan-against-property", rows("loan-against-property", {
      maritalStatus: "Married", dependants: "2", residenceType: "Self-owned", callTime: "Evening (4 pm to 8 pm)",
      applicantCategory: "Salaried", employerName: "Acme Ltd", netSalary: "₹1,20,000", salaryMode: "Credited to a bank account",
      loan1Bank: "HDFC", loan1Type: "Home Loan", loan1Outstanding: "₹20,00,000", loan1Emi: "₹25,000",
      loan2Bank: "Axis", loan2Emi: "₹5,000",
      coApplicant: "Yes", coApplicantName: "Priya Shah", coApplicantRelation: "Spouse", coApplicantWork: "Salaried", coApplicantIncome: "₹60,000",
      creditConcern: "Nothing that I know of",
    }));
    expect(cam.applicant).toMatchObject({ maritalStatus: "Married", dependents: 2, residenceType: "Owned", callTime: "Evening (4 pm to 8 pm)" });
    expect(cam.income).toMatchObject({ profile: "Salaried", employer: "Acme Ltd", netMonthly: 120000, salaryMode: "Bank transfer" });
    expect(cam.obligations!.loans).toEqual([
      { lender: "HDFC", type: "Home loan", outstanding: 2000000, emi: 25000, status: "Live" },
      { lender: "Axis", emi: 5000, status: "Live" },
    ]);
    expect(cam.obligations!.overdue).toBe("No");
    expect(cam.loanRequest).toMatchObject({ coApplicant: "Yes", coApplicantName: "Priya Shah", coApplicants: [{ name: "Priya Shah", relation: "Spouse", profile: "Salaried", monthlyIncome: 60000 }] });
    // the income is counted once, in the co-applicant table
    expect(cam.loanRequest!.coApplicantIncome).toBeUndefined();
    expect(cam.property!.status).toBe("Already owned (for LAP)");
  });
  it("says nothing when the loan has no second form or nothing is answered", () => {
    expect(camFromFollowUp(null, [])).toEqual({});
    expect(camFromFollowUp("loan-against-property", [])).toEqual({});
  });
});
