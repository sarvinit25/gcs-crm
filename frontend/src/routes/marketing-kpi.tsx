import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus, RefreshCw, X } from "lucide-react";
import { api } from "../lib/api";
import { PageHeader } from "../components/app-shell";
import { TableSkeleton } from "../components/skeleton";
import { Budget, monthName, thisMonth, useExpenseMonth } from "./expenses";

type Column = { id: string; label: string; date?: string };
type Table = { columns: Column[]; rows: { id: string; label: string }[]; cells: Record<string, string> };
type Sheet = { v?: number; weekly: Table; sources: Table };

type Figures = { weekly: Record<string, Record<string, number>> };

/** Puts the CRM's counts into the weekly table; rows the team has removed are left out. */
function withFigures(sheet: Sheet, f: Figures): Sheet {
  const cells = { ...sheet.weekly.cells };
  for (const [col, values] of Object.entries(f.weekly)) for (const [row, v] of Object.entries(values)) cells[`${row}|${col}`] = String(v);
  return { ...sheet, weekly: { ...sheet.weekly, cells } };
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

const weekColumns = (t: Table) => t.columns.filter((c) => c.id !== "notes");
const amount = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const sum = (values: (string | undefined)[]) => {
  const found = values.map(num).filter((n): n is number => n !== null);
  return found.length ? found.reduce((t, n) => t + n, 0) : null;
};
const share = (total: number, weeks: number) => String(Math.round((total / weeks) * 100) / 100);

/** One metric for one week, all expense heads together; null when nothing is typed for it. */
const fromHeads = (sources: Table, week: string, metric: string) => sum(sources.rows.map((h) => sources.cells[`${h.id}|${week}|${metric}`]));

/** The weekly table as shown: whatever is typed under marketing expenses is added up into it. */
function linked(sheet: Sheet): Table {
  const cells = { ...sheet.weekly.cells };
  for (const w of weekColumns(sheet.weekly)) {
    for (const m of sheet.weekly.rows) {
      const total = fromHeads(sheet.sources, w.id, m.id);
      if (total !== null) cells[`${m.id}|${w.id}`] = String(total);
    }
  }
  return { ...sheet.weekly, cells };
}

/** A weekly row added up over all the weeks. */
const rowTotal = (t: Table, row: string) => sum(weekColumns(t).map((c) => t.cells[`${row}|${c.id}`]));

function work(a: number | null, b: number | null, kind: "money" | "percent") {
  if (a == null || !b) return "—";
  return kind === "money" ? `₹${(a / b).toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : `${((a / b) * 100).toFixed(1)}%`;
}

function Grid({ title, first, rowWord, columnWord, table, dated, calculated, moneyCols = [], locked, office, officeLabel, onChange }: { title: string; first: string; rowWord: string; columnWord: string; table: Table; dated?: boolean; calculated?: boolean; moneyCols?: string[]; locked?: { has: (row: string, col: string) => boolean; values: Table }; office?: number; officeLabel?: string; onChange: (t: Table) => void }) {
  const shown = locked?.values ?? table;
  const weeks = weekColumns(table).length;
  // The Total column sits after the last week, before Notes.
  const columns: (Column | null)[] = [...table.columns];
  if (calculated) {
    const notes = table.columns.findIndex((c) => c.id === "notes");
    columns.splice(notes < 0 ? columns.length : notes, 0, null);
  }
  const worked = (col: Column | null, top: string, bottom: string, kind: "money" | "percent") => {
    if (col?.id === "notes") return "";
    return col ? work(num(shown.cells[`${top}|${col.id}`]), num(shown.cells[`${bottom}|${col.id}`]), kind) : work(rowTotal(shown, top), rowTotal(shown, bottom), kind);
  };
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
              {columns.map((c) => !c ? <th key="total" className="min-w-32 border border-line bg-bg-light px-2 py-2 text-left align-top font-bold text-navy">Total</th> : (
                <th key={c.id} className={`${c.id === "notes" ? "min-w-96" : "min-w-32"} border border-line p-1 align-top`}>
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
                {columns.map((c) => !c ? (
                  <td key="total" className="border border-line bg-bg-light px-2 py-2 font-bold text-navy">
                    {(() => { const t = rowTotal(shown, r.id); return t === null ? "—" : `${MONEY_ROWS.has(r.id) ? "₹" : ""}${amount(t)}`; })()}
                  </td>
                ) : locked?.has(r.id, c.id) ? (
                  <td key={c.id} className="border border-line bg-bg-light/40 px-2 py-2" title="Added up from marketing expenses below">{MONEY_ROWS.has(r.id) ? inr(shown.cells[`${r.id}|${c.id}`] ?? "") : amount(num(shown.cells[`${r.id}|${c.id}`]) ?? 0)}</td>
                ) : (
                  <td key={c.id} className="border border-line p-0 align-top">
                    {c.id === "notes" ? (
                      // Grows with what is typed, so the whole note can be read.
                      <textarea rows={1} maxLength={2000} value={table.cells[`${r.id}|${c.id}`] ?? ""} onChange={(e) => onChange({ ...table, cells: { ...table.cells, [`${r.id}|${c.id}`]: e.target.value } })} aria-label={`${r.label} ${c.label}`} className="block field-sizing-content min-h-9 w-full resize-none px-2 py-2 break-words outline-none focus:bg-sky-50" />
                    ) : <Cell value={table.cells[`${r.id}|${c.id}`] ?? ""} money={(Boolean(calculated) && MONEY_ROWS.has(r.id) && c.id !== "notes") || moneyCols.includes(c.id)} label={`${r.label} ${c.label}`} onChange={(v) => onChange({ ...table, cells: { ...table.cells, [`${r.id}|${c.id}`]: v } })} />}
                  </td>
                ))}
              </tr>
            ))}
            {office !== undefined && (
              <tr className="bg-bg-light/40">
                <td className="border border-line px-2 py-1.5 font-semibold text-muted">{officeLabel}</td>
                {columns.map((c) => <td key={c?.id ?? "total"} className="border border-line px-2 py-1.5 text-muted">{c?.id === "notes" ? "" : !office || !weeks ? "—" : `₹${amount(c ? Number(share(office, weeks)) : office)}`}</td>)}
              </tr>
            )}
            {calculated && CALCULATED.map(([label, top, bottom, kind]) => (
              <tr key={label} className="bg-bg-light/40">
                <td className="border border-line px-2 py-1.5 font-semibold text-muted">{label}</td>
                {columns.map((c) => <td key={c?.id ?? "total"} className="border border-line px-2 py-1.5 text-muted">{worked(c, top, bottom, kind)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {!table.rows.length && <p className="py-4 text-center text-[13px] text-muted">Nothing here yet. Press Add {rowWord}.</p>}
      </div>
    </section>
  );
}

/** Marketing expenses for one week at a time: heads down the side, the weekly table's metrics across. */
function Expenses({ sheet, onChange }: { sheet: Sheet; onChange: (t: Table) => void }) {
  const { sources } = sheet;
  const weeks = weekColumns(sheet.weekly);
  const metrics = sheet.weekly.rows;
  const [picked, setPicked] = useState("");
  const week = weeks.find((w) => w.id === picked) ?? weeks[0];
  const shown = (metric: string, n: number | null) => (n === null ? "—" : `${MONEY_ROWS.has(metric) ? "₹" : ""}${amount(n)}`);
  return (
    <section className="card p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-sm font-bold text-navy">Marketing expenses</h2>
        <button className="btn-ghost" onClick={() => onChange({ ...sources, rows: [...sources.rows, { id: newId(), label: "" }] })}><Plus className="h-4 w-4" /> Add expense head</button>
      </div>
      <div className="mb-3 flex flex-wrap gap-1">
        {weeks.map((w) => <button key={w.id} onClick={() => setPicked(w.id)} aria-pressed={w.id === week?.id} className={w.id === week?.id ? "btn-primary" : "btn-ghost"}>{w.label || "Week"}</button>)}
      </div>
      {!week ? <p className="py-4 text-center text-[13px] text-muted">Add a week in the table above first.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="bg-bg-light/60">
                <th className="min-w-56 border border-line px-2 py-2 text-left text-[11px] font-bold text-muted uppercase">Expense head · {week.label}</th>
                {metrics.map((m) => <th key={m.id} className="min-w-32 border border-line px-2 py-2 text-left font-bold text-navy">{m.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {sources.rows.map((h) => (
                <tr key={h.id}>
                  <td className="border border-line p-1">
                    <div className="flex items-center gap-1">
                      <input value={h.label} onChange={(e) => onChange({ ...sources, rows: sources.rows.map((x) => (x.id === h.id ? { ...x, label: e.target.value } : x)) })} aria-label="Row name" placeholder="Type the expense head name" className="w-full px-1 py-1 font-semibold text-navy outline-none" />
                      <button onClick={() => window.confirm("Remove this expense head and what is typed in it, in every week?") && onChange({ ...sources, rows: sources.rows.filter((r) => r.id !== h.id) })} aria-label={`Remove ${h.label}`} className="text-muted/60 hover:text-red-600"><X className="h-3.5 w-3.5" /></button>
                    </div>
                  </td>
                  {metrics.map((m) => {
                    const key = `${h.id}|${week.id}|${m.id}`;
                    return (
                      <td key={m.id} className="border border-line p-0">
                        <Cell key={key} value={sources.cells[key] ?? ""} money={MONEY_ROWS.has(m.id)} label={`${h.label} ${week.label} ${m.label}`} onChange={(v) => onChange({ ...sources, cells: { ...sources.cells, [key]: v } })} />
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr className="bg-bg-light font-bold text-navy">
                <td className="border border-line px-2 py-2">Total {week.label}</td>
                {metrics.map((m) => <td key={m.id} className="border border-line px-2 py-2">{shown(m.id, fromHeads(sources, week.id, m.id))}</td>)}
              </tr>
              <tr className="bg-bg-light/40 font-semibold text-muted">
                <td className="border border-line px-2 py-2">Total all weeks</td>
                {metrics.map((m) => <td key={m.id} className="border border-line px-2 py-2">{shown(m.id, sum(weeks.map((w) => String(fromHeads(sources, w.id, m.id) ?? ""))))}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function downloadCsv(sheet: Sheet, name: string, office?: number) {
  const lines: string[][] = [];
  const weekly = linked(sheet);
  const weeks = weekColumns(weekly);
  const money = (n: number | null) => (n === null ? "—" : `₹${amount(n)}`);
  lines.push(["Metric", ...weeks.map((c) => (c.date ? `${c.label} (${c.date})` : c.label)), "Total", "Notes"]);
  for (const r of weekly.rows) {
    const total = rowTotal(weekly, r.id);
    const values = weeks.map((c) => { const v = weekly.cells[`${r.id}|${c.id}`] ?? ""; return MONEY_ROWS.has(r.id) ? inr(v) : v; });
    lines.push([r.label, ...values, MONEY_ROWS.has(r.id) ? money(total) : total === null ? "—" : amount(total), weekly.cells[`${r.id}|notes`] ?? ""]);
  }
  if (office) lines.push(["Office expenses (₹)", ...weeks.map(() => money(Number(share(office, weeks.length || 1)))), money(office)]);
  for (const [label, top, bottom, kind] of CALCULATED) {
    lines.push([label, ...weeks.map((c) => work(num(weekly.cells[`${top}|${c.id}`]), num(weekly.cells[`${bottom}|${c.id}`]), kind)), work(rowTotal(weekly, top), rowTotal(weekly, bottom), kind)]);
  }
  lines.push([]);
  for (const w of weeks) {
    lines.push([`Expense head (${w.label})`, ...sheet.weekly.rows.map((m) => m.label)]);
    for (const h of sheet.sources.rows) lines.push([h.label, ...sheet.weekly.rows.map((m) => { const v = sheet.sources.cells[`${h.id}|${w.id}|${m.id}`] ?? ""; return MONEY_ROWS.has(m.id) ? inr(v) : v; })]);
    lines.push([]);
  }
  // A leading = + - @ would be run as a formula by Excel.
  const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + lines.map((l) => l.map(cell).join(",")).join("\n")], { type: "text/csv" }));
  a.download = `marketing-sales-kpi-${name}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Weekly marketing and sales figures the team types in, one sheet for each month. */
export function MarketingKpiPage() {
  const [month, setMonth] = useState(thisMonth());
  return <KpiMonth key={month} month={month} setMonth={setMonth} />;
}

function KpiMonth({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["marketing-kpi", month], queryFn: () => api<Sheet>(`/marketing-kpi?month=${month}`), refetchOnWindowFocus: false });
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [dirty, setDirty] = useState(false);
  // Only the Super Admin is sent office expenses; for everyone else the row is left out.
  const expenses = useExpenseMonth(month).data;
  const heads = expenses?.office;
  const office = heads?.reduce((t, h) => t + (num(h.amount) ?? 0), 0);
  useEffect(() => {
    if (q.data && !dirty) setSheet(q.data);
  }, [q.data, dirty]);
  const save = useMutation({
    mutationFn: (v: Sheet) => api<Sheet>(`/marketing-kpi?month=${month}`, { method: "PUT", body: JSON.stringify(v) }),
    onSuccess: (data, sent) => {
      queryClient.setQueryData(["marketing-kpi", month], data);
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
        subtitle="Weekly figures and marketing expenses"
        actions={
          sheet ? (
            <div className="flex flex-wrap items-center gap-2">
              {/* Locked until saved, so a change is never left behind when the month is switched. */}
              <input type="month" value={month} disabled={dirty} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label="Month" className="field w-auto" />
              <button
                className="btn-ghost"
                onClick={() => window.confirm(`Clear everything typed for ${monthName(month)}, including week dates and notes? Rows and expense heads stay, and other months are not touched. This cannot be undone.`) && change({ ...sheet, weekly: { ...sheet.weekly, columns: sheet.weekly.columns.map(({ id, label }) => ({ id, label })), cells: {} }, sources: { ...sheet.sources, cells: {} } })}
              >Reset monthly data</button>
              <button className="btn-ghost" disabled={fill.isPending} onClick={() => fill.mutate()} title="Fills leads, applications, sanctions and disbursements for each dated week"><RefreshCw className="h-4 w-4" /> {fill.isPending ? "Filling…" : "Fill from CRM"}</button>
              <button className="btn-ghost" onClick={() => downloadCsv(sheet, month, office)}><Download className="h-4 w-4" /> Download</button>
              <button className="btn-primary" disabled={!dirty || save.isPending} onClick={() => save.mutate(sheet)}>{save.isPending ? "Saving…" : dirty ? "Save" : "Saved"}</button>
            </div>
          ) : undefined
        }
      />
      <div className="space-y-4 px-4 py-4 lg:px-6">
        {save.isError && <p className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(save.error as Error).message}</p>}
        {fill.isError && <p className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(fill.error as Error).message}</p>}
        <p className="text-[12px] text-muted">Put the first day of each week in its date box, then press Fill from CRM (7 days from that date). It overwrites the CRM figures only; notes stay as typed. Figures typed week by week under Marketing expenses are added up into the table above. The Office expenses total (from its own page) is split equally across the weeks.</p>
        {q.isError ? <p className="py-12 text-center text-sm text-red-600">{(q.error as Error).message}</p> : !sheet ? <TableSkeleton /> : (
          <>
            <Grid title="Weekly dashboard" first="Metric" rowWord="row" columnWord="week" table={sheet.weekly} dated calculated office={office} officeLabel={`Office expenses (₹) · ${monthName(month)}`} locked={{ has: (row, col) => col !== "notes" && fromHeads(sheet.sources, col, row) !== null, values: linked(sheet) }} onChange={(weekly) => change({ ...sheet, weekly })} />
            {expenses && <Budget month={month} kind="marketing" saved={expenses.budget.marketing} />}
            <Expenses sheet={sheet} onChange={(sources) => change({ ...sheet, sources })} />
          </>
        )}
      </div>
    </>
  );
}
