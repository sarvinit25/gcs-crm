import { CommissionsService } from "./commissions.service";

const user = { id: "u", role: "ADMIN" } as never;
const base = {
  id: "c1",
  status: "PENDING",
  grossAmount: 10_000,
  receivedAmount: null,
  gstRate: 18,
  tdsRate: 2,
  tdsDeducted: 0,
  gstReceivedAmount: 0,
  disbursement: { application: { seq: 1, createdAt: new Date("2026-10-01") } },
};

function make(commission = base) {
  const update = jest.fn(async (args: { data: Record<string, unknown> }) => ({ ...commission, ...args.data }));
  const prisma = { commission: { findFirst: jest.fn(async () => commission), update } };
  const audit = { recordUpdate: jest.fn(), record: jest.fn() };
  const settings = { applicationNo: () => "GCS-1" };
  return { service: new CommissionsService(prisma as never, audit as never, settings as never), update };
}

describe("commission TDS and GST", () => {
  it("keeps the TDS and the GST of one payment apart from the commission", async () => {
    const { service, update } = make();
    await service.receive("c1", { amount: 10_000, tds: 200, gst: 1_800 }, user);
    const data = update.mock.calls[0][0].data as Record<string, any>;
    expect(data.status).toBe("PAID");
    expect(data.receivedAmount).toBe(10_000);
    expect(data.tdsDeducted).toBe(200);
    expect(data.gstReceivedAmount).toBe(1_800);
    expect(data.receipts.create).toMatchObject({ amount: 10_000, tds: 200, gst: 1_800 });
  });

  it("refuses TDS larger than the payment and GST beyond what is due", async () => {
    const { service } = make();
    await expect(service.receive("c1", { amount: 1_000, tds: 2_000 }, user)).rejects.toThrow("TDS");
    await expect(service.receive("c1", { amount: 1_000, gst: 5_000 }, user)).rejects.toThrow("GST");
  });

  it("records the GST on its own a month later", async () => {
    const { service, update } = make();
    await service.receiveGst("c1", { amount: 1_800, receivedAt: "2026-11-05", portalPaidAt: "2026-11-01", b2bInvoiceAt: "2026-11-02" } as never, user);
    const data = update.mock.calls[0][0].data as Record<string, any>;
    expect(data.gstReceivedAmount).toBe(1_800);
    expect(data.gstPortalPaidAt).toBe("2026-11-01");
    expect(data.receipts.create).toMatchObject({ amount: 0, gst: 1_800 });
    await expect(service.receiveGst("c1", { amount: 9_000 }, user)).rejects.toThrow("GST");
  });
});
