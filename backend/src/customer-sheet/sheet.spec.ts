import { Workbook } from "exceljs";
import { STANDARD, buildSheet, type SheetApplication, isChoice } from "./sheet-build";
import { sheetPdf, sheetXlsx } from "./sheet-draw";
import { SHEET_DEFINITIONS, cleanFormSheet, coApplicantFrom, knownAlready, rupeeNumber } from "./sheet-fields";

const person = (id: string, name: string, isPrimary: boolean) => ({ id, isPrimary, name, phone: "9000000001", email: null, dateOfBirth: new Date("1969-11-25T00:00:00Z"), pan: null, aadhaarLast4: "1234", address: "Flat 2, Thane 400610", city: "Thane", pincode: "400610", employerName: "Test Services LLP", monthlyIncome: 100000, cibilScore: 760, details: { placeOfBirth: "PANVEL" } });
const app: SheetApplication = {
  applicationNo: "GCS-1",
  requestedAmount: 33000000,
  sheetProperty: { propertyAddress: "A Wing", agreementValue: "3.50 CR" },
  creditEvaluation: { propertyValue: 40000000 },
  applicants: [person("b", "CO PERSON", false), person("a", "MAIN PERSON", true)],
  references: [
    { name: "Friend One", phone: "9000000002", relation: "Friend", address: null, kind: "PERSONAL", applicantId: null },
    { name: "Client One", phone: "9000000003", relation: "Client", address: null, kind: "TRADE", applicantId: null },
  ],
  existingLoans: [
    { lenderName: "A BANK", loanType: "HL", emi: 293734, applicantId: null, details: { amount: "3,30,00,000", emiStart: "2025-02-02" } },
    { lenderName: "B BANK", loanType: "OTHERS", emi: 67993, applicantId: "b", details: { amount: "3300000" } },
  ],
};
const flat = (grids: ReturnType<typeof buildSheet>) => grids.map((g) => g.rows.map((r) => r.map((c) => c.text).join(" | ")).join("\n")).join("\n");

describe("the customer details sheet", () => {
  it("puts the main applicant first, with references, trade references and property", () => {
    const text = flat(buildSheet(app));
    expect(text).toContain("Full name (as per PAN) | MAIN PERSON | CO PERSON");
    expect(text).toContain("Reference 1: name | Friend One");
    expect(text).toContain("Reference 2: name | ");
    expect(text).toContain("Reference 1: name | Client One");
    expect(text).toContain("Loan amount required (Rs) | 3,30,00,000");
    expect(text).toContain("Agreement value (Rs) | 3.50 CR");
    expect(text).toContain("Estimated market value (Rs) | 4,00,00,000");
  });
  it("lists the running loans with their totals and borrowers", () => {
    const loans = flat([buildSheet(app).find((g) => g.name === "Running loans")!]);
    expect(loans).toContain("3,63,00,000");
    expect(loans).toContain("3,61,727");
    expect(loans).toContain("CO PERSON");
    expect(loans).toContain("02-02-2025");
  });
  it("leaves Aadhaar, income and CIBIL out unless chosen", () => {
    expect(STANDARD).not.toContain("cibil");
    expect(flat(buildSheet(app))).not.toContain("CIBIL score");
    const only = buildSheet(app, ["name", "cibil"]);
    expect(only).toHaveLength(1);
    expect(flat(only)).toContain("CIBIL score | 760 | 760");
    expect(flat(only)).not.toContain("Mobile number");
  });
  it("adds extra and own-named loan columns only when chosen, preferring what was typed", () => {
    expect(STANDARD).not.toContain("loan.outstanding");
    const loans = [{ lenderName: "A BANK", loanType: "HL", emi: 100, applicantId: null, outstanding: 500000, note: "pre-EMI", details: { "x.custom:Foreclosure charges": "2%", "x.loan.remarks": "typed" } }];
    const text = flat(buildSheet({ ...app, existingLoans: loans }, ["loan.lender", "loan.outstanding", "loan.remarks", "custom:Foreclosure charges"]));
    expect(text).toContain("Bank or NBFC | Outstanding amount | Remarks | Foreclosure charges");
    expect(text).toContain("A BANK | 5,00,000 | typed | 2%");
  });
  it("draws a PDF and an Excel with both sheets", async () => {
    const grids = buildSheet(app);
    expect(sheetPdf(grids).subarray(0, 8).toString()).toContain("%PDF-");
    const book = new Workbook();
    await book.xlsx.load((await sheetXlsx(grids)) as never);
    expect(book.worksheets.map((w) => w.name)).toEqual(["Customer details", "Partners and directors", "Running loans"]);
  });
});

describe("details already given elsewhere", () => {
  it("are taken from the lead and the CAM", () => {
    const k = knownAlready({ designation: "Partner", experienceYears: 22, currentExperienceYears: null, workLocation: "Thane" }, { applicant: { maritalStatus: "Married", spouseName: "S" }, property: { agreementValue: 35000000 } });
    expect(k.applicant).toEqual({ maritalStatus: "Married", spouseName: "S", designation: "Partner", totalExperience: "22 years", businessAddress: "Thane" });
    expect(k.property).toEqual({ agreementValue: "35000000" });
    expect(knownAlready(null, null)).toEqual({ applicant: {}, property: {} });
  });
});

