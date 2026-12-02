import { describe, expect, it } from "vitest";
import { leaveDayCount } from "./leave-panel";

describe("counting the days of a leave", () => {
  it("counts every day, both ends included, without Sundays", () => {
    expect(leaveDayCount("2026-12-04", "2026-12-04")).toBe(1);
    expect(leaveDayCount("2026-12-04", "2026-12-08")).toBe(4); // the 6th is a Sunday
    expect(leaveDayCount("2026-12-06", "2026-12-06")).toBe(0);
  });
  it("is zero when a date is missing or the order is wrong", () => {
    expect(leaveDayCount("", "2026-12-04")).toBe(0);
    expect(leaveDayCount("2026-12-08", "2026-12-04")).toBe(0);
  });
});
