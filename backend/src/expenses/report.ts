import type { KpiSheet } from "../marketing-kpi/marketing-kpi";
import type { Head } from "./expenses";

const money = (v: unknown) => {
  const n = Number(String(v ?? "").replace(/[₹,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const add = (into: Record<string, number>, name: string, n: number) => {
  if (n) into[name] = Math.round(((into[name] ?? 0) + n) * 100) / 100;
};

/** The twelve months of the financial year starting in April of this year. */
export const fyMonths = (year: number) => Array.from({ length: 12 }, (_, i) => `${i < 9 ? year : year + 1}-${String(((i + 3) % 12) + 1).padStart(2, "0")}`);

/** A month's marketing spend by expense head; a week typed only at the top counts as not split by head. */
export function marketingByHead(sheet: KpiSheet | null) {
  const out: Record<string, number> = {};
  if (!sheet) return out;
  for (const week of sheet.weekly.columns.filter((c) => c.id !== "notes")) {
    const typed = sheet.sources.rows.filter((h) => sheet.sources.cells[`${h.id}|${week.id}|spend`]?.trim());
    for (const h of typed) add(out, h.label.trim() || "Other", money(sheet.sources.cells[`${h.id}|${week.id}|spend`]));
    if (!typed.length) add(out, "Not split by head", money(sheet.weekly.cells[`spend|${week.id}`]));
  }
  return out;
}

export function officeByHead(heads: Head[]) {
  const out: Record<string, number> = {};
  for (const h of heads) add(out, h.label, money(h.amount));
  return out;
}
