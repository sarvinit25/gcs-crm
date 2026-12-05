import { clean, defaults, table } from "./payout-statement";

const row = { id: "c1", customer: "A Customer", applicationNo: "GCS-1", fileNumber: "", branch: "", state: "", product: "Home Loan", disbursedAt: new Date("2026-10-30"), disbursed: 687534, rate: 0.9, commission: 6188 };

describe("payout statement", () => {
  it("takes TDS off in whole rupees and leaves GST at nil unless set", () => {
    const { lines } = table(defaults(), [row]);
    expect([lines[0].values["Total Bill"], lines[0].values.TDS, lines[0].values["Net Payable"], lines[0].values["FILE NUMBER"]]).toEqual([6188, 124, 6064, "GCS-1"]);
  });

  it("keeps own columns and typed cells, and refuses a column that already exists", () => {
    const s = clean({ columns: ["Remarks", "TDS", "remarks"], cells: { c1: { Remarks: "ok", GST: "100", Nonsense: "9" } } });
    expect(s.columns).toEqual(["Remarks"]);
    expect(s.cells.c1).toEqual({ Remarks: "ok", GST: "100" });
    expect(table(s, [row]).lines[0].values["Net Payable"]).toBe(6164);
  });
});
