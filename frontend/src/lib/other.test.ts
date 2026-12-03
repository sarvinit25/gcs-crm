import { describe, expect, it } from "vitest";
import { closestOption } from "./other";
describe("closestOption", () => {
  it("finds the listed choice an older or longer answer stands for", () => {
    expect(closestOption("Residential (flat / house)", ["Residential", "Commercial", "Industrial", "Other"])).toBe("Residential");
    expect(closestOption("Residential (flat / house)", ["Residential (flat or house)", "Commercial (shop or office)"])).toBe("Residential (flat or house)");
    expect(closestOption("Something else", ["Residential", "Other"])).toBeNull();
  });
});
