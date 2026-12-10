import { disbursementState, gstOf, reportRow, reportTotals, tdsOf } from "./commission-report";

const base = {
  applicationNo: "GCS-1",
  applicant: "A",
  lender: "Bank",
  product: "LAP",
  sanctioned: 1_000_000,
  disbursedTotal: 1_000_000,
  disbursedAmount: 1_000_000,
  disbursedAt: new Date("2026-10-01"),
};
const commission = (over = {}) => ({
  id: "c1",
  status: "PARTIAL",
  grossRate: 1,
  grossAmount: 10_000,
  receivedAmount: 9_800,
  tdsDeducted: 200,
  corporateDsa: "Acme DSA",
  bankRate: 1.5,
  bankAmount: 15_000,
  gstRate: 18,
  tdsRate: 2,
  gstPortalPaidAt: null,
  b2bInvoiceAt: null,
  gstReceivedAmount: 0,
  gstReceivedAt: null,
  receipts: [{ receivedAt: new Date("2026-10-05") }],
  splits: [
    { amount: 4_000, sharePercent: 40, tdsRate: 5, tdsAmount: 200, remarks: "ok", status: "PARTIAL", paidAt: null, stakeholderRole: "RO", payments: [{ amount: 1_000 }], user: { name: "Ravi" }, sourcingPartner: null },
  ],
  ...over,
});

describe("commission report", () => {
  it("works GST and TDS out of the commission", () => {
    expect(gstOf(10_000, 18)).toBe(1_800);
    expect(tdsOf(10_000, 2)).toBe(200);
  });

  it("says how far the loan has been drawn", () => {
    expect(disbursementState(1_000_000, 0)).toBe("Pending disbursement");
    expect(disbursementState(1_000_000, 400_000)).toBe("Partially disbursed");
    expect(disbursementState(1_000_000, 1_000_000)).toBe("Fully disbursed");
    expect(disbursementState(null, 5)).toBe("Fully disbursed");
  });

  it("keeps commission, GST, TDS and the agents' pay apart", () => {
    const row = reportRow({ ...base, commission: commission() });
    expect(row.route).toBe("Corporate DSA");
    expect(row.gst).toBe(1_800);
    expect(row.gstPending).toBe(1_800);
    expect(row.netCommission).toBe(9_800);
    expect(row.cashReceived).toBe(9_600);
    expect(row.commissionPending).toBe(200);
    expect(row.agents[0]).toMatchObject({ net: 3_800, paid: 1_000, pending: 2_800 });
    expect(row.retained).toBe(6_000);
  });

  it("does not count GST or TDS as income", () => {
    const totals = reportTotals([reportRow({ ...base, commission: commission() })]);
    expect(totals.netIncome).toBe(6_000);
    expect(totals.gstReceivable).toBe(1_800);
    expect(totals.agentsPending).toBe(2_800);
  });
});
