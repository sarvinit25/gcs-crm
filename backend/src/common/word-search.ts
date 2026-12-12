/** The words of a search, in no particular order: "Sharma  Mandar" and "mandar sharma" are the same two words. */
export function searchWords(search: string | undefined | null): string[] {
  return [...new Set((search ?? "").split(/[\s,;]+/).map((w) => w.trim()).filter(Boolean))].slice(0, 8);
}

/**
 * One condition per word of the search, to be put in an `AND`: each word must be found in at least one of the fields given for it.
 * The order of the words does not matter and a middle name can be left out. An empty search gives no conditions.
 */
export function wordClauses<T>(search: string | undefined | null, fieldsFor: (word: string) => T[]): { OR: T[] }[] {
  return searchWords(search).map((w) => ({ OR: fieldsFor(w) }));
}
