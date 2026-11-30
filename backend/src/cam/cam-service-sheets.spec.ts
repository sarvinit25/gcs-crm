import ExcelJS from "exceljs";
import { analyse } from "./cam-analysis";
import { SERVICE_SHEET, addServiceSheet, serviceOf, type Service } from "./cam-service-sheets";
import { buildCamWorkbook } from "./cam-workbook";
import { appendSheets } from "./cam-copy-sheets";
import { familyOfSlug } from "./cam-schema";

const SLUGS = ["balance-transfer", "bank-guarantee", "bill-discounting", "business-loan", "car-refinance", "cash-credit", "cgtmse", "commercial-vehicle", "dlod", "education-infrastructure-loan", "education-loan", "home-loan", "lease-rental-discounting", "letter-of-credit", "loan-against-property", "loan-against-securities", "loan-consolidation", "machine-loan", "micro-business-loan", "micro-lap", "new-car-loan", "overdraft-limit", "personal-loan", "private-funding", "professional-loan", "project-funding", "unsecured-dod", "used-car-loan", "working-capital-term-loan"];
const data = { loanRequest: { amount: 2000000 }, income: { profile: "Self-employed business", financials: [{ turnover: 10000000, netProfit: 800000 }] } } as never;

describe("each loan service has its own sheet", () => {
  it("covers every loan the company offers", () => {
    expect(SLUGS.filter((s) => !serviceOf(s))).toEqual([]);
    expect(serviceOf("cash-credit")).toBe("WORKING_CAPITAL");
    expect(serviceOf("business-loan")).toBe("TERM_LOAN");
  });
  it("builds every sheet with formulas that point at real rows", () => {
    for (const service of Object.keys(SERVICE_SHEET) as Service[]) {
      const wb = new ExcelJS.Workbook();
      addServiceSheet(wb, service, data, analyse("BUSINESS", data), "Test");
      const formulas: string[] = [];
      wb.worksheets[0]!.eachRow((r) => r.eachCell((c) => { const v = c.value as { formula?: string } | null; if (v?.formula) formulas.push(v.formula); }));
      expect(formulas.length).toBeGreaterThan(2);
      expect(formulas.join(" ")).not.toMatch(/[{}]/);
      expect(SERVICE_SHEET[service].length).toBeLessThanOrEqual(31);
    }
  });
  it("keeps working capital and term loans apart, and joins both workbooks without a name clash", async () => {
    const make = async (slug: string) =>
      buildCamWorkbook({ lead: { leadNo: 1, name: "T", phone: "9000000001", email: null, city: null, productName: slug, productSlug: slug, source: null }, family: familyOfSlug(slug), data, analysis: analyse(familyOfSlug(slug), data), match: null, matchNote: null, company: { name: "G", phone: "", email: "" }, generatedBy: "t", generatedAt: "now", customerSubmittedAt: null });
    const names = async (buffer: Buffer) => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buffer as never); return wb.worksheets.map((w) => w.name); };
    const term = await names(await make("business-loan"));
    expect(term).toContain("Term loan DSCR");
    expect(term).not.toContain("Working capital assessment");
    expect(term).not.toContain("Working capital MPBF");
    const credit = await make("cash-credit");
    expect(await names(credit)).toContain("Working capital assessment");
    const master = new ExcelJS.Workbook();
    master.addWorksheet("Banking");
    await appendSheets(master, credit);
    const all = master.worksheets.map((w) => w.name);
    expect(all).toContain("Banking (CRM)");
    expect(new Set(all).size).toBe(all.length);
    const text: string[] = [];
    for (const ws of master.worksheets) ws.eachRow((r) => r.eachCell((c) => { const v = c.value as { formula?: string } | null; if (v?.formula) text.push(v.formula); }));
    expect(text.filter((f) => /(^|[^A-Za-z' (])Banking!/.test(f))).toEqual([]);
  }, 60_000);
});
