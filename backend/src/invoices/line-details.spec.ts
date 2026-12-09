import { cleanDetails, plainNumber } from "./line-details";

describe("invoice line details", () => {
  it("keeps only the known fields, trimmed, and nothing when empty", () => {
    expect(cleanDetails({ product: " LAP ", emi: 138235, junk: "x", scheme: "" })).toEqual({ product: "LAP", emi: "138235" });
    expect(cleanDetails({ product: " " })).toBeNull();
    expect(cleanDetails(null)).toBeNull();
  });
  it("reads typed numbers", () => {
    expect(plainNumber("₹1,38,235")).toBe(138235);
    expect(plainNumber("7.70%")).toBe(7.7);
    expect(plainNumber("n/a")).toBeNull();
    expect(plainNumber("")).toBeNull();
  });
});

import ExcelJS from "exceljs";
import { InvoicesService } from "./invoices.service";

describe("Disb MIS Excel", () => {
  it("follows the MIS sheet's columns and carries each particular's details", async () => {
    const inv = {
      id: "i1", status: "ISSUED", number: "GCS-2602", invoiceDate: new Date("2026-04-27"), dueDate: null, partyName: "IDFC Bank", partyGstin: "27AAA", partyPan: "", partyStateCode: "27", partyAddress: "", sacCode: "997", gstRate: 18, tdsRate: 2, reverseCharge: false,
      subtotal: 195084, cgst: 17557.56, sgst: 17557.56, igst: 0, tds: 3901.68, net: 225297.5, paid: 191182, pending: 34000, notes: "",
      payments: [{ amount: 191182, paidOn: new Date("2026-05-07"), mode: "NEFT", reference: "R1" }],
      lines: [{ billNo: null, description: "Jitendra Konde", loanAmount: 20976739, ratePercent: 0.93, amount: 195084, details: { product: "LAP", emi: "138,235", roi: "7.7", disburseDate: "2026-03-30", remarks: "Disbursed" } }],
    };
    const svc = Object.create(InvoicesService.prototype) as InvoicesService;
    Object.assign(svc, { list: async () => ({ items: [{ id: "i1", status: "ISSUED" }] }), one: async () => inv });
    const { buffer } = await svc.misExcel("RAISED");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const ws = wb.worksheets[0]!;
    const head = ws.getRow(1).values as string[];
    expect(head.slice(1, 13)).toEqual(["SR NO.", "GCS Invoice No.", "Invoice / Bill Date", "ORGANISATION / Company Name", "Customer Name", "Designation", "PRODUCT", "Scheme", "Mobile No", "EMI", "Approved / Sanction", "Disbursement Amt"]);
    const row = ws.getRow(2);
    expect(row.getCell(5).value).toBe("Jitendra Konde");
    expect(row.getCell(7).value).toBe("LAP");
    expect(row.getCell(10).value).toBe(138235);
    expect(row.getCell(20).value).toBeCloseTo(0.077);
    expect(row.getCell(24).value).toBe(195084);
    expect(String(row.getCell(47).value)).toContain("received on");
  });
});

import { shownDetails } from "./line-details";
describe("details printed on the invoice", () => {
  it("prints only the ticked fields that have something in them", () => {
    const d = cleanDetails({ product: "LAP", scheme: "Banking", branch: "Andheri", show: "product,branch,emi,junk" });
    expect(d?.show).toBe("product,branch,emi");
    expect(shownDetails(d)).toEqual(["Product: LAP", "Branch: Andheri"]);
    expect(shownDetails(cleanDetails({ product: "LAP" }))).toEqual([]);
  });
});
