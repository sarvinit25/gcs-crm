import { cleanHeads, totalOf, validMonth, blankAmounts } from "./expenses";

describe("expense heads", () => {
  it("cleans names and amounts, and totals them", () => {
    const h = cleanHeads([{ id: "a", label: " Google Ads ", amount: "₹1,00,000" }, { label: "Rent", amount: 25000.5 }, { label: "Bad", amount: "-5" }, { label: "", amount: "" }, "x"]);
    expect(h.map((x) => [x.label, x.amount])).toEqual([["Google Ads", "100000"], ["Rent", "25000.5"], ["Bad", ""]]);
    expect(totalOf(h)).toBe(125000.5);
  });
  it("gives repeated ids new ones, and blanks amounts for a new month", () => {
    const h = cleanHeads([{ id: "a", label: "X", amount: "1" }, { id: "a", label: "Y", amount: "2" }]);
    expect(new Set(h.map((x) => x.id)).size).toBe(2);
    expect(blankAmounts(h).every((x) => x.amount === "")).toBe(true);
  });
  it("checks months", () => {
    expect(validMonth("2026-12")).toBe(true);
    expect(validMonth("2026-13")).toBe(false);
    expect(validMonth("12-2026")).toBe(false);
  });
});
