// The weekly marketing and sales sheet: tables whose rows and columns the team adds, renames and removes.

export type KpiColumn = { id: string; label: string; date?: string };
export type KpiRow = { id: string; label: string };
export type KpiTable = { columns: KpiColumn[]; rows: KpiRow[]; cells: Record<string, string> };
export type KpiSheet = { weekly: KpiTable; sources: KpiTable };

const METRICS: [string, string][] = [
  ["leads", "Total leads"], ["applications", "Applications"],
  ["sanctions", "Sanctions"], ["disbursements", "Disbursements"], ["disbursedAmount", "Disbursed amount (₹)"], ["spend", "Marketing spend (₹)"],
];

export const DEFAULT_SHEET: KpiSheet = {
  weekly: {
    columns: [1, 2, 3, 4, 5, 6].map((n) => ({ id: `w${n}`, label: `Week ${n}` })).concat({ id: "notes", label: "Notes" }),
    rows: METRICS.map(([id, label]) => ({ id, label })),
    cells: {},
  },
  // Marketing expenses by head (a lead source is usually its own head). The team renames, adds and removes them.
  sources: {
    columns: [["leads", "Leads"], ["applications", "Applications"], ["disbursements", "Disbursements"], ["spend", "Spend (₹)"]].map(([id, label]) => ({ id: id!, label: label! })),
    rows: ["Facebook Ads", "Instagram Ads", "Google Ads", "Bulk SMS Campaigns", "WhatsApp Marketing", "Other Marketing Activities"].map((label, i) => ({ id: `h${i + 1}`, label })),
    cells: {},
  },
};

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

function cleanTable(raw: unknown, fallback: KpiTable): KpiTable {
  const t = raw as Partial<KpiTable> | null | undefined;
  if (!t || !Array.isArray(t.columns) || !Array.isArray(t.rows)) return fallback;
  const columns = t.columns.slice(0, 60).filter((c) => c && text(c.id, 40)).map((c) => ({ id: text(c.id, 40), label: text(c.label, 60), ...(/^\d{4}-\d{2}-\d{2}$/.test(c.date ?? "") ? { date: c.date } : {}) }));
  const rows = t.rows.slice(0, 100).filter((r) => r && text(r.id, 40)).map((r) => ({ id: text(r.id, 40), label: text(r.label, 80) }));
  const keys = new Set(rows.flatMap((r) => columns.map((c) => `${r.id}|${c.id}`)));
  const cells = Object.fromEntries(Object.entries(t.cells ?? {}).filter(([k, v]) => keys.has(k) && text(v, 300)).map(([k, v]) => [k, text(v, 300)]));
  return { columns, rows, cells };
}

/** What is saved is always well formed; values of removed rows and columns are dropped. */
export function cleanSheet(raw: unknown): KpiSheet {
  const s = (raw ?? {}) as Partial<KpiSheet>;
  return { weekly: cleanTable(s.weekly, DEFAULT_SHEET.weekly), sources: cleanTable(s.sources, DEFAULT_SHEET.sources) };
}
