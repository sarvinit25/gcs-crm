/** The extra figures kept against each particular. Ticked ones are also printed under the particulars on the invoice. */
export const DETAILS: [string, string, "text" | "number" | "date" | "area"][] = [
  ["organisation", "Organisation / company", "text"], ["designation", "Designation", "text"], ["product", "Product", "text"], ["scheme", "Scheme", "text"],
  ["mobile", "Mobile no.", "text"], ["emi", "EMI (₹)", "number"], ["sanction", "Approved / sanction amount (₹)", "number"], ["dsaName", "DSA name", "text"],
  ["branch", "Branch", "text"], ["status", "Status", "text"], ["disburseDate", "Disburse date", "date"], ["roi", "ROI %", "number"],
  ["pfShortfall", "PF short fall (₹)", "number"], ["remarks", "Remarks", "area"],
];

/** "Product: LAP", "Scheme: Banking" for each ticked field that has something in it. */
export function shownDetails(details: Record<string, string> | null | undefined): string[] {
  const ticked = new Set((details?.show ?? "").split(","));
  return DETAILS.filter(([k]) => ticked.has(k) && details?.[k]?.trim()).map(([k, label]) => `${label.replace(/ \(₹\)$/, "")}: ${details![k]}`);
}
