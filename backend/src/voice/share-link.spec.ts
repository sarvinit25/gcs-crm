import { SHARE_DAYS, shareQuery, shareValid } from "./share-link";

describe("shared recording links", () => {
  const now = Date.UTC(2026, 11, 5);
  const parts = () => Object.fromEntries(new URLSearchParams(shareQuery("secret", "call1", now).query));

  it("opens the call it was made for until it expires", () => {
    const { e, s } = parts();
    expect(shareValid("secret", "call1", e, s, now)).toBe(true);
    expect(shareValid("secret", "call1", e, s, now + SHARE_DAYS * 86_400_000)).toBe(false);
  });

  it("refuses another call, a changed expiry, another secret or a missing part", () => {
    const { e, s } = parts();
    expect(shareValid("secret", "call2", e, s, now)).toBe(false);
    expect(shareValid("secret", "call1", String(Number(e) + 60), s, now)).toBe(false);
    expect(shareValid("other", "call1", e, s, now)).toBe(false);
    expect(shareValid("secret", "call1", e, undefined, now)).toBe(false);
  });
});
