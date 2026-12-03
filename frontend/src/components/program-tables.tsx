import { Plus, Trash2 } from "lucide-react";

/** A table as the lender printed it: their own column headings and rows. */
export type ProgramTable = { title: string | null; columns: string[]; rows: string[][] };

/** Shows a program's tables. With `onChange` every heading and cell can be corrected, and rows added or removed. */
export function ProgramTables({ value, onChange }: { value: ProgramTable[]; onChange?: (v: ProgramTable[]) => void }) {
  if (!value.length) return null;
  const set = (i: number, next: Partial<ProgramTable>) => onChange?.(value.map((t, j) => (j === i ? { ...t, ...next } : t)));
  return (
    <div className="space-y-2">
      {value.map((t, i) => (
        <div key={i} className="overflow-x-auto rounded-md border border-line bg-white">
          {t.title && <p className="border-b border-line px-2.5 py-1.5 text-[12px] font-bold text-navy">{t.title}</p>}
          <table className="w-full text-[12px]">
            <thead>
              <tr className="bg-bg-light">
                {t.columns.map((c, ci) => (
                  <th key={ci} className="px-2 py-1.5 text-left font-bold text-navy">
                    {onChange ? <input className="field font-bold" aria-label={`Column ${ci + 1} heading`} maxLength={80} value={c} onChange={(e) => set(i, { columns: t.columns.map((x, j) => (j === ci ? e.target.value : x)) })} /> : c}
                  </th>
                ))}
                {onChange && <th className="w-8" />}
              </tr>
            </thead>
            <tbody>
              {t.rows.map((r, ri) => (
                <tr key={ri} className="border-t border-line">
                  {t.columns.map((c, ci) => (
                    <td key={ci} className="px-2 py-1.5">
                      {onChange ? <input className="field" aria-label={`${c || `Column ${ci + 1}`}, row ${ri + 1}`} maxLength={160} value={r[ci] ?? ""} onChange={(e) => set(i, { rows: t.rows.map((x, j) => (j === ri ? t.columns.map((_, k) => (k === ci ? e.target.value : (x[k] ?? ""))) : x)) })} /> : r[ci]}
                    </td>
                  ))}
                  {onChange && (
                    <td><button type="button" className="rounded p-1 text-muted hover:text-red-600" aria-label={`Remove row ${ri + 1}`} onClick={() => set(i, { rows: t.rows.filter((_, j) => j !== ri) })}><Trash2 className="h-3.5 w-3.5" /></button></td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {onChange && t.rows.length < 40 && <button type="button" className="btn-ghost text-[12px]" onClick={() => set(i, { rows: [...t.rows, t.columns.map(() => "")] })}><Plus className="h-3.5 w-3.5" /> Add a row</button>}
        </div>
      ))}
    </div>
  );
}
