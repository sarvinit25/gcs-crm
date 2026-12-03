import { cleanPrograms, mergePrograms } from "../lender-policies/policy-extras";
import { mergeOffers, similarLenders } from "../lender-offers/offer-extraction";
import { planPolicyMerge } from "./lender-merge";

const policy = (over: object = {}) => ({ minAmount: null, maxAmount: null, minCreditScore: null, foirBands: null, employmentTypes: [] as string[], cities: [] as string[], allIndia: false, programs: null, conditions: null, notes: null, ...over });

describe("merging a duplicate lender's policy", () => {
  const keep = policy({ maxAmount: { toString: () => "75000000" }, foirBands: [{ upTo: null, value: 80 }], programs: [{ name: "Cash Profit" }] });
  const from = policy({ maxAmount: 75000000, minCreditScore: 650, foirBands: [{ upTo: null, value: 100 }], employmentTypes: ["Professional"], programs: [{ name: "CASH PROFIT", maxFoirPct: 100 }, { name: "Low LTV" }], notes: "from the flyer" });

  it("fills blanks, adds programs and reports what differs without replacing it", () => {
    const m = planPolicyMerge(keep, from, new Set(), "Chola", "2026-12-01");
    expect(m.fields.minCreditScore).toBe(650);
    expect(m.fields.foirBands).toBeUndefined();
    expect(m.fields.maxAmount).toBeUndefined();
    expect(m.fields.employmentTypes).toBeUndefined();
    expect((m.fields.programs as { name: string }[]).map((p) => p.name)).toEqual(["Cash Profit", "Low LTV"]);
    expect(m.conflicts).toMatchObject([{ key: "field:foirBands", held: "80%", flyer: "100%" }]);
    expect(m.fields.notes).toContain("Moved from Chola");
  });

  it("takes the other figure only when chosen", () => {
    const m = planPolicyMerge(keep, from, new Set(["field:foirBands"]), "Chola", "2026-12-01");
    expect(m.fields.foirBands).toEqual([{ upTo: null, value: 100 }]);
    expect(m.conflicts).toEqual([]);
  });
});

describe("not creating duplicates", () => {
  it("knows the same program under a slightly different name", () => {
    const r = mergePrograms(cleanPrograms([{ name: "Banking Surrogate Program" }]), cleanPrograms([{ name: "Banking Program", maxAmount: 100000 }]));
    expect(r.programs).toHaveLength(1);
  });

  it("updates the program a person pointed at, without narrowing the whole loan", () => {
    const [p] = mergeOffers([{ scheme: "ABB Method", mergeInto: "Banking Program", productSlug: "home-loan", maxAmount: 100000, minCreditScore: 700, employmentTypes: [], cities: [], documents: [] } as never]).policies;
    expect(p!.programs.map((x) => x.name)).toEqual(["Banking Program"]);
    expect(p!.minCreditScore).toBeNull();
  });

  it("points out lenders that may be the same company", () => {
    const all = ["Cholamandalam", "SBI", "Utkarsh Small Finance Bank", "Axis Bank", "Tata Capital"].map((name, i) => ({ id: String(i), name }));
    expect(similarLenders("Chola", all).map((l) => l.name)).toEqual(["Cholamandalam"]);
    expect(similarLenders("SBI Home Loans", all).map((l) => l.name)).toEqual(["SBI"]);
    expect(similarLenders("Utkarsh", all).map((l) => l.name)).toEqual(["Utkarsh Small Finance Bank"]);
    expect(similarLenders("Kotak Mahindra", all)).toEqual([]);
  });
});
