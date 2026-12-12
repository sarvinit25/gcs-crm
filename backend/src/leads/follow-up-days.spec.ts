import { dayOf, monthSpan, onDays } from "./follow-up-days";

describe("follow-up days", () => {
  it("counts a day from midnight to midnight in India", () => {
    const [d] = onDays("2026-12-12");
    expect(d!.nextFollowUpAt.gte.toISOString()).toBe("2026-12-11T18:30:00.000Z");
    expect(d!.nextFollowUpAt.lt.toISOString()).toBe("2026-12-12T18:30:00.000Z");
    expect(dayOf(new Date("2026-12-11T20:00:00Z"))).toBe("2026-12-12");
  });

  it("takes several days and rolls a December over", () => {
    expect(onDays("2026-12-12,2027-01-02")).toHaveLength(2);
    expect(monthSpan("2026-12").lt.toISOString()).toBe("2026-12-31T18:30:00.000Z");
  });
});
