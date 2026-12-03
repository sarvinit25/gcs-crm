export type FlyerRow = { id: string; fileName: string | null; createdAt: string; products: string[] };

/**
 * The lender's flyers in the order worth looking at beside one policy: those that spoke about this loan type first, and among
 * them the one the policy names as its source. The list arrives newest first, and ties keep that order.
 */
export function rankFlyers<T extends FlyerRow>(rows: T[], product: string | null | undefined, source: string | null | undefined): T[] {
  const score = (r: T) => (product && r.products.includes(product) ? 2 : 0) + (source?.includes(`Flyer reading: ${r.fileName ?? "pasted message"}`) ? 1 : 0);
  return [...rows].sort((a, b) => score(b) - score(a));
}
