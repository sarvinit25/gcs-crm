import { mirrorPayment, unmirrorPayment } from "./invoice-links";

const paidOn = new Date("2026-11-05");

describe("a payment on an invoice reaches what it bills", () => {
  it("is entered on the commission with its TDS and GST", async () => {
    const update = jest.fn();
    const db = {
      invoiceLine: { findMany: jest.fn(async () => [{ commissionId: "c1", amount: 10_000 }]) },
      commission: { findUnique: jest.fn(async () => ({ id: "c1", status: "CLAIMED", grossAmount: 10_000, receivedAmount: null, gstRate: 18, tdsRate: 2, tdsDeducted: 0, gstReceivedAmount: 0 })), update },
    };
    // total 11,800 less TDS 200 = 11,600 payable; the whole of it arrives
    await mirrorPayment(db as never, { id: "i1", direction: "RAISED", net: 11_600, tdsRate: 2 }, { id: "p1", amount: 11_600, paidOn, reference: "UTR" });
    const data = update.mock.calls[0][0].data;
    expect(data.status).toBe("PAID");
    expect(data.receivedAmount).toBe(10_000);
    expect(data.tdsDeducted).toBe(200);
    expect(data.gstReceivedAmount).toBe(1_800);
    expect(data.receipts.create).toMatchObject({ amount: 10_000, tds: 200, gst: 1_800, invoicePaymentId: "p1" });
  });

  it("pays a person their share less TDS, in the same proportion", async () => {
    const update = jest.fn();
    const db = {
      invoiceLine: { findMany: jest.fn(async () => [{ splitId: "s1", amount: 4_000 }]) },
      commissionSplit: { findUnique: jest.fn(async () => ({ id: "s1", status: "PENDING", amount: 4_000, tdsAmount: 200, payments: [] })), update },
    };
    await mirrorPayment(db as never, { id: "i2", direction: "RECEIVED", net: 3_800, tdsRate: 5 }, { id: "p2", amount: 1_900, paidOn, reference: null });
    const data = update.mock.calls[0][0].data;
    expect(data.status).toBe("PARTIAL");
    expect(data.payments.create).toMatchObject({ amount: 1_900, invoicePaymentId: "p2" });
  });

  it("is taken back with the payment", async () => {
    const commissionUpdate = jest.fn();
    const db = {
      commissionReceipt: { findMany: jest.fn(async () => [{ id: "r1", amount: 10_000, tds: 200, gst: 1_800, commission: { id: "c1", grossAmount: 10_000, receivedAmount: 10_000, tdsDeducted: 200, gstReceivedAmount: 1_800, claimedAt: new Date() } }]), delete: jest.fn() },
      commission: { update: commissionUpdate },
      splitPayment: { findMany: jest.fn(async () => []) },
    };
    await unmirrorPayment(db as never, "p1");
    expect(commissionUpdate.mock.calls[0][0].data).toMatchObject({ receivedAmount: 0, tdsDeducted: 0, gstReceivedAmount: 0, status: "CLAIMED" });
  });
});
