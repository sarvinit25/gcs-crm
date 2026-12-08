import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { api } from "../lib/api";
import { TableSkeleton } from "../components/skeleton";
import { PageHeader } from "../components/app-shell";

type Head = { id: string; label: string; amount: string };
type Month = { month: string; saved: boolean; marketing: Head[]; office?: Head[]; canOffice: boolean; budget: { marketing: number | null; office?: number | null } };

const newId = () => Math.random().toString(36).slice(2, 10);
const toNum = (v: string) => {
  const n = Number(v.replace(/[₹,\s]/g, ""));
  return v.trim() && Number.isFinite(n) ? n : 0;
};
const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
export const thisMonth = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);

function Amount({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [editing, setEditing] = useState(false);
  const shown = !editing && value.trim() && Number.isFinite(Number(value.replace(/[₹,\s]/g, ""))) ? inr(toNum(value)) : value;
  return <input value={shown} inputMode="decimal" placeholder="₹0" aria-label={label} onFocus={() => setEditing(true)} onBlur={() => setEditing(false)} onChange={(e) => onChange(e.target.value)} className="field w-full text-right" />;
}

function Section({ title, kind, month, initial }: { title: string; kind: "marketing" | "office"; month: string; initial: Head[] }) {
  const queryClient = useQueryClient();
  const [heads, setHeads] = useState(initial);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { setHeads(initial); setDirty(false); }, [initial, month]);
  const save = useMutation({
    mutationFn: () => api("/expenses", { method: "PUT", body: JSON.stringify({ month, kind, heads }) }),
    onSuccess: () => { setDirty(false); void queryClient.invalidateQueries({ queryKey: ["expenses", month] }); },
  });
  // Saved on its own a moment after the last change, so nothing typed is lost.
  useEffect(() => {
    if (!dirty || save.isPending || save.isError) return;
    const t = window.setTimeout(() => save.mutate(), 1500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, heads, save.isPending]);
  const edit = (next: Head[]) => { setHeads(next); setDirty(true); };
  const total = heads.reduce((t, h) => t + toNum(h.amount), 0);
  return (
    <section className="card p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-sm font-bold text-navy">{title}</h2>
        <button className="btn-ghost" onClick={() => edit([...heads, { id: newId(), label: "", amount: "" }])}><Plus className="h-4 w-4" /> Add expense head</button>
        <button className="btn-ghost" onClick={() => window.confirm(`Clear every amount for ${monthName(month)}? The expense heads stay, and other months are not touched. This cannot be undone.`) && edit(heads.map((h) => ({ ...h, amount: "" })))}>Reset monthly data</button>
        <button className="btn-primary" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : dirty ? "Save" : "Saved"}</button>
      </div>
      {save.isError && <p className="mb-2 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(save.error as Error).message}</p>}
      <div className="grid gap-2">
        {heads.map((h) => (
          <div key={h.id} className="grid grid-cols-[1fr_9rem_2rem] items-center gap-2 sm:grid-cols-[1fr_12rem_2rem]">
            <input value={h.label} placeholder="Expense head" aria-label="Expense head" maxLength={80} onChange={(e) => edit(heads.map((x) => (x.id === h.id ? { ...x, label: e.target.value } : x)))} className="field" />
            <Amount value={h.amount} label={`${h.label || "Expense"} amount`} onChange={(v) => edit(heads.map((x) => (x.id === h.id ? { ...x, amount: v } : x)))} />
            <button type="button" aria-label={`Remove ${h.label || "this head"}`} className="text-muted hover:text-red-600" onClick={() => window.confirm(`Remove "${h.label || "this head"}" and its amount?`) && edit(heads.filter((x) => x.id !== h.id))}><X className="h-4 w-4" /></button>
          </div>
        ))}
        {!heads.length && <p className="text-[13px] text-muted">No heads yet. Add one.</p>}
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
        <span className="text-sm font-bold text-navy">Total {title.toLowerCase()}</span>
        <span className="text-lg font-bold text-navy">{inr(total)}</span>
      </div>
    </section>
  );
}

export const useExpenseMonth = (month: string) =>
  useQuery({ queryKey: ["expenses", month], queryFn: () => api<Month>(`/expenses?month=${month}`), refetchOnWindowFocus: false });

export const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

/** The month's budget, saved when the box is left; used by the yearly report. */
export function Budget({ month, kind, saved }: { month: string; kind: "marketing" | "office"; saved: number | null }) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(saved === null ? "" : String(saved));
  useEffect(() => setValue(saved === null ? "" : String(saved)), [saved, month]);
  const save = useMutation({
    mutationFn: () => api("/expenses/budget", { method: "PUT", body: JSON.stringify({ month, kind, amount: value }) }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["expenses", month] }),
  });
  return (
    <label className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-navy">
      {kind === "office" ? "Office" : "Marketing"} budget for {monthName(month)}
      <span className="w-44" onBlur={() => value !== (saved === null ? "" : String(saved)) && save.mutate()}>
        <Amount value={value} onChange={setValue} label="Budget" />
      </span>
      {save.isError && <span className="font-normal text-red-700">{(save.error as Error).message}</span>}
    </label>
  );
}

/** Office expenses by head, month by month. Only the Super Admin gets them. */
export function OfficeExpensesPage() {
  const [month, setMonth] = useState(thisMonth());
  const q = useExpenseMonth(month);
  return (
    <>
      <PageHeader title="Office expenses" subtitle="Month by month" actions={<input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label="Month" className="field w-auto" />} />
      <div className="space-y-2 px-4 py-4 lg:px-6">
        {q.isError ? <p className="py-12 text-center text-sm text-red-600">{(q.error as Error).message}</p> : !q.data ? <TableSkeleton /> : !q.data.office ? (
          <p className="py-12 text-center text-sm text-muted">Office expenses are for the Super Admin.</p>
        ) : (
          <>
            <Budget month={month} kind="office" saved={q.data.budget.office ?? null} />
            <Section title="Office expenses" kind="office" month={month} initial={q.data.office} />
            {!q.data.saved && <p className="text-[12px] text-muted">Nothing saved for this month yet. The heads come from the latest earlier month; amounts start blank.</p>}
          </>
        )}
      </div>
    </>
  );
}
