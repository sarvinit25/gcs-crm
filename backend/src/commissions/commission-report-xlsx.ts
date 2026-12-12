import ExcelJS from "exceljs";
import type { reportRow } from "./commission-report";

type Row = ReturnType<typeof reportRow> & { invoice?: { number: string | null; payState: string } | null };
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

const COLUMNS: [string, (r: Row) => string | number | null, "money" | "pct" | "text"][] = [
  ["Application no", (r) => r.applicationNo, "text"],
  ["Customer", (r) => r.applicant, "text"],
  ["Lender", (r) => r.lender, "text"],
  ["Invoice raised", (r) => (r.invoice ? `${r.invoice.number ?? "Draft"} (${r.invoice.payState})` : ""), "text"],
  ["Payout route", (r) => r.route, "text"],
  ["Corporate DSA", (r) => r.corporateDsa, "text"],
  ["Product", (r) => r.product, "text"],
  ["Sanctioned amount", (r) => r.sanctioned, "money"],
  ["Disbursement status", (r) => r.disbursementStatus, "text"],
  ["Disbursed amount", (r) => r.disbursed, "money"],
  ["Disbursement date", (r) => day(r.disbursedAt), "text"],
  ["Bank / Corporate DSA rate %", (r) => r.bankRate, "pct"],
  ["Bank / Corporate DSA commission", (r) => r.bankAmount, "money"],
  ["GCS rate %", (r) => r.gcsRate, "pct"],
  ["GCS commission", (r) => r.gcsAmount, "money"],
  ["Taxable value", (r) => r.taxable, "money"],
  ["GST", (r) => r.gst, "money"],
  ["TDS expected", (r) => r.tdsExpected, "money"],
  ["Net commission (after TDS)", (r) => r.netCommission, "money"],
  ["Commission received (incl. TDS)", (r) => r.commissionReceived, "money"],
  ["TDS deducted", (r) => r.tdsDeducted, "money"],
  ["Cash received", (r) => r.cashReceived, "money"],
  ["Commission pending", (r) => r.commissionPending, "money"],
  ["Commission received on", (r) => day(r.commissionReceivedAt), "text"],
  ["GST paid on portal", (r) => day(r.gstPortalPaidAt), "text"],
  ["B2B invoice sent", (r) => day(r.b2bInvoiceAt), "text"],
  ["GST received", (r) => r.gstReceived, "money"],
  ["GST pending", (r) => r.gstPending, "money"],
  ["GST received on", (r) => day(r.gstReceivedAt), "text"],
  ["Agents / Sub-DSAs", (r) => r.agents.map((a) => `${a.name}${a.role ? ` (${a.role})` : ""}`).join("; "), "text"],
  ["Agent commission payable", (r) => r.agentGross, "money"],
  ["Agent TDS", (r) => r.agentTds, "money"],
  ["Agent net payable", (r) => r.agentNet, "money"],
  ["Agent paid", (r) => r.agentPaid, "money"],
  ["Agent pending", (r) => r.agentPending, "money"],
  ["Net income kept by GCS", (r) => r.retained, "money"],
];

export async function caseReportWorkbook(rows: Row[]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Case-wise commission", { views: [{ state: "frozen", ySplit: 1, xSplit: 2 }] });
  ws.getRow(1).values = COLUMNS.map(([name]) => name);
  for (const r of rows) ws.addRow(COLUMNS.map(([, f]) => f(r)));
  ws.getRow(1).eachCell((cell) => {
    cell.font = { bold: true };
    cell.alignment = { wrapText: true, vertical: "middle" };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFC000" } };
  });
  COLUMNS.forEach(([name, , kind], i) => {
    const column = ws.getColumn(i + 1);
    column.width = Math.min(40, Math.max(12, name.length + 2));
    if (kind === "money") column.numFmt = "#,##,##0.00";
    if (kind === "pct") column.numFmt = '0.00"%"';
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
