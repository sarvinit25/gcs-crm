/** What the call questionnaire keeps on a lead: answers by question number, and the tables (ITR, co-applicants, other properties, rent, loans). */
export type TableData = { cols: { key: string; label: string }[]; rows: Record<string, string>[] };
export type QuestionnaireData = { v: Record<string, string>; tables: Record<string, TableData> };

const MAX_TABLES = 12;
const MAX_ROWS = 40;
const MAX_COLS = 40;
const text = (x: unknown, max: number) => (typeof x === "string" ? x.trim().slice(0, max) : typeof x === "number" ? String(x) : "");

/** Whatever was sent becomes the safe shape: bounded, strings only. Nothing else is kept. */
export function sanitiseQuestionnaire(raw: unknown): QuestionnaireData {
  const out: QuestionnaireData = { v: {}, tables: {} };
  if (!raw || typeof raw !== "object") return out;
  const { v, tables } = raw as { v?: unknown; tables?: unknown };
  if (v && typeof v === "object") {
    for (const [k, val] of Object.entries(v as Record<string, unknown>).slice(0, 300)) {
      const key = text(k, 24);
      // what a CA or legal customer wants is written out in full
      const value = text(val, key === "2.0b" ? 4000 : 600);
      if (key && value) out.v[key] = value;
    }
  }
  if (tables && typeof tables === "object") {
    for (const [name, t] of Object.entries(tables as Record<string, unknown>).slice(0, MAX_TABLES)) {
      const tt = t as { cols?: unknown; rows?: unknown };
      const cols = (Array.isArray(tt?.cols) ? tt.cols : []).slice(0, MAX_COLS).flatMap((c: { key?: unknown; label?: unknown }) => {
        const key = text(c?.key, 40);
        const label = text(c?.label, 60);
        return key && label ? [{ key, label }] : [];
      });
      const rows = (Array.isArray(tt?.rows) ? tt.rows : []).slice(0, MAX_ROWS).map((r: unknown) => {
        const row: Record<string, string> = {};
        for (const [k, val] of Object.entries((r && typeof r === "object" ? r : {}) as Record<string, unknown>).slice(0, MAX_COLS + 20)) {
          const value = text(val, 300);
          if (value) row[text(k, 40)] = value;
        }
        return row;
      });
      out.tables[text(name, 40)] = { cols, rows };
    }
  }
  return out;
}
