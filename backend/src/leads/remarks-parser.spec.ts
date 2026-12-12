import { fillBlanks, readNotes } from "./remarks-fill";
import { money, parseRemarks } from "./remarks-parser";

const BLANK =
  "Type of loan Req - HL / LAP / BL / OD, Loan Amt Req - , Property - Resale - Location - , 1/2 - RK - BHK, Carpet / Builtup Area - Sq. Ft., Token Amt given - , Deal Value - or AV - , Builder Purchase - Under Construction or Ready to move , Posession Date - , Location - , 1/2 - RK - BHK, Project Name - , Loan amt Req - , Business - Prop / Partnership / Pvt Ltd, Constitution - Trading / Manufacturing / Service Industry, Brief Business Details - , Off - Owned or Rented - , Staff - , GST Applicable - Yes / No, Last year T/O - , NP - ,.. Salaried - JOB - Company Name - , Since - , Designation - , Salary - Gross K - Net - K , Additional earning Member - Wife/ Husbund - Age - Company Name - , Salary - , Current Own property - Y/N , Applicant Age - , Running Loan details - Y/N , 1. Bank - HL / LAP/ BL / PL , Initial Loan Amt - now O/S - , EMI - , ROI - , Since - . Loan End use - , CIBIL - , Concern or Issue : , Applied in any bank - Status - , if any.";

describe("call note format", () => {
  it("reads nothing from an unfilled template", () => {
    const p = parseRemarks(BLANK);
    expect(p).toEqual({ v: {}, co: [], loans: [] });
  });

  it("reads a filled one", () => {
    const p = parseRemarks(
      "Type of loan Req - HL, Loan Amt Req - 19 L , Property - Resale - Location - Palghar , 1 - BHK, Carpet / Builtup Area - 570 Sq. Ft., AV - 20 L , MV - 25 L , Building Name - Sankalp , Loan amt Req - Salaried - JOB - Company Name - Acme Pvt Ltd , Since - 2011 , Designation - Clerk , Salary - Gross 28 K - Net - 25 K , Additional earning Member - Wife - Job - Company Name - Neon Ltd , Since - 3 Yr , Designation - Guard , Salary - 15.5 K , Current Own property - Y , Applicant Age - 37 , Running Loan details - Y , 1. Axis Bank - HL , Initial Loan Amt - 14 L now O/S - 10.50 L , EMI - 12 K , ROI - , Tenure - 25 Yr , Since - 2020 . Loan End use - , CIBIL - 750 , Concern or Issue : ,",
      2026,
    );
    expect(p.amount).toBe(1900000);
    expect(p.monthlyIncome).toBe(25000);
    expect(p.employerName).toBe("Acme Pvt Ltd");
    expect(p.experienceYears).toBe(15);
    expect(p.v).toMatchObject({ "2.1": "Home Loan (HL)", "3.1": "Resale Property", "3A.2": "Palghar", "3A.3": "1 BHK", "3A.4": "570", "3A.10": "2000000", "3A.11": "2500000", "1.6": "37", "4A.5": "28000", "4A.6": "25000", "6.1": "Yes", "7.1": "Yes", "9.1": "Yes", "10.1": "750" });
    expect(p.co).toEqual([{ rel: "Spouse", company: "Neon Ltd", desig: "Guard", net: "15500" }]);
    expect(p.loans).toEqual([{ bank: "Axis Bank", type: "HL", init: "1400000", out: "1050000", emi: "12000", months: "300", remarks: "Running since 2020" }]);
  });

  it("reads money", () => {
    expect([money("28 L"), money("1.90 CR"), money("₹ 93 K"), money("4100"), money("now")]).toEqual([2800000, 19000000, 93000, 4100, undefined]);
  });
});

describe("filling the boxes", () => {
  it("keeps what is already there and adds the rest", () => {
    const q = fillBlanks(
      { v: { "2.2": "500000" }, tables: { loans: { cols: [], rows: [{ emi: "9000" }] } } },
      readNotes(["Loan Amt Req - 19 L , CIBIL - 750 , Running Loan details - Y , 1. Axis Bank - HL , EMI - 12 K , Loan End use - "]),
    );
    expect(q.v["2.2"]).toBe("500000");
    expect(q.v["10.1"]).toBe("750");
    expect(q.tables.loans!.rows).toEqual([{ bank: "Axis Bank", type: "HL", emi: "12000" }]);
  });
});
