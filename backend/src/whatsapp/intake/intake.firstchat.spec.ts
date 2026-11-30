import { INTAKE_GUIDE } from "./intake-guide";
import { chatFields } from "./chat-form";
import { answersByKey, conflicts, leadFacts, loanFor, nextQuestions, resolveField, reviewReasons, answerKey } from "./intake.engine";
import { optionsFor } from "./intake.options";

const keys = (slug: string, answers: Record<string, string>) => nextQuestions(slug, answers, 100, true).fields.map((f) => f.key);

describe("the short WhatsApp list", () => {
  it("asks the essentials of a loan against property, and nothing that waits for the application form", () => {
    const k = keys("loan-against-property", { youAre: "Salaried" });
    expect(k).toEqual(["purpose", "propertyKind", "propertyArea", "propertyValue", "ownershipStatus", "employerName", "totalExperience", "netSalary", "coApplicant", "existingEmi", "rentalMonthly", "cibilKnown", "creditConcern", "appliedElsewhere", "callTime"]);
    for (const gone of ["timeline", "titleClear", "loan1Bank", "hasLoans", "age", "tenure", "coApplicantIncome", "coApplicantEmi"]) expect(k).not.toContain(gone);
  });

  it("offers ownership and the loan on it as one list of six, then asks only the other half", () => {
    const field = chatFields("loan-against-property").find((f) => f.key === "ownershipStatus")!;
    expect(field.options).toHaveLength(6);
    expect(optionsFor(field.key, field)!.choices).toHaveLength(6);
    const owned = keys("loan-against-property", { ownershipStatus: "Jointly owned" });
    expect(owned).toContain("chatLoanOnIt");
    expect(owned).not.toContain("chatOwner");
    const loan = keys("loan-against-property", { ownershipStatus: "Loan running on it" });
    expect(loan).toContain("chatOwner");
    expect(loan).not.toContain("chatLoanOnIt");
    const buying = keys("loan-against-property", { ownershipStatus: "Being purchased" });
    expect(buying).toContain("purchaseType");
    expect(buying).not.toContain("chatLoanOnIt");
  });

  it("asks a home buyer how it is being bought, not who owns it", () => {
    const k = keys("home-loan", { homeLoanType: "Home Loan" });
    expect(k).toEqual(expect.arrayContaining(["purchaseType", "propertyArea", "agreementValue"]));
    for (const gone of ["ownershipStatus", "propertyKind", "bank", "builderName"]) expect(k).not.toContain(gone);
    expect(keys("home-loan", { homeLoanType: "Home Loan Balance Transfer" })).toEqual(expect.arrayContaining(["bank", "ownershipStatus", "propertyValue"]));
  });

  it("asks only what fits the occupation, and no GST of a doctor", () => {
    const doctor = keys("business-loan", { youAre: "Professional" });
    expect(doctor).toEqual(expect.arrayContaining(["practiceName", "practiceYears", "annualProfit", "itrYears"]));
    for (const gone of ["gstRegistered", "businessType", "netSalary"]) expect(doctor).not.toContain(gone);
    const owner = keys("business-loan", { youAre: "Business Owner" });
    expect(owner).toEqual(expect.arrayContaining(["businessType", "annualProfit", "itrYears", "gstRegistered"]));
    expect(owner.indexOf("annualProfit")).toBeLessThan(owner.indexOf("itrYears"));
    expect(chatFields("business-loan").find((f) => f.key === "gstRegistered")!.options).toEqual(["Applicable", "Not applicable"]);
  });

  it("keeps the co-applicant to relation and kind of work", () => {
    const k = keys("personal-loan", { coApplicant: "Yes" });
    expect(k).toEqual(expect.arrayContaining(["coApplicantRelation", "coApplicantWork"]));
    expect(keys("personal-loan", { coApplicant: "No" })).not.toContain("coApplicantRelation");
  });

  it("asks the lender's reason only where it was declined or held", () => {
    expect(keys("personal-loan", { appliedElsewhere: "Yes", appliedStatus: "Declined" })).toContain("appliedRemarks");
    expect(keys("personal-loan", { appliedElsewhere: "Yes", appliedStatus: "Under process" })).not.toContain("appliedRemarks");
  });

  it("is short on every loan, with choices WhatsApp can show and labels the CRM can keep", () => {
    for (const slug of Object.keys(INTAKE_GUIDE)) {
      const all = chatFields(slug);
      expect(new Set(all.map((f) => f.key)).size).toBe(all.length);
      for (const f of all) {
        expect(f.label.length).toBeLessThanOrEqual(80);
        if (f.options) expect(f.options.length).toBeLessThanOrEqual(10);
      }
      // the longest path through any loan
      let answers: Record<string, string> = { youAre: "Business Owner" };
      let asked = 0;
      for (; asked < 40; asked++) {
        const f = nextQuestions(slug, answers, 1, true).fields[0];
        if (!f) break;
        answers = { ...answers, [f.key]: f.options ? f.options[0]! : "1,00,000" };
      }
      expect({ slug, asked: asked <= 24 }).toEqual({ slug, asked: true });
    }
  });

  it("still reads answers saved under the website form's wording, and the chat's", () => {
    const guide = INTAKE_GUIDE["loan-against-property"]!.fields.find((f) => f.key === "propertyValue")!;
    const chat = loanFor("loan-against-property")!.fields.find((f) => f.key === "propertyValue")!;
    for (const f of [guide, chat]) expect(answersByKey("loan-against-property", [{ key: answerKey(f.label), value: "₹1" }])["propertyValue"]).toBe("₹1");
    // a phone call is still read against the website form's own questions
    expect(nextQuestions("loan-against-property", { applicantCategory: "Self-Employed", itrYears: "2 years" }, 300).fields.map((f) => f.key)).toContain("annualProfit");
  });

  it("flags a property that is not the applicant's own", () => {
    expect(reviewReasons("loan-against-property", { chatOwner: "Owned by family" })).toContain("The property is not in the applicant's own name");
    expect(reviewReasons("loan-against-property", { ownershipStatus: "Owned by me" })).toEqual([]);
  });

  it("notes a later answer that disagrees with a saved one", () => {
    expect(conflicts("home-loan", { netSalary: "₹90,000" }, [{ key: "netSalary", value: "60000" }])).toHaveLength(1);
    expect(resolveField("home-loan", {}, "netSalary", "1")?.key).toBe("netSalary");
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
