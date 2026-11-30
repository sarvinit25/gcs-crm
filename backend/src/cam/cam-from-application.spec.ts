import { analyse } from "./cam-analysis";
import { camFromApplication, checklistName, documentOwner, type CamApplication } from "./cam-from-application";

const app: CamApplication = {
  tenureMonths: 240,
  applicants: [
    { isPrimary: true, name: "ZZ TEST", employmentType: "SELF_EMPLOYED", constitution: "LLP", monthlyIncome: 174744, cibilScore: 777, dateOfBirth: new Date("1969-11-25T00:00:00Z") },
    { isPrimary: false, name: "ZZ CO", relation: "Spouse", cibilScore: 700, monthlyIncome: 50000 },
  ],
  existingLoans: [
    { lenderName: "Axis Bank", loanType: "Home loan", emi: 134809, counted: true },
    { lenderName: "Axis Bank", loanType: "Car loan", emi: 67993, counted: true },
  ],
  references: [{ name: "R", phone: "9000000031" }],
  documents: [{ category: "KYC", fileName: "PAN CARD.pdf" }],
  sanction: { interestRate: "8.85", tenureMonths: 240 },
};

describe("a CAM reading its application", () => {
  const start = { loanRequest: { amount: 33_000_000 }, obligations: { loans: [{ lender: "Axis Bank", sanctioned: 15_200_000 }] } };
  const out = camFromApplication(start, app);

  it("fills co-applicants, loans, score, documents and the sanctioned rate", () => {
    expect(out.obligations!.cibilScore).toBe(777);
    expect(out.obligations!.loans).toHaveLength(2);
    expect((out.obligations!.loans as { emi: number; sanctioned?: number }[])[0]).toMatchObject({ emi: 134809, sanctioned: 15_200_000 });
    expect(out.loanRequest!.coApplicants).toEqual([expect.objectContaining({ name: "ZZ CO", cibil: 700, monthlyIncome: 50000 })]);
    expect(out.loanRequest!.tenureYears).toBe(20);
    expect(out.documents!.list).toEqual([expect.objectContaining({ document: "PAN card", status: "Received" })]);
    expect(out.remarks!.assumedRate).toBe(8.85);
  });
  it("never replaces what was written in the CAM", () => {
    expect(camFromApplication({ obligations: { cibilScore: 650 }, remarks: { assumedRate: 10 } }, app)).toMatchObject({ obligations: { cibilScore: 650 }, remarks: { assumedRate: 10 } });
  });
  it("takes a partner's own return, not the firm's profit, for an LLP", () => {
    const data = { ...out, income: { ...out.income, financials: [{ year: "2024-25", turnover: 62_556_793, netProfit: 1_040_299 }] } };
    const a = analyse("HOME", data);
    expect(a.monthlyIncome).toBe(174744 + 50000);
    expect(a.existingEmi).toBe(202802);
    expect(a.programs.map((p) => p.key)).toEqual(["declared", "cash", "net"]);
  });
  it("sets aside a market value far below the agreement, and says so", () => {
    const a = analyse("HOME", { loanRequest: { amount: 33_000_000 }, property: { agreementValue: 35_000_000, marketValue: 22_973_666 } });
    expect(a.property.value).toBe(35_000_000);
    expect(a.property.ltv).toBe(94.3);
    expect(a.flags.some((f) => /market value/i.test(f.text))).toBe(true);
  });
  it("names the checklist line of a file", () => {
    expect(checklistName("Bank statement", "x.pdf")).toBe("Bank statements, last 6 to 12 months");
    expect(checklistName("Other", "scan.pdf")).toBe("Other");
  });
});

describe("a loan first guessed from a bank statement", () => {
  it("takes the application's name for the lender and is not listed twice", () => {
    const r = camFromApplication({ obligations: { loans: [{ lender: "Cosmos Bank (from bank statement, confirm)", emi: 116510 }] } }, { applicants: [], references: [], documents: [], existingLoans: [{ lenderName: "Cosmos Co-op Bank", emi: 116510, counted: true }] });
    expect(r.obligations!.loans).toEqual([expect.objectContaining({ lender: "Cosmos Co-op Bank", emi: 116510 })]);
  });
});

describe("whose a document is", () => {
  const people = [{ isPrimary: true, name: "Asha Rao", employerName: "Shanti Facility Services LLP" }, { isPrimary: false, name: "Ravi Rao" }];
  const who = (file: string) => documentOwner(file, people, people[0]).who;
  it("is the person or firm named on the file, else the applicant", () => {
    expect(who("PAN CARD - RAVI RAO.pdf")).toBe("Ravi Rao");
    expect(who("PAN Card - Shanti Facility Services.pdf")).toBe("Shanti Facility Services LLP");
    expect(who("Occupation certificate.pdf")).toBe("Asha Rao");
  });
});
