import type { Prisma } from "@prisma/client";

/** The words of a search, in no particular order: "Sharma  Mandar" and "mandar sharma" are the same two words. */
export function searchWords(search: string | undefined | null): string[] {
  return [...new Set((search ?? "").split(/[\s,;]+/).map((w) => w.trim()).filter(Boolean))].slice(0, 8);
}

/**
 * Matches a lead when EVERY word of the search is found somewhere in the lead's name, phone, email or (optionally) channel.
 * The order of the words does not matter and a middle name can be left out: "Mandar Sharma" finds "Mandar Vijay Sharma", and so does
 * "Sharma Mandar". One word behaves as before.
 */
export function leadSearch(search: string | undefined | null, withChannel = false): Prisma.LeadWhereInput | undefined {
  const words = searchWords(search);
  if (!words.length) return undefined;
  return {
    AND: words.map((w) => ({
      OR: [
        { name: { contains: w, mode: "insensitive" as const } },
        { phone: { contains: w } },
        { email: { contains: w, mode: "insensitive" as const } },
        ...(withChannel ? [{ channel: { contains: w, mode: "insensitive" as const } }] : []),
      ],
    })),
  };
}
