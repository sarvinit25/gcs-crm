import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus, X } from "lucide-react";
import { api, tokenStore } from "../lib/api";
import { ask } from "./confirm";

type Settings = { firm: Record<string, string>; tdsPercent: number | string; gstPercent: number | string; columns: string[]; cells: Record<string, Record<string, string>> };
type Statement = { settings: Settings; columns: string[]; lines: { id: string; values: Record<string, string | number> }[] };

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
  const [ticked, setTicked] = useState<string[]>([]);
  const change = (next: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...next }));
    setChanged(true);
  };
  const save = useMutation({
    mutationFn: (next: Settings) => api("/payout-statement", { method: "PUT", body: JSON.stringify(next) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["payout-statement"] }),
  });
  const download = useMutation({
    mutationFn: async (ids: string[]) => {
      // what is typed goes into the file, so it is saved first
      if (changed) await api("/payout-statement", { method: "PUT", body: JSON.stringify(settings) });
      const res = await fetch(`/crm/api/payout-statement/export?month=${month}&ids=${ids.join(",")}`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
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
    onSuccess: () => (changed ? queryClient.invalidateQueries({ queryKey: ["payout-statement"] }) : undefined),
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
        <button type="button" className="btn-primary" disabled={!ticked.length || download.isPending} onClick={() => download.mutate(ticked)}><Download className="h-4 w-4" /> Download ticked ({ticked.length})</button>
      </div>
      {(save.error || download.error) && <p className="text-[13px] font-medium text-red-700">{((save.error ?? download.error) as Error).message}</p>}
      <p className="text-[12px] text-muted">Download one payment with the button on its line, or tick several. Every box can be typed over; what the CRM knows is already filled. Worked-out figures update after you press Save, and emptying a box brings back the CRM's figure.</p>
      <div className="max-h-[65vh] overflow-auto rounded-lg border border-line">
        <table className="min-w-full border-collapse text-[12px] whitespace-nowrap">
          <thead className="sticky top-0 bg-bg-light">
            <tr>
              <th className="border border-line px-2 py-1.5 text-left font-bold text-navy">Pick</th>
              {columns.map((c) => (
                <th key={c} className="border border-line px-2 py-1.5 text-left font-bold text-navy">
                  {c === "TDS" ? `TDS@${data.settings.tdsPercent}%` : c}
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
                <td className="border border-line px-2 py-1">
                  <input type="checkbox" aria-label="Pick this payment" checked={ticked.includes(l.id)} onChange={(e) => setTicked((t) => (e.target.checked ? [...t, l.id] : t.filter((x) => x !== l.id)))} />
                  <button type="button" className="ml-2 align-middle text-gold-dark hover:text-navy" aria-label="Download this payment only" title="Download this payment only" disabled={download.isPending} onClick={() => download.mutate([l.id])}>
                    <Download className="h-3.5 w-3.5" />
                  </button>
                </td>
                {columns.map((c) => (
                  <td key={c} className="border border-line px-2 py-1">
                    <input
                      className="w-32 bg-transparent"
                      aria-label={c}
                      value={settings.cells[l.id]?.[c] ?? String(l.values[c] ?? "")}
                      onChange={(e) => change({ cells: { ...settings.cells, [l.id]: { ...settings.cells[l.id], [c]: e.target.value } } })}
                    />
                  </td>
                ))}
              </tr>
            ))}
            {data.lines.length === 0 && <tr><td colSpan={columns.length + 1} className="px-3 py-6 text-muted">No commissions recorded for this period.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
