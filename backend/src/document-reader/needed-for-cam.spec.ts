import { neededForCam } from "./needed-for-cam";

describe("which documents the AI reads on its own", () => {
  it("takes the papers with CAM figures and leaves the rest", () => {
    expect(neededForCam("Income proof", "ITR computation AY 25-26.pdf")).toBe(true);
    expect(neededForCam("Business proof", "GSTR-3B quarter ending Dec 2023.pdf")).toBe(true);
    expect(neededForCam("Property papers", "Sale agreement.pdf")).toBe(true);
    expect(neededForCam("Property papers", "Society maintenance receipt.pdf")).toBe(false);
    expect(neededForCam("Income proof", "ITR acknowledgement.pdf")).toBe(false);
    expect(neededForCam("Other", "Photo.jpg")).toBe(false);
  });
});
