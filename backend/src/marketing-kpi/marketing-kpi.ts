// The weekly marketing and sales sheet: tables whose rows and columns the team adds, renames and removes.

export type KpiColumn = { id: string; label: string; date?: string };
export type KpiRow = { id: string; label: string };
export type KpiTable = { columns: KpiColumn[]; rows: KpiRow[]; cells: Record<string, string> };
export type KpiSheet = { v: 4; weekly: KpiTable; sources: KpiTable };

const METRICS: [string, string][] = [
  ["leads", "Total leads"], ["applications", "Applications"],
  ["sanctions", "Sanctions"], ["disbursements", "Disbursements"], ["disbursedAmount", "Disbursed amount (₹)"], ["spend", "Marketing spend (₹)"],
];

export const DEFAULT_SHEET: KpiSheet = {
  v: 4,
  weekly: {
    columns: [1, 2, 3, 4, 5].map((n) => ({ id: `w${n}`, label: `Week ${n}` })).concat({ id: "notes", label: "Notes" }),
    rows: METRICS.map(([id, label]) => ({ id, label })),
    cells: {},
  },
  // Marketing expenses: for each head and week, a figure against each row of the weekly table. Cells are "head|week|row".
  sources: {
    columns: [1, 2, 3, 4, 5].map((n) => ({ id: `w${n}`, label: `Week ${n}` })),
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
  const cells = Object.fromEntries(Object.entries(t.cells ?? {}).filter(([k, v]) => keys.has(k) && text(v, 2000)).map(([k, v]) => [k, text(v, 2000)]));
  return { columns, rows, cells };
}

/** Sheets saved with one spend figure for each head have it split equally across the weeks. */
function spendByWeek(raw: Partial<KpiTable> | undefined, weeks: KpiColumn[]) {
  if (!raw?.columns?.some((c) => c?.id === "spend") || !weeks.length) return raw;
  const cells: Record<string, string> = {};
  for (const r of raw.rows ?? []) {
    const n = Number(String(raw.cells?.[`${r.id}|spend`] ?? "").replace(/[₹,\s]/g, ""));
    if (n) for (const w of weeks) cells[`${r.id}|${w.id}`] = String(Math.round((n / weeks.length) * 100) / 100);
  }
  return { ...raw, cells };
}

/** What is saved is always well formed; values of removed rows and columns are dropped. */
export function cleanSheet(raw: unknown): KpiSheet {
  const s = (raw ?? {}) as Partial<KpiSheet>;
  const weekly = cleanTable(s.weekly, DEFAULT_SHEET.weekly);
  const weeks = weekly.columns.filter((c) => c.id !== "notes");
  const old = spendByWeek(s.sources, weeks) ?? DEFAULT_SHEET.sources;
  const { rows } = cleanTable({ ...old, columns: weeks, cells: {} }, DEFAULT_SHEET.sources);
  const keys = new Set(rows.flatMap((h) => weeks.flatMap((w) => weekly.rows.map((m) => `${h.id}|${w.id}|${m.id}`))));
  // A figure saved without saying what it is was that week's spend.
  const cells = Object.fromEntries(
    Object.entries(old.cells ?? {})
      .map(([k, v]) => [k.split("|").length === 2 ? `${k}|spend` : k, text(v, 40)] as const)
      .filter(([k, v]) => v && keys.has(k)),
  );
  return { v: 4, weekly, sources: { columns: weeks, rows, cells } };
}
