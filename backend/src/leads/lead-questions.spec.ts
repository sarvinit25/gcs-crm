import { BadRequestException, NotFoundException } from "@nestjs/common";
import { LeadsService } from "./leads.service";
import { slug } from "./lead-answers";

const admin = { id: "u1", name: "Admin", role: "ADMIN" } as never;

function build(lead: unknown) {
  const upsert = jest.fn(async (a: { create: { key: string; label: string; value: string } }) => a.create);
  const prisma = { lead: { findFirst: jest.fn(async () => lead) }, leadAnswer: { upsert } };
  const svc = new LeadsService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  return { svc, upsert };
}
const lap = { loanProduct: { slug: "loan-against-property", name: "Loan Against Property" }, requirements: [], answers: [] };

describe("questions staff can answer on a lead", () => {
  it("lists the next open questions of the lead's loan, with their choices", async () => {
    const { svc } = build(lap);
    const r = await svc.openQuestions("L1", admin);
    expect(r.loan).toBe("Loan Against Property");
    expect(r.questions.length).toBeGreaterThan(0);
    expect(r.remaining).toBeGreaterThanOrEqual(r.questions.length);
    const choice = r.questions.find((q) => q.kind === "choice");
    expect(choice?.options?.length).toBeGreaterThan(1);
  });
  it("leaves out what is already answered", async () => {
    const first = await build(lap).svc.openQuestions("L1", admin);
    const done = first.questions[0]!;
    const { svc } = build({ ...lap, answers: [{ key: slug(done.label), label: done.label, value: done.options?.[0] ?? "x" }] });
    const r = await svc.openQuestions("L1", admin);
    expect(r.questions.find((q) => q.key === done.key)).toBeUndefined();
  });
  it("has nothing to list when the lead has no loan chosen", async () => {
    const { svc } = build({ loanProduct: null, requirements: [], answers: [] });
    expect(await svc.openQuestions("L1", admin)).toEqual({ loan: null, remaining: 0, questions: [], groups: [] });
  });
  it("saves a valid answer, as the form would, marked as keyed in by staff", async () => {
    const { svc, upsert } = build(lap);
    const q = (await svc.openQuestions("L1", admin)).questions.find((x) => x.kind === "choice")!;
    const out = await svc.saveStaffAnswer("L1", { key: q.key, value: q.options![0]! }, admin);
    expect(out.value).toBe(q.options![0]);
    expect(upsert.mock.calls[0]![0].create).toMatchObject({ leadId: "L1", stage: "staff", label: q.label });
  });
  it("refuses a value that is not one of the choices, and a question that is not on the form", async () => {
    const { svc } = build(lap);
    const q = (await svc.openQuestions("L1", admin)).questions.find((x) => x.kind === "choice")!;
    await expect(svc.saveStaffAnswer("L1", { key: q.key, value: "Purple" }, admin)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.saveStaffAnswer("L1", { key: "nonsense", value: "x" }, admin)).rejects.toBeInstanceOf(BadRequestException);
  });
  it("is not found for a lead the person cannot see", async () => {
    await expect(build(null).svc.openQuestions("L9", admin)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("lists the open questions of every loan the lead asked for, each under its own loan", async () => {
    const { svc } = build({
      loanProduct: { slug: "home-loan", name: "Home Loan" },
      requirements: [{ loanProduct: { slug: "home-loan", name: "Home Loan" } }, { loanProduct: { slug: "education-loan", name: "Education Loan" } }],
      answers: [],
    });
    const r = await svc.openQuestions("L1", admin);
    expect(r.groups.map((g) => g.loan)).toEqual(["Home Loan", "Education Loan"]);
    expect(r.groups[1]!.questions.length).toBeGreaterThan(0);
  });
});
