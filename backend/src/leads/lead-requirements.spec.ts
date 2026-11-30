import { LeadsService } from "./leads.service";
import { readCall, readOthers } from "../voice/voice-payload";
import { acceptRequirements, checkNeeds } from "../voice/call-analysis";

function build(lead = { loanProductId: null as string | null, amount: null as unknown }) {
  const reqs: { id: string; productName: string; amount: number | null; loanProductId: string | null }[] = [];
  const answers = new Map<string, { label: string; value: string }>();
  const prisma = {
    loanProduct: {
      findUnique: jest.fn(async ({ where }: { where: { slug: string } }) => ({ "home-loan": { id: "P1", name: "Home Loan" }, "education-loan": { id: "P2", name: "Education Loan" } } as Record<string, { id: string; name: string }>)[where.slug] ?? null),
    },
    leadRequirement: {
      findUnique: jest.fn(async ({ where }: { where: { leadId_productName: { productName: string } } }) => reqs.find((r) => r.productName === where.leadId_productName.productName) ?? null),
      create: jest.fn(async ({ data }: { data: { productName: string; amount: number | null; loanProductId: string | null } }) => { reqs.push({ id: `R${reqs.length}`, ...data }); }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: { amount: number } }) => { reqs.find((r) => r.id === where.id)!.amount = data.amount; }),
      findMany: jest.fn(async () => reqs),
    },
    lead: { findUnique: jest.fn(async () => lead), update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => Object.assign(lead, data)) },
    leadAnswer: { upsert: jest.fn(async ({ create }: { create: { key: string; label: string; value: string } }) => { answers.set(create.key, create); }) },
  };
  const svc = new LeadsService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  return { svc, reqs, answers, lead, prisma };
}

describe("a lead that asked for several loans", () => {
  it("keeps each loan with its own amount, and the lead's amount is the total", async () => {
    const { svc, reqs, lead } = build();
    await svc.addRequirements("L1", [{ slug: "home-loan", name: "home loan", amount: 19_000_000 }, { slug: "education-loan", name: "education", amount: 2_000_000 }], "ai-telecaller");
    expect(reqs.map((r) => [r.productName, r.amount])).toEqual([["Home Loan", 19_000_000], ["Education Loan", 2_000_000]]);
    expect(lead).toMatchObject({ loanProductId: "P1", amount: 21_000_000 });
  });
  it("writes each loan as its own line in what the customer answered", async () => {
    const { svc, answers } = build();
    await svc.addRequirements("L1", [{ slug: "home-loan", name: "home", amount: 19_000_000 }, { slug: "education-loan", name: "edu", amount: null }], "ai-telecaller");
    expect([...answers.values()].map((a) => `${a.label} = ${a.value}`)).toEqual(["Loan wanted: Home Loan = ₹1,90,00,000", "Loan wanted: Education Loan = Amount not given"]);
  });
  it("never replaces an amount already there, fills a blank one, and moves the lead's amount along when it was the total", async () => {
    const { svc, reqs, lead } = build({ loanProductId: "P1", amount: 5_000_000 });
    await svc.addRequirements("L1", [{ slug: "home-loan", name: "home", amount: 5_000_000 }, { slug: "education-loan", name: "edu", amount: null }], "staff");
    await svc.addRequirements("L1", [{ slug: "home-loan", name: "home", amount: 9_900_000 }, { slug: "education-loan", name: "edu", amount: 1_500_000 }], "ai-telecaller");
    expect(reqs.map((r) => r.amount)).toEqual([5_000_000, 1_500_000]);
    expect(lead.amount).toBe(6_500_000);
  });
});

