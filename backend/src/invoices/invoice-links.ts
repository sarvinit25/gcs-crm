// What ties an invoice to the commission it bills: the figures are entered once, and a payment recorded on the invoice
// is carried to the commission (invoices we raise) or to the person's share (bills we receive), and taken back with it.
import { PayoutStatus, type Prisma } from "@prisma/client";

type Db = Prisma.TransactionClient;
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const n = (v: unknown) => Number(v ?? 0);

type Inv = { id: string; direction: string; net: unknown; tdsRate: unknown };
type Pay = { id: string; amount: number; paidOn: Date; reference: string | null };

/** Carries a payment on an invoice to what it bills. */
export async function mirrorPayment(db: Db, inv: Inv, pay: Pay) {
  const net = n(inv.net);
  if (net <= 0) return;
  const f = pay.amount / net;
  if (inv.direction === "RAISED") {
    const lines = await db.invoiceLine.findMany({ where: { invoiceId: inv.id, commissionId: { not: null } } });
    for (const l of lines) {
      const c = await db.commission.findUnique({ where: { id: l.commissionId! } });
      if (!c) continue;
      const gross = n(c.grossAmount);
      const received = c.receivedAmount == null ? (c.status === "PAID" ? gross : 0) : n(c.receivedAmount);
      const credit = Math.min(r2(n(l.amount) * f), r2(gross - received));
      const gstDue = r2((gross * n(c.gstRate)) / 100);
      const gstIn = n(c.gstReceivedAmount);
      const gst = Math.max(0, Math.min(r2((Math.max(credit, 0) * n(c.gstRate)) / 100), r2(gstDue - gstIn)));
      const tds = r2((Math.max(credit, 0) * n(c.tdsRate)) / 100);
      if (credit <= 0 && gst <= 0) continue;
      const total = r2(received + Math.max(credit, 0));
      await db.commission.update({
        where: { id: c.id },
        data: {
          status: total >= gross - 0.01 ? PayoutStatus.PAID : total > 0 ? PayoutStatus.PARTIAL : c.status,
          receivedAmount: total,
          receivedAt: pay.paidOn,
          tdsDeducted: r2(n(c.tdsDeducted) + tds),
          ...(gst > 0 && { gstReceivedAmount: r2(gstIn + gst), gstReceivedAt: pay.paidOn }),
          receipts: { create: { amount: Math.max(credit, 0), tds, gst, receivedAt: pay.paidOn, reference: pay.reference, invoicePaymentId: pay.id } },
        },
      });
    }
    return;
  }
  const t = n(inv.tdsRate) / 100;
  const lines = await db.invoiceLine.findMany({ where: { invoiceId: inv.id, splitId: { not: null } } });
  for (const l of lines) {
    const split = await db.commissionSplit.findUnique({ where: { id: l.splitId! }, include: { payments: true } });
    if (!split) continue;
    const payable = r2(n(split.amount) - n(split.tdsAmount));
    const paid = split.status === PayoutStatus.PAID ? payable : r2(split.payments.reduce((s, p) => s + n(p.amount), 0));
    const amount = Math.min(r2(n(l.amount) * f * (1 - t)), r2(payable - paid));
    if (amount <= 0) continue;
    const settled = paid + amount >= payable - 0.01;
    await db.commissionSplit.update({
      where: { id: split.id },
      data: {
        status: settled ? PayoutStatus.PAID : PayoutStatus.PARTIAL,
        paidAt: settled ? pay.paidOn : null,
        payments: { create: { amount, paidAt: pay.paidOn, reference: pay.reference, invoicePaymentId: pay.id } },
      },
    });
  }
}

/** Takes back what a payment recorded on an invoice had carried over. */
export async function unmirrorPayment(db: Db, paymentId: string) {
  const receipts = await db.commissionReceipt.findMany({ where: { invoicePaymentId: paymentId }, include: { commission: true } });
  for (const r of receipts) {
    const c = r.commission;
    const gross = n(c.grossAmount);
    const left = Math.max(0, r2(n(c.receivedAmount) - n(r.amount)));
    await db.commission.update({
      where: { id: c.id },
      data: {
        receivedAmount: left,
        tdsDeducted: Math.max(0, r2(n(c.tdsDeducted) - n(r.tds))),
        gstReceivedAmount: Math.max(0, r2(n(c.gstReceivedAmount) - n(r.gst))),
        status: left >= gross - 0.01 && left > 0 ? PayoutStatus.PAID : left > 0 ? PayoutStatus.PARTIAL : c.claimedAt ? PayoutStatus.CLAIMED : PayoutStatus.PENDING,
      },
    });
    await db.commissionReceipt.delete({ where: { id: r.id } });
  }
  const payments = await db.splitPayment.findMany({ where: { invoicePaymentId: paymentId } });
  for (const p of payments) {
    await db.splitPayment.delete({ where: { id: p.id } });
    const split = await db.commissionSplit.findUnique({ where: { id: p.splitId }, include: { payments: true } });
    if (!split) continue;
    const payable = r2(n(split.amount) - n(split.tdsAmount));
    const paid = r2(split.payments.reduce((s, x) => s + n(x.amount), 0));
    await db.commissionSplit.update({ where: { id: split.id }, data: { status: paid >= payable - 0.01 && paid > 0 ? PayoutStatus.PAID : paid > 0 ? PayoutStatus.PARTIAL : PayoutStatus.PENDING, ...(paid < payable - 0.01 && { paidAt: null }) } });
  }
}

/** Issuing an invoice is the claim: commissions on it that were only due become claimed, with the invoice number. */
export async function markClaimed(db: Db, invoiceId: string, number: string) {
  const lines = await db.invoiceLine.findMany({ where: { invoiceId, commissionId: { not: null } }, select: { commissionId: true } });
  await db.commission.updateMany({
    where: { id: { in: lines.map((l) => l.commissionId!) }, status: PayoutStatus.PENDING },
    data: { status: PayoutStatus.CLAIMED, claimedAt: new Date(), claimNote: `Invoice ${number}` },
  });
}
