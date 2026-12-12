/** The words of a search, lower-cased: "Sharma  Mandar" and "mandar sharma" are the same two words. */
export const searchWords = (search: string) => search.toLowerCase().split(/[\s,;]+/).filter(Boolean);

/** True when every word of the search is found somewhere in the text, in any order. An empty search matches everything. */
export function hasAllWords(text: string, search: string): boolean {
  const words = searchWords(search);
  if (!words.length) return true;
  const hay = text.toLowerCase();
  return words.every((w) => hay.includes(w));
}
