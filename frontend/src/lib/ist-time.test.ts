import { describe, expect, it } from "vitest";
import { istTime } from "./date";

describe("istTime", () => {
  it("shows a timestamp as a 24-hour India clock time for a time box", () => {
    expect(istTime("2026-12-03T04:55:00.000Z")).toBe("10:25");
    expect(istTime("2026-12-02T18:40:00.000Z")).toBe("00:10");
    expect(istTime(null)).toBe("");
  });
});
