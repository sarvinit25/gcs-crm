/** The extra figures kept against each particular, for the Disb MIS. All are optional text; the Excel turns the numbers into numbers. */
export const DETAIL_KEYS = ["organisation", "designation", "product", "scheme", "mobile", "emi", "sanction", "dsaName", "branch", "status", "disburseDate", "remarks", "roi", "pfShortfall"] as const;
export type DetailKey = (typeof DETAIL_KEYS)[number];
export type LineDetails = Partial<Record<DetailKey, string>>;

export function cleanDetails(raw: unknown): LineDetails | null {
  if (!raw || typeof raw !== "object") return null;
  const out: LineDetails = {};
  for (const k of DETAIL_KEYS) {
    const v = (raw as Record<string, unknown>)[k];
    const t = typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, k === "remarks" ? 4000 : 120) : "";
    if (t) out[k] = t;
  }
  return Object.keys(out).length ? out : null;
}

/** A typed number such as "₹1,38,235" or "7.70%"; null when it is not one. */
export function plainNumber(v: string | undefined): number | null {
  const n = Number((v ?? "").replace(/[₹,%\s]/g, ""));
  return v?.trim() && Number.isFinite(n) ? n : null;
}
