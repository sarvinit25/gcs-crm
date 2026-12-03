import { describe, expect, it } from "vitest";
import { retentionBadge } from "./lenders";

const at = (daysLeft: number, hasRecords = false) => retentionBadge({ daysLeft, hasRecords, removesOn: "2026-12-18T06:00:00.000Z" });

describe("days left for an inactive lender", () => {
  it("says how long is left and what happens then", () => {
    expect(at(12).days).toBe("12 days left");
    expect(at(1).days).toBe("1 day left");
    expect(at(0).days).toBe("Due today");
    expect(at(12).note).toMatch(/^Deletes on 18 /);
    expect(at(12, true).note).toMatch(/^Hides on 18 /);
    expect(at(0).note).toBe("Deletes today");
  });
  it("turns amber in the last week and red in the last three days", () => {
    expect(at(15).tone).toContain("sky");
    expect(at(7).tone).toContain("amber");
    expect(at(3).tone).toContain("red");
  });
});