describe("reading several loans off a call", () => {
  const payload = {
    user_phone_number: "+918928218139",
    duration: 120,
    final_agent_variables: { loan_requirements: [{ loan_type: "Home loan", amount_inr: 19000000 }, { loan_type: "Education loan", amount_inr: 2000000 }] },
    interaction_transcript: [
      { role: "agent", en_text: "Which loan?" },
      { role: "user", en_text: "I need a home loan of 1.9 crore and also an education loan of 20 lakh for my son." },
    ],
  };
  it("takes every loan and its own amount from the agent's list", () => {
    expect(readCall(payload).needs).toEqual([{ slug: "home-loan", name: "Home loan", amount: 19_000_000 }, { slug: "education-loan", name: "Education loan", amount: 2_000_000 }]);
  });
  it("splits a loan type that names two loans, giving the amounts in order", () => {
    const c = readCall({ user_phone_number: "+918928218139", duration: 60, final_agent_variables: { loan_type: "Home loan and education loan", call_summary: "Wants 1.9 crore for a home loan and 20 lakh for an education loan." } });
    expect(c.needs.map((n) => [n.slug, n.amount])).toEqual([["home-loan", 19_000_000], ["education-loan", 2_000_000]]);
  });
  it("still gives one loan for a one-loan call", () => {
    expect(readCall({ user_phone_number: "+918928218139", duration: 60, final_agent_variables: { loan_type: "Loan against property", loan_amount: "50 lakh" } }).needs).toEqual([{ slug: "loan-against-property", name: "Loan against property", amount: 5_000_000 }]);
  });
  it("leaves out an amount the caller never said, and flags it", () => {
    const call = readCall({ ...payload, final_agent_variables: { loan_requirements: [{ loan_type: "Home loan", amount_inr: 19000000 }, { loan_type: "Education loan", amount_inr: 7000000 }] } });
    const r = checkNeeds(call);
    expect(r.needs.map((n) => n.amount)).toEqual([19_000_000, null]);
    expect(r.flags.join(" ")).toMatch(/Education loan/);
  });
  it("accepts a loan from the model only with the caller's own words and an amount the caller said", () => {
    const caller = "I need a home loan of 1.9 crore and also an education loan of 20 lakh for my son.";
    const got = acceptRequirements({ requirements: [{ loan: "home loan", amount: 19000000, evidence: "a home loan of 1.9 crore" }, { loan: "education loan", amount: 9000000, evidence: "an education loan of 20 lakh" }, { loan: "gold loan", amount: 100000, evidence: "gold loan please" }] }, caller);
    expect(got).toEqual([{ slug: "home-loan", name: "home loan", amount: 19_000_000 }, { slug: "education-loan", name: "education loan", amount: null }]);
  });
});


describe("every source records its loan the same way", () => {
  function withLead(lead: { amount: unknown; loanProduct: { slug: string; name: string } | null; requirements: { id: string; productName: string; amount: unknown }[] }) {
    const calls: string[] = [];
    const prisma = {
      lead: { findUnique: jest.fn(async () => lead), update: jest.fn() },
      leadRequirement: {
        findMany: jest.fn(async () => lead.requirements),
        findUnique: jest.fn(async () => null),
        create: jest.fn(async ({ data }: { data: { productName: string } }) => { calls.push(`create ${data.productName}`); lead.requirements.push({ id: "n", productName: data.productName, amount: null }); }),
        update: jest.fn(async ({ data }: { data: { productName?: string; amount?: number | null } }) => { calls.push(`update ${data.productName ?? ""} ${data.amount ?? ""}`.trim()); }),
      },
      loanProduct: { findUnique: jest.fn(async ({ where }: { where: { slug: string } }) => ({ id: "P" + where.slug, name: ({ "home-loan": "Home Loan", "personal-loan": "Personal Loan", "business-loan": "Business Loan" } as Record<string, string>)[where.slug] ?? where.slug })) },
      leadAnswer: { upsert: jest.fn() },
    };
    const svc = new LeadsService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    return { svc, calls, prisma };
  }
  it("gives a lead made by hand its loan as a requirement", async () => {
    const { svc, calls } = withLead({ amount: 5_000_000, loanProduct: { slug: "home-loan", name: "Home Loan" }, requirements: [] });
    await svc.mirrorPrimaryRequirement("L1");
    expect(calls).toEqual(["create Home Loan"]);
  });
  it("moves the only requirement when staff change the lead's loan, instead of adding a second", async () => {
    const { svc, calls } = withLead({ amount: 5_000_000, loanProduct: { slug: "personal-loan", name: "Personal Loan" }, requirements: [{ id: "R1", productName: "Home Loan", amount: 5_000_000 }] });
    await svc.mirrorPrimaryRequirement("L1");
    expect(calls).toEqual(["update Personal Loan 5000000"]);
  });
  it("adds a loan staff chose when the lead already has several, without touching the others", async () => {
    const { svc, calls } = withLead({ amount: 7_000_000, loanProduct: { slug: "business-loan", name: "Business Loan" }, requirements: [{ id: "R1", productName: "Home Loan", amount: 5_000_000 }, { id: "R2", productName: "Education Loan", amount: 2_000_000 }] });
    await svc.mirrorPrimaryRequirement("L1");
    expect(calls).toEqual(["create Business Loan"]);
  });
  it("does nothing for a lead with no loan chosen", async () => {
    const { svc, calls } = withLead({ amount: null, loanProduct: null, requirements: [] });
    await svc.mirrorPrimaryRequirement("L1");
    expect(calls).toEqual([]);
  });
});

describe("a call about more than one person", () => {
  it("reads each other person with their own loans", () => {
    const others = readOthers({ final_agent_variables: { other_clients: [{ full_name: "Suresh Patil", loan_requirements: [{ loan_type: "Home loan", amount_inr: 8000000 }] }, { name: "Suresh Patil" }, { name: "" }] } });
    expect(others).toEqual([{ name: "Suresh Patil", needs: [{ slug: "home-loan", name: "Home loan", amount: 8_000_000 }] }]);
  });
});
