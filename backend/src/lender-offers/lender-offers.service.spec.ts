import { LenderOffersService } from "./lender-offers.service";
import type { Extraction } from "./offer-extraction";

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const actor = { id: "u1", name: "Mahesh", email: "m@x.in", role: "ADMIN" } as never;

const manba: Extraction = {
  checks: { readings: 2, input: "text", flags: [] },
  kind: "LENDER_OFFER", summary: "Manba", lenderName: "Manba Finance", lenderType: "NBFC", website: null, address: null, city: null, contacts: [], validTill: null, sheet: {},
  offers: [{ scheme: "Micro LAP", productSlug: "micro-lap", minAmount: 1_000_000, maxAmount: 2_000_000, minRate: 19, maxRate: 20, minTenureMonths: 12, maxTenureMonths: 120, rateType: null, processingFee: null, employmentTypes: [], gstRequired: false, minCreditScore: null, allIndia: null, cities: [], ltv: null, documents: [], charges: null, turnaround: null, notes: null, minAge: null, maxAge: null, minTurnover: null, minVintageMonths: null, foirPct: null, who: null, conditions: {} }],
};

function build(opts: { repeat?: string | null; autoAdd?: boolean; lenders?: { id: string; name: string }[] } = {}) {
  const prisma = {
    loanProduct: { findMany: jest.fn().mockResolvedValue([{ id: "P1", slug: "micro-lap", name: "Micro Loan Against Property" }]) },
    lenderOffer: {
      findFirst: jest.fn().mockResolvedValue(opts.repeat ? { id: opts.repeat } : null),
      create: jest.fn().mockResolvedValue({ id: "NEW" }),
      findUnique: jest.fn().mockResolvedValue({ extracted: manba }),
    },
    lender: { findMany: jest.fn().mockResolvedValue(opts.lenders ?? []) },
  };
  const reader = { read: jest.fn().mockResolvedValue(manba) };
  const storage = { put: jest.fn() };
  const audit = { record: jest.fn() };
  const settings = { get: jest.fn().mockReturnValue(opts.autoAdd ?? true) };
  const service = new LenderOffersService(prisma as never, reader as never, storage as never, {} as never, audit as never, settings as never, { fillFrom: jest.fn().mockResolvedValue({ filled: [], differs: [] }) } as never);
  jest.spyOn(service, "get").mockImplementation(async (id: string) => ({ id }) as never);
  const apply = jest.spyOn(service, "apply").mockResolvedValue({} as never);
  return { service, prisma, reader, apply };
}

describe("the same thing put in twice", () => {
  it("is recognised: not read again, not saved again, and the earlier reading is returned", async () => {
    const { service, reader, prisma } = build({ repeat: "OLD" });
    const out = await service.create([{ originalname: "manba.pdf", size: PDF.length, buffer: PDF }], undefined, actor);
    expect(out).toEqual([{ id: "OLD", duplicate: true }]);
    expect(reader.read).not.toHaveBeenCalled();
    expect(prisma.lenderOffer.create).not.toHaveBeenCalled();
  });

  it("is recognised for pasted text too, whatever the spacing", async () => {
    const { service, reader, prisma } = build({ repeat: "OLD" });
    const out = await service.create([], "  Manba   Finance  micro LAP ", actor);
    expect(out[0]).toMatchObject({ id: "OLD", duplicate: true });
    expect(reader.read).not.toHaveBeenCalled();
    expect(prisma.lenderOffer.create).not.toHaveBeenCalled();
  });

  it("is read and saved when it is new, with its fingerprint kept", async () => {
    const { service, reader, prisma } = build();
    const out = await service.create([], "A brand new message about Manba", actor);
    expect(reader.read).toHaveBeenCalledTimes(1);
    expect(prisma.lenderOffer.create.mock.calls[0]![0].data.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(out[0]).toMatchObject({ id: "NEW", duplicate: false });
  });
});

describe("adding a reading to the lender automatically", () => {
  it("does it when the lender is already in the CRM", async () => {
    const { service, apply } = build({ lenders: [{ id: "L1", name: "Manba Finance" }] });
    await service.create([], "Manba micro LAP flyer text", actor);
    expect(apply).toHaveBeenCalledWith("NEW", { lenderId: "L1" }, actor);
  });

  it("leaves a lender the CRM does not know for a person to review", async () => {
    const { service, apply } = build({ lenders: [{ id: "L2", name: "HDFC Bank" }] });
    await service.create([], "Manba micro LAP flyer text", actor);
    expect(apply).not.toHaveBeenCalled();
  });

  it("waits for review when the reading was a picture, was made once, or has figures to check", async () => {
    for (const checks of [{ readings: 2, input: "image", flags: [] }, { readings: 1, input: "text", flags: [] }, { readings: 2, input: "text", flags: [{ scheme: "A", field: "minRate", label: "Lowest interest rate", reason: "readings-differ" }] }]) {
      const { service, apply, prisma } = build({ lenders: [{ id: "L1", name: "Manba Finance" }] });
      prisma.lenderOffer.findUnique.mockResolvedValue({ extracted: { ...manba, checks } });
      await service.create([], `Manba flyer ${checks.input}${checks.readings}${checks.flags.length}`, actor);
      expect(apply).not.toHaveBeenCalled();
    }
  });

  it("waits for review when the switch in Settings is off", async () => {
    const { service, apply } = build({ autoAdd: false, lenders: [{ id: "L1", name: "Manba Finance" }] });
    await service.create([], "Manba micro LAP flyer text", actor);
    expect(apply).not.toHaveBeenCalled();
  });

  it("never fails the upload if the automatic add goes wrong", async () => {
    const { service, apply } = build({ lenders: [{ id: "L1", name: "Manba Finance" }] });
    apply.mockRejectedValue(new Error("boom"));
    await expect(service.create([], "Manba micro LAP flyer text", actor)).resolves.toHaveLength(1);
  });
});

describe("the flyer shown beside a policy", () => {
  const make = (row: Record<string, unknown>, bytes: () => Promise<Buffer>) => {
    const prisma = { lenderOffer: { findUnique: jest.fn().mockResolvedValue(row) } };
    const storage = { get: jest.fn(bytes) };
    const service = new LenderOffersService(prisma as never, {} as never, storage as never, {} as never, {} as never, {} as never, {} as never);
    return { service, storage };
  };

  it("gives a pasted message as it was typed, without touching file storage", async () => {
    const { service, storage } = make({ id: "o1", fileName: null, mimeType: null, objectKey: null, rawText: "ROI 8.40%" }, async () => Buffer.alloc(0));
    expect(await service.original("o1")).toEqual({ id: "o1", fileName: null, mimeType: null, rawText: "ROI 8.40%", hasFile: false, text: null, images: [] });
    expect(storage.get).not.toHaveBeenCalled();
  });

  it("leaves a picture to be fetched as a file, and never sends out where it is stored", async () => {
    const { service, storage } = make({ id: "o2", fileName: "f.jpg", mimeType: "image/jpeg", objectKey: "secret/key", rawText: null }, async () => Buffer.alloc(0));
    const out = await service.original("o2");
    expect(out).toMatchObject({ hasFile: true, text: null, images: [] });
    expect(out).not.toHaveProperty("objectKey");
    expect(storage.get).not.toHaveBeenCalled();
  });

  it("still offers a Word file for download when it cannot be fetched", async () => {
    const { service } = make({ id: "o3", fileName: "p.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", objectKey: "k", rawText: null }, async () => { throw new Error("bucket down"); });
    expect(await service.original("o3")).toMatchObject({ hasFile: true, text: null, images: [] });
  });
});
