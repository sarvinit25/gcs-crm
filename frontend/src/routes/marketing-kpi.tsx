import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus, RefreshCw, X } from "lucide-react";
import { api } from "../lib/api";
import { PageHeader } from "../components/app-shell";
import { TableSkeleton } from "../components/skeleton";
import { OfficeExpensesPanel } from "./expenses";

type Column = { id: string; label: string; date?: string };
type Table = { columns: Column[]; rows: { id: string; label: string }[]; cells: Record<string, string> };
type Sheet = { weekly: Table; sources: Table };

type Figures = { weekly: Record<string, Record<string, number>>; sources: { name: string; values: Record<string, number> }[] };

/** Puts the CRM's counts into the sheet; rows or columns the team has removed are left out. A source not listed yet gets its own row. */
function withFigures(sheet: Sheet, f: Figures): Sheet {
  const weekly = { ...sheet.weekly.cells };
  for (const [col, values] of Object.entries(f.weekly)) for (const [row, v] of Object.entries(values)) weekly[`${row}|${col}`] = String(v);
  const rows = [...sheet.sources.rows];
  const cells = { ...sheet.sources.cells };
  const counted = ["leads", "applications", "disbursements"];
  for (const r of rows) for (const k of counted) if (f.sources.length) cells[`${r.id}|${k}`] = "0";
  for (const s of f.sources) {
    let row = rows.find((r) => r.label.trim().toLowerCase() === s.name.toLowerCase());
    if (!row) rows.push((row = { id: newId(), label: s.name }));
    for (const k of counted) cells[`${row.id}|${k}`] = String(s.values[k] ?? 0);
  }
  return { weekly: { ...sheet.weekly, cells: weekly }, sources: { ...sheet.sources, rows, cells } };
}

const newId = () => Math.random().toString(36).slice(2, 10);
const num = (v: string | undefined) => {
  const n = Number((v ?? "").replace(/[₹,\s]/g, ""));
  return v?.trim() && Number.isFinite(n) ? n : null;
};

/** Worked out from the rows above, for each column; shows a dash when a figure it needs is missing. */
const CALCULATED: [string, string, string, "money" | "percent"][] = [
  ["Cost per lead (₹)", "spend", "leads", "money"],
  ["Cost per application (₹)", "spend", "applications", "money"],
  ["Cost per sanction (₹)", "spend", "sanctions", "money"],
  ["Cost per disbursement (₹)", "spend", "disbursements", "money"],
];

