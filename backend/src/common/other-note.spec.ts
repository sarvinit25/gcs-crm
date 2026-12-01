import { otherNote } from "./other-note";

describe("what is typed for Other in a fixed list", () => {
  it("is kept with Other, cleared with anything else, and left alone when the list is not being changed", () => {
    expect(otherNote("OTHER", "  Farmer ")).toBe("Farmer");
    expect(otherNote("Other", "Rent receipt")).toBe("Rent receipt");
    expect(otherNote("OTHER", "")).toBeNull();
    expect(otherNote("OTHER", undefined)).toBeUndefined();
    expect(otherNote("SALARIED", "Farmer")).toBeNull();
    expect(otherNote(undefined, "Farmer")).toBeUndefined();
  });
});
