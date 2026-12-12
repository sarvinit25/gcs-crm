import { LeadsService } from "./leads.service";

const admin = { id: "u1", name: "Admin", role: "ADMIN" } as never;

function build() {
  const findMany = jest.fn().mockResolvedValue([]);
  const prisma = {
    $transaction: jest.fn(async (qs: Promise<unknown>[]) => Promise.all(qs)),
    lead: { findMany, count: jest.fn().mockResolvedValue(0), groupBy: jest.fn().mockResolvedValue([{ loanProductId: "P1", _count: { _all: 4 } }]) },
    leadAnswer: { groupBy: jest.fn().mockResolvedValue([{ value: "Residential flat", _count: { value: 3 } }, { value: "Shop", _count: { value: 2 } }]) },
    loanProduct: { findMany: jest.fn().mockResolvedValue([{ id: "P1", name: "Home Loan" }]) },
  };
  const settings = { get: jest.fn().mockReturnValue(false) };
  const svc = new LeadsService(prisma as never, {} as never, settings as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  return { svc, prisma, findMany };
}
const whereOf = (findMany: jest.Mock) => (findMany.mock.calls[0]![0] as { where: { AND: { OR: unknown[] }[] } }).where;

describe("the leads filter on form answers", () => {
  it("lists the answers people really gave to a question, with how many", async () => {
    const { svc } = build();
    expect(await svc.answerValues("Type of property", admin)).toEqual([{ value: "Residential flat", count: 3 }, { value: "Shop", count: 2 }]);
  });
  it("counts the loan the lead is for as an answer to a type-of-loan question", async () => {
    const { svc } = build();
    const r = await svc.answerValues("Type of loan", admin);
    expect(r).toEqual(expect.arrayContaining([{ value: "Home Loan", count: 4 }]));
  });
  it("finds a lead by the answer, or by the loan it is for when the question is about the type of loan", async () => {
    const { svc, findMany } = build();
    await svc.findAll({ question: "Type of loan", answer: "Home" } as never, admin);
    const or = whereOf(findMany).AND[0]!.OR;
    expect(or).toHaveLength(2);
    expect(JSON.stringify(or)).toContain('"loanProduct":{"name":{"contains":"Home"');
  });
  it("does not add the loan clause for other questions", async () => {
    const { svc, findMany } = build();
    await svc.findAll({ question: "Type of property", answer: "Shop" } as never, admin);
    expect(whereOf(findMany).AND[0]!.OR).toHaveLength(1);
  });
  it("searches every answer, the notes, city, employer and loan for a word, without cancelling the name search", async () => {
    const { svc, findMany } = build();
    await svc.findAll({ anything: "IDFC", search: "Ravi" } as never, admin);
    const where = whereOf(findMany) as unknown as { OR: unknown[]; AND: { OR: unknown[] }[] };
    expect(JSON.stringify(where.AND)).toContain("Ravi"); // the name / phone search is still there, alongside the other filter
    expect(where.AND[0]!.OR.length).toBeGreaterThanOrEqual(6);
    expect(JSON.stringify(where.AND[0])).toContain("IDFC");
  });
});
