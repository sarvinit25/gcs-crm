// The case-wise commission report: one line per disbursement with what the lender owes, the GST and TDS on it,
// what has arrived, who GCS must pay and what GCS keeps. Pure, so it can be tested without a database.
import { round2 } from "../common/loan-math";

type Money = unknown;
const num = (v: Money) => Number(v ?? 0);

/** GST charged on top of a commission, and TDS the payer holds back from it. Neither is GCS income. */
export const gstOf = (commission: Money, rate: Money) => round2((num(commission) * num(rate)) / 100);
export const tdsOf = (commission: Money, rate: Money) => round2((num(commission) * num(rate)) / 100);

export type DisbursementState = "Pending disbursement" | "Partially disbursed" | "Fully disbursed";

/** Whether the loan has been drawn in full, judged against the sanctioned amount when there is one. */
export function disbursementState(sanctioned: Money, disbursedTotal: Money): DisbursementState {
  const done = num(disbursedTotal);
  if (done <= 0) return "Pending disbursement";
  const cap = num(sanctioned);
  return cap > 0 && done < cap - 0.01 ? "Partially disbursed" : "Fully disbursed";
}

type SplitIn = {
  amount: Money;
  sharePercent: Money;
  tdsRate: Money;
  tdsAmount: Money;
  remarks: string | null;
  status: string;
  paidAt: Date | null;
  stakeholderRole: string | null;
  payments: { amount: Money }[];
  user: { name: string } | null;
  sourcingPartner: { name: string } | null;
};

export type ReportInput = {
  applicationNo: string;
  applicant: string | null;
  lender: string | null;
  product: string | null;
  sanctioned: Money;
  disbursedTotal: Money;
  disbursedAmount: Money;
  disbursedAt: Date;
  commission: {
    id: string;
    status: string;
    grossRate: Money;
    grossAmount: Money;
    receivedAmount: Money;
    tdsDeducted: Money;
    corporateDsa: string | null;
    bankRate: Money;
    bankAmount: Money;
    gstRate: Money;
    tdsRate: Money;
    gstPortalPaidAt: Date | null;
    b2bInvoiceAt: Date | null;
    gstReceivedAmount: Money;
    gstReceivedAt: Date | null;
    receipts: { receivedAt: Date }[];
    splits: SplitIn[];
  };
};

export function reportRow(r: ReportInput) {
  const c = r.commission;
  const gcs = num(c.grossAmount);
  const received = c.receivedAmount == null ? (c.status === "PAID" ? gcs : 0) : num(c.receivedAmount);
  const gst = gstOf(gcs, c.gstRate);
  const gstReceived = num(c.gstReceivedAmount);
  const tdsDue = tdsOf(gcs, c.tdsRate);
  const tdsHeld = num(c.tdsDeducted);
  const lastReceipt = c.receipts.length ? c.receipts.map((x) => x.receivedAt.getTime()).reduce((a, b) => Math.max(a, b)) : null;

  const agents = c.splits.map((s) => {
    const amount = num(s.amount);
    const tds = num(s.tdsAmount);
    const net = round2(amount - tds);
    const paid = s.status === "PAID" ? net : Math.min(net, round2(s.payments.reduce((t, p) => t + num(p.amount), 0)));
    return {
      name: s.sourcingPartner?.name ?? s.user?.name ?? "Not named",
      role: s.stakeholderRole,
      rate: num(s.sharePercent),
      amount,
      tdsRate: num(s.tdsRate),
      tds,
      net,
      paid: round2(paid),
      pending: round2(Math.max(0, net - paid)),
      status: s.status,
      paidAt: s.paidAt,
      remarks: s.remarks,
    };
  });
  const agentGross = round2(agents.reduce((t, a) => t + a.amount, 0));
  const agentTds = round2(agents.reduce((t, a) => t + a.tds, 0));
  const agentPaid = round2(agents.reduce((t, a) => t + a.paid, 0));
  const agentNet = round2(agents.reduce((t, a) => t + a.net, 0));

  return {
    commissionId: c.id,
    applicationNo: r.applicationNo,
    applicant: r.applicant,
    lender: r.lender,
    product: r.product,
    route: c.corporateDsa ? "Corporate DSA" : "Direct bank",
    corporateDsa: c.corporateDsa,
    sanctioned: r.sanctioned == null ? null : num(r.sanctioned),
    disbursementStatus: disbursementState(r.sanctioned, r.disbursedTotal),
    disbursed: num(r.disbursedAmount),
    disbursedAt: r.disbursedAt,
    bankRate: c.bankRate == null ? null : num(c.bankRate),
    bankAmount: c.bankAmount == null ? null : num(c.bankAmount),
    gcsRate: num(c.grossRate),
    gcsAmount: gcs,
    taxable: gcs,
    gstRate: num(c.gstRate),
    gst,
    tdsRate: num(c.tdsRate),
    tdsExpected: tdsDue,
    netCommission: round2(gcs - tdsDue),
    invoiceTotal: round2(gcs + gst),
    status: c.status,
    commissionReceived: round2(received),
    tdsDeducted: tdsHeld,
    cashReceived: round2(Math.max(0, received - tdsHeld)),
    commissionPending: round2(Math.max(0, gcs - received)),
    commissionReceivedAt: lastReceipt == null ? null : new Date(lastReceipt),
    gstPortalPaidAt: c.gstPortalPaidAt,
    b2bInvoiceAt: c.b2bInvoiceAt,
    gstReceived: round2(gstReceived),
    gstPending: round2(Math.max(0, gst - gstReceived)),
    gstReceivedAt: c.gstReceivedAt,
    agents,
    agentGross,
    agentTds,
    agentNet,
    agentPaid,
    agentPending: round2(agentNet - agentPaid),
    retained: round2(gcs - agentGross),
  };
}

export function reportTotals(rows: ReturnType<typeof reportRow>[]) {
  const sum = (f: (r: ReturnType<typeof reportRow>) => number) => round2(rows.reduce((t, r) => t + f(r), 0));
  return {
    cases: rows.length,
    commissionReceivable: sum((r) => r.gcsAmount),
    commissionReceived: sum((r) => r.commissionReceived),
    commissionPending: sum((r) => r.commissionPending),
    tdsDeductedByPayers: sum((r) => r.tdsDeducted),
    gstReceivable: sum((r) => r.gst),
    gstReceived: sum((r) => r.gstReceived),
    gstPending: sum((r) => r.gstPending),
    agentsPayable: sum((r) => r.agentGross),
    agentTdsHeld: sum((r) => r.agentTds),
    agentsPaid: sum((r) => r.agentPaid),
    agentsPending: sum((r) => r.agentPending),
    // Commission after the agents' shares. GST is the government's money and TDS is a tax credit, so neither is in here.
    netIncome: sum((r) => r.retained),
  };
}
