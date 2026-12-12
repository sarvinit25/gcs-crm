import { cleanSheet } from "../marketing-kpi/marketing-kpi";
import { fyMonths, marketingByHead } from "./report";

describe("the yearly expense report", () => {
  it("runs April to March", () => {
    const m = fyMonths(2026);
    expect([m[0], m[8], m[9], m[11]]).toEqual(["2026-04", "2026-12", "2027-01", "2027-03"]);
  });
  it("takes spend from the heads, or from the week's own figure when no head has one", () => {
    const sheet = cleanSheet({
      v: 4,
      weekly: { columns: [{ id: "a", label: "W1" }, { id: "b", label: "W2" }], rows: [{ id: "spend", label: "Spend" }], cells: { "spend|a": "999", "spend|b": "₹2,500" } },
      sources: { columns: [], rows: [{ id: "h", label: "Ads" }], cells: { "h|a|spend": "100" } },
    });
    expect(marketingByHead(sheet)).toEqual({ Ads: 100, "Not split by head": 2500 });
  });
});
