import { OfferImportService } from "./offer-import.service";

const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const file = { buffer: png, originalname: "x.png", size: png.length };

function make(reply: unknown, leads: { id: string; name: string; leadNo: number; phone: string }[] = []) {
  const created: Record<string, unknown>[] = [];
  const prisma = {
    lender: { findMany: async () => [{ id: "L1", name: "IDFC FIRST Bank", shortName: "IDFC", branchAddress: "BKC, Mumbai", branchCity: "Mumbai" }] },
    lead: { findFirst: async ({ where }: { where: { phone: string } }) => leads.find((l) => l.phone === where.phone) ?? null, findMany: async ({ where }: { where: { name: { equals: string } } }) => leads.filter((l) => l.name.toLowerCase() === where.name.equals.toLowerCase()) },
    lenderContact: { findMany: async () => [], create: async ({ data }: { data: Record<string, unknown> }) => void created.push(data) },
  };
  const reader = { readPlain: async () => reply };
  const settings = { get: () => ["Home Loan", "Loan Against Property"] };
  const svc = new OfferImportService(prisma as never, reader as never, {} as never, settings as never, {} as never);
  (svc as unknown as { inputs: () => unknown }).inputs = async () => [{ name: "x", input: {} }];
  return { svc, created };
}

describe("upload flow with a stand-in reader", () => {
  it("card: LAP, address from the lender when not printed, saved on the contact", async () => {
    const { svc, created } = make({ cards: [{ name: "Sandeep Sehrawat", company: "IDFC FIRST Bank", phone: "9820012345", city: "Mumbai", branch: "BKC", product: "LAP" }] });
    const out = await svc.previewCards([file], undefined);
    expect(out.cards[0]).toMatchObject({ lenderId: "L1", address: "BKC, Mumbai", branchAddress: "BKC, Mumbai", products: ["Loan Against Property"] });
    await svc.saveCards(out.cards);
    expect(created[0]).toMatchObject({ segments: ["Loan Against Property"], branch: "BKC", details: { Products: "Loan Against Property", Address: "BKC, Mumbai", "Branch address": "BKC, Mumbai" } });
  });
  it("portal list: repeated phone becomes one person", async () => {
    const rows = [["A", "8108142498", "28326777"], ["A", "8108142498", "28327374"], ["B", "9324675809", "28327943"]].map(([name, phone, id]) => ({ name, phone, product: "ASSET POWER BRE", details: [{ label: "Application ID", value: id }, { label: "Branch", value: "GOREGAON RAC" }] }));
    const out = await make({ leads: rows }).svc.previewLeads([file], undefined);
    expect(out.people).toHaveLength(2);
    expect(out.people[0]!.details.filter((d) => d.label === "Application ID")).toHaveLength(2);
  });
  it("memo with no phone attaches to the one lead of that name", async () => {
    const { svc } = make({ leads: [{ name: "Abhishek Girish Innani", phone: "", amount: 10200000, details: [] }] }, [{ id: "5", name: "ABHISHEK GIRISH INNANI", leadNo: 12, phone: "9820000001" }]);
    const out = await svc.previewLeads([file], undefined);
    expect(out.people[0]).toMatchObject({ phone: "9820000001", existing: { id: "5" }, amount: 10200000 });
  });
});