/** Rows holding rupee amounts: shown with Indian commas (₹1,00,000) once the box is left. */
const MONEY_ROWS = new Set(["disbursedAmount", "spend"]);
const inr = (raw: string) => {
  const n = num(raw);
  return n === null ? raw : `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
};

function Cell({ value, money, label, onChange }: { value: string; money: boolean; label: string; onChange: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  return (
    <input
      value={money && !editing ? inr(value) : value}
      onFocus={() => setEditing(true)}
      onBlur={() => setEditing(false)}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      inputMode={money ? "decimal" : undefined}
      className="w-full px-2 py-2 outline-none focus:bg-sky-50"
    />
  );
}

function work(table: Table, col: string, top: string, bottom: string, kind: "money" | "percent") {
  const a = num(table.cells[`${top}|${col}`]);
  const b = num(table.cells[`${bottom}|${col}`]);
  if (a == null || !b) return "—";
  return kind === "money" ? `₹${(a / b).toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : `${((a / b) * 100).toFixed(1)}%`;
}

function Grid({ title, first, rowWord, columnWord, table, dated, calculated, moneyCols = [], totalCols = [], onChange }: { title: string; first: string; rowWord: string; columnWord: string; table: Table; dated?: boolean; calculated?: boolean; moneyCols?: string[]; totalCols?: string[]; onChange: (t: Table) => void }) {
  const removeRow = (id: string) => window.confirm(`Remove this ${rowWord} and what is typed in it?`) && onChange({ ...table, rows: table.rows.filter((r) => r.id !== id) });
  const removeColumn = (id: string) => window.confirm(`Remove this ${columnWord} and what is typed in it?`) && onChange({ ...table, columns: table.columns.filter((c) => c.id !== id) });
  const setColumn = (id: string, patch: Partial<Column>) => onChange({ ...table, columns: table.columns.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  return (
    <section className="card p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-sm font-bold text-navy">{title}</h2>
        <button className="btn-ghost" onClick={() => onChange({ ...table, rows: [...table.rows, { id: newId(), label: "" }] })}><Plus className="h-4 w-4" /> Add {rowWord}</button>
        <button
          className="btn-ghost"
          onClick={() => {
            const column = { id: newId(), label: dated ? `Week ${table.columns.filter((c) => c.id !== "notes").length + 1}` : "" };
            const notes = table.columns.findIndex((c) => c.id === "notes");
            const columns = [...table.columns];
            columns.splice(notes < 0 ? columns.length : notes, 0, column);
            onChange({ ...table, columns });
          }}
        ><Plus className="h-4 w-4" /> Add {columnWord}</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="bg-bg-light/60">
              <th className="min-w-56 border border-line px-2 py-2 text-left text-[11px] font-bold text-muted uppercase">{first}</th>
              {table.columns.map((c) => (
                <th key={c.id} className="min-w-32 border border-line p-1 align-top">
                  <div className="flex items-center gap-1">
                    <input value={c.label} onChange={(e) => setColumn(c.id, { label: e.target.value })} aria-label="Column name" placeholder="Name" className="w-full bg-transparent px-1 font-bold text-navy outline-none focus:bg-white" />
                    <button onClick={() => removeColumn(c.id)} aria-label={`Remove ${c.label}`} className="text-muted/60 hover:text-red-600"><X className="h-3.5 w-3.5" /></button>
                  </div>
                  {dated && c.id !== "notes" && <input type="date" value={c.date ?? ""} onChange={(e) => setColumn(c.id, { date: e.target.value })} aria-label={`Date for ${c.label}`} className="mt-1 w-full bg-transparent px-1 text-[11px] font-normal text-muted" />}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r) => (
              <tr key={r.id}>
                <td className="border border-line p-1">
                  <div className="flex items-center gap-1">
                    <input value={r.label} onChange={(e) => onChange({ ...table, rows: table.rows.map((x) => (x.id === r.id ? { ...x, label: e.target.value } : x)) })} aria-label="Row name" placeholder={`Type the ${rowWord} name`} className="w-full px-1 py-1 font-semibold text-navy outline-none" />
                    <button onClick={() => removeRow(r.id)} aria-label={`Remove ${r.label}`} className="text-muted/60 hover:text-red-600"><X className="h-3.5 w-3.5" /></button>
                  </div>
                </td>
                {table.columns.map((c) => (
                  <td key={c.id} className="border border-line p-0">
                    <Cell value={table.cells[`${r.id}|${c.id}`] ?? ""} money={(Boolean(calculated) && MONEY_ROWS.has(r.id) && c.id !== "notes") || moneyCols.includes(c.id)} label={`${r.label} ${c.label}`} onChange={(v) => onChange({ ...table, cells: { ...table.cells, [`${r.id}|${c.id}`]: v } })} />
                  </td>
                ))}
              </tr>
            ))}
            {totalCols.length > 0 && (
              <tr className="bg-bg-light font-bold text-navy">
                <td className="border border-line px-2 py-2">Total {title.toLowerCase()}</td>
                {table.columns.map((c) => (
                  <td key={c.id} className="border border-line px-2 py-2">
                    {totalCols.includes(c.id) ? `₹${table.rows.reduce((t, r) => t + (num(table.cells[`${r.id}|${c.id}`]) ?? 0), 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : ""}
                  </td>
                ))}
              </tr>
            )}
            {calculated && CALCULATED.map(([label, top, bottom, kind]) => (
              <tr key={label} className="bg-bg-light/40">
                <td className="border border-line px-2 py-1.5 font-semibold text-muted">{label}</td>
                {table.columns.map((c) => <td key={c.id} className="border border-line px-2 py-1.5 text-muted">{c.id === "notes" ? "" : work(table, c.id, top, bottom, kind)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {!table.rows.length && <p className="py-4 text-center text-[13px] text-muted">Nothing here yet. Press Add {rowWord}.</p>}
      </div>
    </section>
  );
}

function downloadCsv(sheet: Sheet) {
  const lines: string[][] = [];
  for (const [first, t, calc] of [["Metric", sheet.weekly, true], ["Expense head", sheet.sources, false]] as const) {
    lines.push([first, ...t.columns.map((c) => (c.date ? `${c.label} (${c.date})` : c.label))]);
    for (const r of t.rows) lines.push([r.label, ...t.columns.map((c) => { const v = t.cells[`${r.id}|${c.id}`] ?? ""; return (calc && MONEY_ROWS.has(r.id) && c.id !== "notes") || (!calc && c.id === "spend") ? inr(v) : v; })]);
    if (calc) for (const [label, top, bottom, kind] of CALCULATED) lines.push([label, ...t.columns.map((c) => (c.id === "notes" ? "" : work(t, c.id, top, bottom, kind)))]);
    lines.push([]);
  }
  // A leading = + - @ would be run as a formula by Excel.
  const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + lines.map((l) => l.map(cell).join(",")).join("\n")], { type: "text/csv" }));
  a.download = "marketing-sales-kpi.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Weekly marketing and sales figures the team types in. */
export function MarketingKpiPage() {
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["marketing-kpi"], queryFn: () => api<Sheet>("/marketing-kpi"), refetchOnWindowFocus: false });
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (q.data && !dirty) setSheet(q.data);
  }, [q.data, dirty]);
  const save = useMutation({
    mutationFn: (v: Sheet) => api<Sheet>("/marketing-kpi", { method: "PUT", body: JSON.stringify(v) }),
    onSuccess: (data, sent) => {
      queryClient.setQueryData(["marketing-kpi"], data);
      // Anything typed while saving stays on screen, still to be saved.
      setSheet((now) => {
        if (now === sent) setDirty(false);
        return now;
      });
    },
  });
  // Work is saved on its own a moment after the last change, so nothing typed is lost.
  useEffect(() => {
    if (!dirty || !sheet || save.isPending || save.isError) return;
    const t = window.setTimeout(() => save.mutate(sheet), 1500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, sheet, save.isPending]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const change = (next: Sheet) => {
    setSheet(next);
    setDirty(true);
  };

  const fill = useMutation({
    mutationFn: () => api<Figures>("/marketing-kpi/fill", { method: "POST", body: JSON.stringify({ weeks: sheet!.weekly.columns.filter((c) => c.date).map((c) => ({ id: c.id, date: c.date })) }) }),
    onSuccess: (f) => {
      if (sheet) change(withFigures(sheet, f));
    },
  });

  return (
    <>
      <PageHeader
        title="Marketing & sales KPIs"
        subtitle="Weekly figures by metric and lead source"
        actions={
          sheet ? (
            <div className="flex items-center gap-2">
              <button className="btn-ghost" disabled={fill.isPending} onClick={() => fill.mutate()} title="Fills leads, applications, sanctions and disbursements for each dated week"><RefreshCw className="h-4 w-4" /> {fill.isPending ? "Filling…" : "Fill from CRM"}</button>
              <button className="btn-ghost" onClick={() => downloadCsv(sheet)}><Download className="h-4 w-4" /> Download</button>
              <button className="btn-primary" disabled={!dirty || save.isPending} onClick={() => save.mutate(sheet)}>{save.isPending ? "Saving…" : dirty ? "Save" : "Saved"}</button>
            </div>
          ) : undefined
        }
      />
      <div className="space-y-4 px-4 py-4 lg:px-6">
        {save.isError && <p className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(save.error as Error).message}</p>}
        {fill.isError && <p className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(fill.error as Error).message}</p>}
        <p className="text-[12px] text-muted">Put the first day of each week in its date box, then press Fill from CRM (7 days from that date). It overwrites the CRM figures only; marketing spend and notes stay as typed. Check, then Save.</p>
        {q.isError ? <p className="py-12 text-center text-sm text-red-600">{(q.error as Error).message}</p> : !sheet ? <TableSkeleton /> : (
          <>
            <Grid title="Weekly dashboard" first="Metric" rowWord="row" columnWord="week" table={sheet.weekly} dated calculated onChange={(weekly) => change({ ...sheet, weekly })} />
            <Grid title="Marketing expenses" first="Expense head" rowWord="expense head" columnWord="column" moneyCols={["spend"]} totalCols={["spend"]} table={sheet.sources} onChange={(sources) => change({ ...sheet, sources })} />
          </>
        )}
        <OfficeExpensesPanel />
      </div>
    </>
  );
}
