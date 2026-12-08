import { sameDayOfYear } from "./notification-extras";

describe("sameDayOfYear", () => {
  it("matches the month and day whatever the year", () => {
    expect(sameDayOfYear(new Date("1990-12-04T00:00:00Z"), { month: 12, day: 4 })).toBe(true);
    expect(sameDayOfYear(new Date("1990-12-05T00:00:00Z"), { month: 12, day: 4 })).toBe(false);
  });
});

import { agoText } from "./notification-extras";

describe("agoText", () => {
  const now = new Date("2026-12-08T10:00:00Z");
  it("says how long ago in plain words", () => {
    expect(agoText(new Date("2026-12-08T09:59:40Z"), now)).toBe("just now");
    expect(agoText(new Date("2026-12-08T09:15:00Z"), now)).toBe("45 min ago");
    expect(agoText(new Date("2026-12-08T05:00:00Z"), now)).toBe("5 h ago");
    expect(agoText(new Date("2026-12-05T10:00:00Z"), now)).toBe("3 d ago");
  });
});
