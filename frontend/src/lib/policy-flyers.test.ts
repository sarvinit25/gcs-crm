import { describe, expect, it } from "vitest";
import { rankFlyers } from "./policy-flyers";

const row = (id: string, fileName: string | null, products: string[]) => ({ id, fileName, products, createdAt: "2026-12-01T00:00:00Z" });
const rows = [row("new-other", "car.pdf", ["Car Loan"]), row("newer-home", null, ["Home Loan"]), row("sourced-home", "rates.pdf", ["Home Loan"])];

describe("the flyer shown beside a policy", () => {
  it("puts the one the policy came from first, then others on the same loan type", () => {
    expect(rankFlyers(rows, "Home Loan", "Flyer reading: rates.pdf (2026-11-09)").map((r) => r.id)).toEqual(["sourced-home", "newer-home", "new-other"]);
  });
  it("finds a pasted message by the loan type, newest first", () => {
    expect(rankFlyers(rows, "Home Loan", null).map((r) => r.id)).toEqual(["newer-home", "sourced-home", "new-other"]);
  });
  it("keeps the newest first when nothing matches", () => {
    expect(rankFlyers(rows, "Gold Loan", "Entered by hand").map((r) => r.id)).toEqual(["new-other", "newer-home", "sourced-home"]);
  });
});
