import ExcelJS from "exceljs";
import { buildMasterCam, monthOf, type MasterInput } from "./cam-master";

const input: MasterInput = {
  leadName: "TEST PERSON",
  productName: "Loan Against Property",
  lenderName: "A Bank",
  amount: 5_000_000,
  rate: 10,
  tenureMonths: 180,
  today: new Date("2026-11-30T00:00:00Z"),
  firstEmi: null,
  pending: ["PAN card", "Bank statements"],
  people: [{ id: "a", name: "TEST PERSON", isPrimary: true, pan: "ABCDE1234F", dateOfBirth: new Date("1980-01-01T00:00:00Z") }, { id: "b", name: "CO PERSON", relation: "Wife" }],
  references: [{ name: "Ref One", phone: "9000000001", relation: "Friend", address: null }],
  loans: [{ lenderName: "B Bank", loanType: "Car loan", emi: 15000, counted: true, applicantId: "b", details: { amount: "450000", tenure: "36", emiStart: "2025-06-16" } }],
  data: {
    income: { businessName: "Test Traders", rentalIncome: 10000, financials: [{ year: "2025-26", turnover: 10_000_000, grossProfit: 3_000_000, netProfit: 1_000_000, depreciation: 100_000, interestPaid: 200_000, tax: 100_000 }] },
    property: { type: "Residential flat", marketValue: 9_000_000, agreementValue: 8_000_000 },
    banking: { accountRef: "Axis Bank 1234", months: [{ month: "Oct 2026", credits: 500, debits: 400 }, { month: "Sep 2026", credits: 300, debits: 200 }] },
    bankingDetail: { detail: [{ month: "Oct 2026", bal5: 1, bal10: 2, bal15: 3, bal25: 4 }] },
    gst: { months: [{ month: "Oct 2026", sales: 700 }] },
  } as never,
};

describe("the Master CAM", () => {
  let book: ExcelJS.Workbook;
  beforeAll(async () => {
    book = new ExcelJS.Workbook();
    await book.xlsx.load((await buildMasterCam(input)) as never);
  }, 60_000);
  const v = (sheet: string, ref: string) => book.getWorksheet(sheet)!.getCell(ref).value;

  it("keeps the team's sheets in their order", () => {
    expect(book.worksheets.map((w) => w.name)).toEqual(["Case Details", "PD Sheet", "Fin1", "Fin2", "Fin3", "FinCons", "Fin Snap", "Vanilla", "Vanilla Final", "GP", "Gross Turnover", "Banking", "RTR", "DSCR", "Pendancy ", "Amortisation Table"]);
  });
  it("fills the case, the people and the property, keeping the wording", () => {
    expect(v("Case Details", "B1")).toBe("LOAN STRUCTURE");
    expect(v("Case Details", "C5")).toBe(5_000_000);
    expect(v("Case Details", "D19")).toBe("CO PERSON");
    expect(v("Case Details", "I19")).toBe("Ref One");
    expect(v("Case Details", "C42")).toBe(9_000_000);
    expect(v("Case Details", "C43")).toMatchObject({ formula: expect.stringContaining("C42") });
  });
  it("puts the accounts in lakhs with a balancing expense so profit after tax agrees", () => {
    expect(v("Fin1", "B7")).toBe(100);
    expect(v("Fin1", "B11")).toBe(70);
    // gross 30 less depreciation 1, interest 2, tax 1 and profit 10
    expect(v("Fin1", "B17")).toBe(16);
    expect(v("Fin1", "B30")).toMatchObject({ formula: expect.any(String) });
  });
  it("lays the bank months oldest first and lists the loans and pending papers", () => {
    expect(v("Banking", "S4")).toBe("Axis Bank");
    expect(v("Banking", "U14")).toBe(300);
    expect(v("Banking", "U18")).toBe(500);
    expect(v("Banking", "Q18")).toBe(1);
    expect(v("RTR", "B3")).toBe("B Bank");
    expect(v("RTR", "D3")).toBe("CO PERSON");
    expect(v("Pendancy ", "A3")).toBe("1. PAN card");
    expect(v("Fin Snap", "M8")).toBe(700);
  });
  it("reads months however they are written", () => {
    expect(monthOf("Oct 2026")!.toISOString().slice(0, 7)).toBe("2026-10");
    expect(monthOf("2026-02")!.toISOString().slice(0, 7)).toBe("2026-02");
    expect(monthOf("sometime")).toBeNull();
  });
});
