import { describe, expect, it } from "vitest";
import { parseTypedDate } from "./typed-date";

describe("a date typed by hand", () => {
  it("reads the usual ways of writing it, day first", () => {
    for (const t of ["25/11/1969", "25-11-69", "25.11.1969", "25111969", "25 Nov 1969", "25-November-1969", "1969-11-25"]) expect(parseTypedDate(t, 2026)).toBe("1969-11-25");
    expect(parseTypedDate("3/2/25", 2026)).toBe("2025-02-03");
  });
  it("waits for a whole, real date", () => {
    for (const t of ["25/11", "31/02/2025", "25/13/2025", "abc", "", "1/1/1"]) expect(parseTypedDate(t, 2026)).toBeNull();
  });
});
