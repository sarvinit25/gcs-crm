import type { Prisma } from "@prisma/client";

import { searchWords, wordClauses } from "../common/word-search";

export { searchWords };

/**
 * Matches a lead when EVERY word of the search is found somewhere in the lead's name, phone, email or (optionally) channel.
 * The order of the words does not matter and a middle name can be left out: "Mandar Sharma" finds "Mandar Vijay Sharma", and so does
 * "Sharma Mandar". One word behaves as before.
 */
export function leadSearch(search: string | undefined | null, withChannel = false): Prisma.LeadWhereInput | undefined {
  const AND = wordClauses(search, (w): Prisma.LeadWhereInput[] => [
    { name: { contains: w, mode: "insensitive" } },
    { phone: { contains: w } },
    { email: { contains: w, mode: "insensitive" } },
    ...(withChannel ? [{ channel: { contains: w, mode: "insensitive" } } as Prisma.LeadWhereInput] : []),
  ]);
  return AND.length ? { AND } : undefined;
}
