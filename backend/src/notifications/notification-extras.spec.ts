import { sameDayOfYear } from "./notification-extras";

describe("sameDayOfYear", () => {
  it("matches the month and day whatever the year", () => {
    expect(sameDayOfYear(new Date("1990-12-04T00:00:00Z"), { month: 12, day: 4 })).toBe(true);
    expect(sameDayOfYear(new Date("1990-12-05T00:00:00Z"), { month: 12, day: 4 })).toBe(false);
  });
});
