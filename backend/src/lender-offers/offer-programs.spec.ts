import { cleanPrograms, mergePrograms } from "../lender-policies/policy-extras";
import { bestLender, dropFalseMinimums, mergeIntoPolicy, mergeOffers, normalizeExtraction } from "./offer-extraction";

const slugs = new Set(["home-loan"]);
const read = (offers: object[], contacts: object[] = []) => normalizeExtraction({ kind: "LENDER_OFFER", lenderName: "Jio Credit Ltd.", offers, contacts }, slugs);
const box = (scheme: string, more: object = {}) => ({ scheme, productSlug: "home-loan", productLine: "HL Near Prime", ...more });
const rtr = { title: null, columns: ["RTR (Months)", "Eligibility"], rows: [["12 - 17", "120%"], ["> 48", "160%"]] };

describe("a flyer with several programs", () => {
  it("reads a program's headline amount as its ceiling only", () => {
    const x = dropFalseMinimums(read([
      box("ITR Program", { minAmount: 10000000, maxAmount: 50000000, evidence: { minAmount: "₹1 Crore (with Unaudited ITR)" } }),
      box("RTR Program", { minAmount: 30000000, maxAmount: 30000000 }),
      box("Net Worth", { minAmount: 10000000, maxAmount: 100000000, evidence: { minAmount: "Minimum Net Worth ₹1 Crore" } }),
      box("LAP", { minAmount: 1500000, maxAmount: 30000000, evidence: { minAmount: "₹15 Lakhs to ₹3 Crore" } }),
    ]));
    expect(x.offers.map((o) => o.minAmount)).toEqual([null, null, null, 1500000]);
  });

  it("keeps one program's FOIR, tenure and credit score inside that program", () => {
    const [p] = mergeOffers(read([box("ITR Program", { foirPct: 80 }), box("Rental Income Program", { foirPct: 100, maxTenureMonths: 180 }), box("GST Program", { minCreditScore: 750 })]).offers).policies;
    expect([p!.foirPct, p!.maxTenureMonths, p!.minCreditScore]).toEqual([null, null, null]);
    expect(p!.programs.map((x) => [x.name, x.maxFoirPct, x.maxTenureMonths, x.minCreditScore])).toEqual([
      ["HL Near Prime: ITR Program", 80, null, null],
      ["HL Near Prime: Rental Income Program", 100, 180, null],
      ["HL Near Prime: GST Program", null, null, 750],
    ]);
  });

  it("keeps the lender's table with its own columns and rows", () => {
    const [p] = mergeOffers(read([box("RTR Program", { tables: [rtr] })]).offers).policies;
    expect(p!.programs[0]!.tables).toEqual([rtr]);
  });

  it("separates a title printed in front of a name", () => {
    expect(read([], [{ name: "ASM :- Alok Gupta", phone: "8879522404" }]).contacts[0]).toMatchObject({ name: "Alok Gupta", designation: "ASM" });
  });

  it("finds the lender when a product's name follows it, but not another business", () => {
    const l = [{ id: "1", name: "Jio Credit" }, { id: "2", name: "Tata Capital" }];
    expect(bestLender("Jio Credit Ltd. HL Near Prime", l)?.id).toBe("1");
    expect(bestLender("Tata Capital Housing Finance", l)).toBeNull();
  });
});

describe("a newer flyer", () => {
  const held = cleanPrograms([{ name: "Income Multiplier", maxAmount: 30000000 }, { name: "Gross Receipt Program" }]);
  const flyer = cleanPrograms([{ name: "Income Multiplier Program", maxAmount: 20000000 }, { name: "Gross Receipts Program", maxAmount: 50000000 }]);

  it("matches the same program however it is written and reports what differs", () => {
    const r = mergePrograms(held, flyer);
    expect(r.programs).toHaveLength(2);
    expect(r.added).toEqual([]);
    expect(r.conflicts).toMatchObject([{ program: "Income Multiplier", field: "maxAmount", held: "30000000", flyer: "20000000" }]);
    expect(r.programs[0]!.maxAmount).toBe(30000000);
  });

  it("replaces only what was chosen", () => {
    const key = mergePrograms(held, flyer).conflicts[0]!.key;
    const r = mergePrograms(held, flyer, new Set([key]));
    expect(r.programs[0]!.maxAmount).toBe(20000000);
    expect(r.conflicts).toEqual([]);
    expect(r.updated).toEqual(["Income Multiplier"]);
  });
});

