import ExcelJS from "exceljs";
import { InvoicesService } from "./invoices.service";

const row = {
  id: "I1", direction: "RAISED", number: "GCS-2610", status: "ISSUED", invoiceDate: new Date("2026-11-05T00:00:00Z"), dueDate: null,
  partyName: "Apnarupee Fin India Private Limited", partyGstin: "27AAYCS0901K1ZX", partyPan: "AAYCS0901K", partyStateCode: "27", partyAddress: "Mumbai",
  lenderId: null, partnerId: null, sacCode: "997119", reverseCharge: false, gstRate: 18, tdsRate: 2,
  subtotal: 6187.81, cgst: 556.9, sgst: 556.9, igst: 0, total: 7301.61, tds: 123.76, net: 7177.85, notes: null, createdAt: new Date(),
  lines: [{ id: "L1", srNo: 1, description: "Suhas Pokharkar - HDFC Bank", loanAmount: 687534, ratePercent: 0.9, amount: 6187.81 }],
  payments: [{ id: "P1", amount: 1000, paidOn: new Date("2026-11-20T00:00:00Z"), mode: "NEFT", reference: "UTR1", note: null }],
};

describe("an invoice", () => {
  const prisma = { invoice: { findUnique: jest.fn().mockResolvedValue(row) }, setting: { findUnique: jest.fn().mockResolvedValue(null) } };
  const service = new InvoicesService(prisma as never, { record: jest.fn() } as never);

  it("is shown with what is paid and pending", async () => {
    const one = await service.one("I1");
    expect(one.paid).toBe(1000);
    expect(one.pending).toBe(6177.85);
    expect(one.payState).toBe("Part paid");
    expect(one.words).toContain("Rupees Seven Thousand One Hundred Seventy Seven");
  });

  it("downloads as an Excel file with the lines and totals", async () => {
    const { buffer, fileName } = await service.excel("I1");
    expect(fileName).toBe("GCS-2610 - Apnarupee Fin India Private Limited.xlsx");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as never);
    const text: string[] = [];
    wb.worksheets[0]!.eachRow((r) => r.eachCell((c) => text.push(String(c.value))));
    expect(text).toEqual(expect.arrayContaining(["GCS-2610", "Suhas Pokharkar - HDFC Bank", "TAX INVOICE"]));
  });
});

describe("the MIS download", () => {
  it("has a row for each customer line with the tax shared out", async () => {
    const prisma = { invoice: { findMany: jest.fn().mockResolvedValue([row]), findUnique: jest.fn().mockResolvedValue(row) }, setting: { findUnique: jest.fn().mockResolvedValue(null) } };
    const service = new InvoicesService(prisma as never, { record: jest.fn() } as never);
    const { buffer, fileName } = await service.misExcel("RAISED", undefined, "2026-11");
    expect(fileName).toBe("Disb MIS - 2026-11.xlsx");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as never);
    const ws = wb.worksheets[0]!;
    expect(ws.getRow(2).getCell(2).value).toBe("GCS-2610");
    expect(ws.getRow(2).getCell(25).value).toBe(556.9);
  });
});
