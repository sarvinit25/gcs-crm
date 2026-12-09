import { cleanCards, cleanLeads, matchSegment, mergeSamePhone } from "./offer-import";

describe("offer-import cleaners", () => {
  it("keeps anyone with a name or a phone, so halves can be merged on screen", () => {
    const out = cleanLeads({ leads: [{ name: "Ravi Shah", phone: "98200 12345", amount: 500000 }, { name: "No Phone" }, { phone: "9820012345" }] });
    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({ name: "Ravi Shah", amount: 500000 });
  });
  it("reads cards, lower-cases email, skips nameless cards", () => {
    const out = cleanCards({ cards: [{ name: "Anita Rao", company: "HDFC Bank", email: "Anita@HDFC.com", phone: "9820012345 / 9820054321" }, { company: "X" }] });
    expect(out).toHaveLength(1);
    expect(out[0]!.email).toBe("anita@hdfc.com");
    expect(out[0]!.phone).toBeTruthy();
  });
  it("returns nothing for junk", () => {
    expect(cleanLeads(null)).toEqual([]);
    expect(cleanCards({ cards: "x" })).toEqual([]);
  });
});

describe("card address, branch and product", () => {
  it("keeps address, branch, branch address and product", () => {
    const [c] = cleanCards({ cards: [{ name: "Sandeep S", company: "IDFC FIRST Bank", address: "BKC, Mumbai", branch: "BKC", branchAddress: "G Block", product: "LAP" }] });
    expect(c).toMatchObject({ address: "BKC, Mumbai", branch: "BKC", branchAddress: "G Block", product: "LAP" });
  });
  it("matches LAP to the Loan Against Property segment", () => {
    const segs = ["Business Loan", "Home Loan", "Loan Against Property"];
    expect(matchSegment("LAP", segs)).toBe("Loan Against Property");
    expect(matchSegment("Home Loan", segs)).toBe("Home Loan");
    expect(matchSegment(null, segs)).toBeNull();
  });
  it("merges the same phone on two rows into one person", () => {
    const out = mergeSamePhone([
      { name: "Vikram Kumar", phone: "9323366672", product: "POWER HOME VANILLA BRE", details: [{ label: "Application ID", value: "17000624" }] },
      { name: "Vikram Kumar", phone: "9323366672", product: "POWER HOME VANILLA BRE", details: [{ label: "Application ID", value: "17000727" }] },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]!.details).toHaveLength(2);
  });
});
