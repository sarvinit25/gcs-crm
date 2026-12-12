import { searchWords, wordClauses } from "./word-search";

describe("word search", () => {
  it("takes the words of a search in any order, ignoring spaces and commas", () => {
    expect(searchWords("  Sharma,  Mandar ")).toEqual(["Sharma", "Mandar"]);
    expect(searchWords(undefined)).toEqual([]);
  });
  it("makes one condition per word, each looking in every field given", () => {
    const clauses = wordClauses("Mandar Sharma", (w) => [{ name: w }, { phone: w }]);
    expect(clauses).toEqual([{ OR: [{ name: "Mandar" }, { phone: "Mandar" }] }, { OR: [{ name: "Sharma" }, { phone: "Sharma" }] }]);
    expect(wordClauses("", (w) => [w])).toEqual([]);
  });
});