describe("a reading stored before newer fields existed", () => {
  it("is still shown, with the missing figures as not stated", () => {
    const old = { scheme: "RTR", productSlug: "home-loan", maxAmount: 30000000, employmentTypes: [], cities: [], documents: [] } as never;
    const [p] = mergeOffers([old]).policies;
    expect([p!.minAmount, p!.maxAmount, p!.minAge, p!.conditions]).toEqual([null, 30000000, null, {}]);
  });
});

describe("a second flyer on a policy that already has long notes", () => {
  const draft = mergeOffers([{ scheme: "LAP", productSlug: "home-loan", notes: "FOIR 85% up to 3 Cr " + "x".repeat(600), employmentTypes: [], cities: [], documents: [] } as never]).policies[0]!;
  const held = (notes: string) => ({ minAmount: null, maxAmount: null, minRate: null, maxRate: null, minTenureMonths: null, maxTenureMonths: null, rateType: null, processingFee: null, specialScheme: null, employmentTypes: [], cities: [], gstRequired: false, allIndia: false, minCreditScore: null, notes, minAge: null, maxAgeAtMaturity: null, minAnnualTurnover: null, minBusinessVintageMonths: null, hasFoir: false, programs: [], conditions: {} });
  it("still gets the new terms", () => {
    expect(String(mergeIntoPolicy(held("y".repeat(900)), draft, "2026-12-01").fields.notes)).toContain("FOIR 85%");
  });
  it("says so when there is no room left", () => {
    expect(mergeIntoPolicy(held("y".repeat(11900)), draft, "2026-12-01").changes.join()).toContain("NOT ADDED");
  });
});

describe("a third version of a product", () => {
  const same = { productSlug: "home-loan", productLine: "HL Affordable", foirPct: 60, minCreditScore: 650, minAmount: 500000, maxAmount: 3000000, maxTenureMonths: 240, employmentTypes: ["Salaried"], cities: [], documents: [] };
  const draft = mergeOffers([{ ...same, scheme: "ITR Program" }, { ...same, scheme: "Banking Program", minTurnover: 5000000 }] as never).policies[0]!;

  it("keeps its limits in its own programs, not on the whole loan", () => {
    expect([draft.foirPct, draft.minCreditScore, draft.minAmount, draft.maxTenureMonths, draft.minAnnualTurnover]).toEqual([null, null, null, null, null]);
    expect(draft.employmentTypes).toEqual([]);
    expect(draft.maxAmount).toBe(3000000);
    expect(draft.programs[0]).toMatchObject({ name: "HL Affordable: ITR Program", maxFoirPct: 60, minCreditScore: 650, minAmount: 500000, maxTenureMonths: 240, employmentTypes: ["SALARIED"] });
    expect(draft.programs[1]!.conditions).toContain("Minimum turnover");
  });

  it("changes nothing about who qualifies for the versions already held", () => {
    const held = { minAmount: null, maxAmount: 1000000000, minRate: null, maxRate: null, minTenureMonths: 180, maxTenureMonths: 240, rateType: null, processingFee: null, specialScheme: null, employmentTypes: [], cities: [], gstRequired: true, allIndia: true, minCreditScore: 730, notes: null, minAge: null, maxAgeAtMaturity: null, minAnnualTurnover: null, minBusinessVintageMonths: null, hasFoir: false, programs: [], conditions: {} };
    const { fields } = mergeIntoPolicy(held, draft, "2026-12-01");
    expect(Object.keys(fields).sort()).toEqual(["notes", "programs", "specialScheme"]);
  });
});
