import { leadSearch, searchWords } from "./lead-search";

describe("lead search", () => {
  it("splits a search into words, ignoring order-irrelevant spacing and commas", () => {
    expect(searchWords("  Sharma,  Mandar ")).toEqual(["Sharma", "Mandar"]);
    expect(searchWords("")).toEqual([]);
    expect(searchWords("a a")).toEqual(["a"]);
  });

  it("asks that every word is found in the name, phone or email, so word order and a missing middle name do not matter", () => {
    const where = leadSearch("Mandar Sharma")!;
    const and = where.AND as { OR: unknown[] }[];
    expect(and).toHaveLength(2);
    expect(and[0]!.OR).toEqual(expect.arrayContaining([{ name: { contains: "Mandar", mode: "insensitive" } }, { phone: { contains: "Mandar" } }]));
    expect(and[1]!.OR).toEqual(expect.arrayContaining([{ name: { contains: "Sharma", mode: "insensitive" } }]));
    // the same words the other way round ask for exactly the same things
    const flipped = (leadSearch("Sharma Mandar")!.AND as { OR: unknown[] }[]).map((c) => JSON.stringify(c)).sort();
    expect((where.AND as { OR: unknown[] }[]).map((c) => JSON.stringify(c)).sort()).toEqual(flipped);
  });

  it("can also look in the channel, and returns nothing to filter on for an empty search", () => {
    const withChannel = (leadSearch("icici", true)!.AND as { OR: unknown[] }[])[0]!.OR;
    expect(withChannel).toContainEqual({ channel: { contains: "icici", mode: "insensitive" } });
    expect(leadSearch("   ")).toBeUndefined();
  });
});
