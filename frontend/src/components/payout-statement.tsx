import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus, X } from "lucide-react";
import { api, tokenStore } from "../lib/api";
import { formatAmount } from "../lib/format";
import { ask } from "./confirm";

type Settings = { firm: Record<string, string>; tdsPercent: number | string; gstPercent: number | string; columns: string[]; cells: Record<string, Record<string, string>> };
type Statement = { settings: Settings; columns: string[]; editable: string[]; lines: { id: string; values: Record<string, string | number> }[]; totals: Record<string, number> };

const FIRM = [["agent", "Agent name"], ["pan", "PAN no."], ["gstin", "GST no."], ["account", "Account number"], ["ifsc", "IFSC code"]] as const;

export function PayoutStatementTab() {
  const [month, setMonth] = useState("");
  const q = useQuery({ queryKey: ["payout-statement", month], queryFn: () => api<Statement>(`/payout-statement?month=${month}`), refetchOnWindowFocus: false });
  if (q.isError) return <p className="card p-4 text-[13px] font-medium text-red-700">{(q.error as Error).message}</p>;
  if (!q.data) return <p className="card p-4 text-[13px] text-muted">Loading…</p>;
  return <Sheet key={month + q.dataUpdatedAt} data={q.data} month={month} setMonth={setMonth} />;
}

function Sheet({ data, month, setMonth }: { data: Statement; month: string; setMonth: (m: string) => void }) {
  const queryClient = useQueryClient();
  const [settings, setSettings] = useState(data.settings);
  const [changed, setChanged] = useState(false);
  const [name, setName] = useState("");
  const change = (next: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...next }));
    setChanged(true);
  };
  const save = useMutation({
    mutationFn: (next: Settings) => api("/payout-statement", { method: "PUT", body: JSON.stringify(next) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["payout-statement"] }),
  });
  const download = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/crm/api/payout-statement/export?month=${month}`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
      if (!res.ok) throw new Error("Could not make the Excel file");
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `Payout-statement-${month || "all"}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
  });
  const addColumn = () => {
    const c = name.trim();
    if (!c || data.columns.some((x) => x.toLowerCase() === c.toLowerCase())) return;
    save.mutate({ ...settings, columns: [...settings.columns, c] });
  };
  const columns = data.columns.filter((c) => !data.settings.columns.includes(c) || settings.columns.includes(c));

  return (
    <div className="card space-y-3 p-4">
      <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-7">
        {FIRM.map(([key, label]) => (
          <label key={key} className="text-[11px] font-semibold text-navy">
            {label}
            <input className="field mt-1" value={settings.firm[key] ?? ""} onChange={(e) => change({ firm: { ...settings.firm, [key]: e.target.value } })} />
          </label>
        ))}
        {(["tdsPercent", "gstPercent"] as const).map((key) => (
          <label key={key} className="text-[11px] font-semibold text-navy">
            {key === "tdsPercent" ? "TDS %" : "GST %"}
            <input className="field mt-1" type="number" min={0} max={100} step="0.01" value={settings[key]} onChange={(e) => change({ [key]: e.target.value })} />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-[12px] font-semibold text-navy">
          Disbursed in <input type="month" className="field ml-1 inline-block !w-auto" value={month} onChange={async (e) => { const v = e.target.value; if (!changed || (await ask("Leave without saving your changes?"))) setMonth(v); }} />
        </label>
        <input className="field !w-48" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addColumn()} placeholder="New column name" aria-label="New column name" />
        <button type="button" className="btn-ghost" disabled={!name.trim() || save.isPending} onClick={addColumn}><Plus className="h-4 w-4" /> Add column</button>
        <button type="button" className="btn-gold ml-auto" disabled={!changed || save.isPending} onClick={() => save.mutate(settings)}>{save.isPending ? "Saving…" : "Save"}</button>
        <button type="button" className="btn-primary" disabled={changed || download.isPending} title={changed ? "Save first" : undefined} onClick={() => download.mutate()}><Download className="h-4 w-4" /> Download Excel</button>
      </div>
      {(save.error || download.error) && <p className="text-[13px] font-medium text-red-700">{((save.error ?? download.error) as Error).message}</p>}
      <p className="text-[12px] text-muted">Customer, branch, state, file number, product, GST and your own columns can be typed over. Totals update after you press Save.</p>
      <div className="max-h-[65vh] overflow-auto rounded-lg border border-line">
        <table className="min-w-full border-collapse text-[12px] whitespace-nowrap">
          <thead className="sticky top-0 bg-bg-light">
            <tr>
              {columns.map((c) => (
                <th key={c} className="border border-line px-2 py-1.5 text-left font-bold text-navy">
                  {c}
                  {settings.columns.includes(c) && (
                    <button type="button" className="ml-1 align-middle text-muted hover:text-red-700" aria-label={`Delete column ${c}`} onClick={async () => { if (await ask(`Delete the column ${c}?`)) save.mutate({ ...settings, columns: settings.columns.filter((x) => x !== c) }); }}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.lines.map((l) => (
              <tr key={l.id}>
                {columns.map((c) => (
                  <td key={c} className="border border-line px-2 py-1">
                    {data.editable.includes(c) ? (
                      <input
                        className="w-32 bg-transparent"
                        aria-label={c}
                        value={settings.cells[l.id]?.[c] ?? String(l.values[c] ?? "")}
                        onChange={(e) => change({ cells: { ...settings.cells, [l.id]: { ...settings.cells[l.id], [c]: e.target.value } } })}
                      />
                    ) : c in data.totals ? formatAmount(l.values[c] as number) : (l.values[c] ?? "")}
                  </td>
                ))}
              </tr>
            ))}
            {data.lines.length === 0 && <tr><td colSpan={columns.length} className="px-3 py-6 text-muted">No commissions recorded for this period.</td></tr>}
            {data.lines.length > 0 && (
              <tr className="bg-bg-light font-bold text-navy">
                {columns.map((c, i) => <td key={c} className="border border-line px-2 py-1.5">{i === 0 ? "TOTAL" : c in data.totals ? formatAmount(data.totals[c]) : ""}</td>)}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
