/** Monthly expense sheets: editable heads, an amount against each, and the total worked out from them. */
export type Head = { id: string; label: string; amount: string };
export type Kind = "marketing" | "office";
export type MonthSheet = { marketing: Head[]; office: Head[] };

export const MARKETING_HEADS = ["Facebook Ads", "Instagram Ads", "Google Ads", "Bulk SMS Campaigns", "WhatsApp Marketing", "Other Marketing Activities"];
export const OFFICE_HEADS = [
  "Employee Salaries", "Incentives", "Variable Pay", "Performance Bonuses", "Employee Benefits", "Office Rent",
  "Electricity and Utility Bills", "Internet and Telephone Expenses", "Office Maintenance", "Stationery and Office Supplies",
  "Software Subscriptions", "Travel and Conveyance", "Other Administrative Expenses",
];

export const MAX_HEADS = 60;
const id = () => Math.random().toString(36).slice(2, 10);

export const defaultHeads = (labels: string[]): Head[] => labels.map((label) => ({ id: id(), label, amount: "" }));
export const blankAmounts = (heads: Head[]): Head[] => heads.map((h) => ({ ...h, amount: "" }));

/** Keeps only well-formed heads: a name, and an amount that is a plain non-negative number or empty. */
export function cleanHeads(raw: unknown): Head[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Head[] = [];
  for (const r of raw.slice(0, MAX_HEADS) as Record<string, unknown>[]) {
    const label = typeof r?.label === "string" ? r.label.trim().slice(0, 80) : "";
    const amountText = typeof r?.amount === "string" || typeof r?.amount === "number" ? String(r.amount).replace(/[₹,\s]/g, "") : "";
    const n = Number(amountText);
    const amount = amountText && Number.isFinite(n) && n >= 0 && n < 1e12 ? String(n) : "";
    let hid = typeof r?.id === "string" && /^[\w-]{1,20}$/.test(r.id) ? r.id : id();
    if (seen.has(hid)) hid = id();
    seen.add(hid);
    if (label || amount) out.push({ id: hid, label: label || "Other", amount });
  }
  return out;
}

export const totalOf = (heads: Head[]) => heads.reduce((t, h) => t + (Number(h.amount) || 0), 0);
export const validMonth = (m: unknown): m is string => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