describe("a co-applicant from the form", () => {
  it("splits into the applicant's columns and further details, dropping what is not valid", () => {
    const co = coApplicantFrom({ name: "Asha", phone: "+91 98200 11122", dob: "1975-02-01", pan: "bad", businessName: "A Traders", fatherName: "F" })!;
    expect(co.columns).toEqual({ phone: "9820011122", dateOfBirth: new Date("1975-02-01T00:00:00Z"), employerName: "A Traders" });
    expect(co.details).toEqual({ fatherName: "F" });
    expect(coApplicantFrom({ phone: "9820011122" })).toBeNull();
  });
});

describe("what the form may send", () => {
  it("keeps only known boxes", () => {
    expect(cleanFormSheet({ applicant: { fatherName: " A ", hack: "x" }, loans: [{ lender: "B", emi: "10" }] })).toEqual({ applicant: { fatherName: "A" }, property: {}, loans: [{ lender: "B", emi: "10" }], coApplicants: [], parties: [] });
    expect(rupeeNumber("₹ 13,50,000")).toBe(1350000);
    expect(rupeeNumber("4 CR")).toBeNull();
  });
});

describe("a line the team adds to a part of the sheet", () => {
  const app = {
    applicationNo: "GCS-TEST", requestedAmount: 100000, sheetProperty: { "x.custom@property:Society name": "Sunrise", "x.custom@requirement:Urgency": "This month" }, references: [], existingLoans: [],
    applicants: [{ id: "a1", isPrimary: true, name: "Asha", phone: null, email: null, dateOfBirth: null, pan: null, aadhaarLast4: null, address: null, city: null, pincode: null, employerName: null, monthlyIncome: null, cibilScore: null, details: { "x.custom@personal:Blood group": "O+" } }],
  };
  const cells = (chosen: string[]) => buildSheet(app as never, chosen).flatMap((g) => g.rows.flatMap((r) => r.map((c) => c.text)));

  it("is printed under that part with what was typed", () => {
    const out = cells(["custom@requirement:Urgency", "custom@personal:Blood group", "custom@property:Society name", "custom@business:Shop size", "custom@references:Years known"]);
    for (const text of ["Loan requirement", "Urgency", "This month", "Personal details", "Blood group", "O+", "Property offered as security", "Society name", "Sunrise", "Shop size", "Years known"]) expect(out).toContain(text);
  });

  it("is accepted as a choice, and an unknown part is not", () => {
    expect(isChoice("custom@personal:Blood group")).toBe(true);
    expect(isChoice("custom:Foreclosure charges")).toBe(true);
    expect(isChoice("custom@other:Nope")).toBe(false);
  });
});

describe("the full application form, in the banks' words", () => {
  const app = {
    applicationNo: "GCS-TEST", requestedAmount: 100000, sheetProperty: { transactionType: "Resale", builderName: "Sunrise Developers" },
    sheetParties: [{ name: "Ravi Shah", role: "Partner", pan: "abcde1234f", dob: "1980-04-02", mobile: "9876543210", address: "Mumbai", share: "50", experience: "12" }],
    references: [{ name: "Anil", phone: "9000000001", relation: "Brother", address: "Pune", kind: "PERSONAL", applicantId: null, yearsKnown: "10", occupation: "Teacher" }],
    existingLoans: [],
    applicants: [{ id: "a1", isPrimary: true, name: "Asha", phone: null, email: null, dateOfBirth: null, pan: null, aadhaarLast4: null, address: null, city: null, pincode: null, employerName: null, monthlyIncome: null, cibilScore: null, details: { salutation: "Mrs.", maidenName: "Patil", residentStatus: "Resident Indian", natureOfBusiness: "Service provider", incorporationDate: "2015-06-01", savingsDeposits: "4,50,000", bank2Name: "HDFC Bank" } }],
  };
  const cells = (chosen?: string[]) => buildSheet(app as never, chosen).flatMap((g) => g.rows.flatMap((r) => r.map((c) => c.text)));

  it("asks what the banks ask: names, residential status, business, finances, banks, references and the partners table", () => {
    const out = cells();
    for (const text of ["Title", "Mrs.", "Maiden name (if any)", "Residential status", "Nature of business", "01-06-2015", "Financial details", "Savings in bank deposits (Rs)", "Bank accounts", "Second bank: name", "Years known", "10", "Occupation", "Teacher", "Type of transaction", "Resale", "Name of builder or project", "Sunrise Developers", "Ravi Shah", "Partner", "ABCDE1234F", "02-04-1980"]) expect(out).toContain(text);
  });

  it("keeps identity numbers, religion and category out unless asked for", () => {
    expect(cells()).not.toContain("Religion");
    expect(cells(["religion", "voterId"])).toEqual(expect.arrayContaining(["Religion", "Voter ID number"]));
  });

  it("lists relations as the banks do", () => {
    const options = SHEET_DEFINITIONS.coApplicant.find((f) => f.key === "relation")!.options!;
    expect(options).toEqual(expect.arrayContaining(["Father", "Mother", "Brother", "Sister", "Father-in-law"]));
    expect(options).not.toContain("Parent");
    expect(options).not.toContain("Sibling");
  });
});
