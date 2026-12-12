import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Upload, X } from "lucide-react";
import clsx from "clsx";
import { api } from "../lib/api";
import { PageHeader } from "../components/app-shell";
import { ask } from "../components/confirm";

type Sheet = { id: string; name: string; columns: string[]; rows: string[][]; updatedAt: string };
type Partner = { id: string; name: string; sharePercent: string; active: boolean; sheets: Sheet[] };

const json = (method: string, body?: unknown) => ({ method, ...(body !== undefined && { body: JSON.stringify(body) }) });

/** Partner DSA firms: our share of their listed payout, and their payout sheets as editable grids. */
export function DsaPartnersPage() {
  const queryClient = useQueryClient();
  const [partnerId, setPartnerId] = useState("");
  const [sheetId, setSheetId] = useState("");
  const [name, setName] = useState("");
  const [share, setShare] = useState("");
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState("");
  const file = useRef<HTMLInputElement>(null);

  const q = useQuery({ queryKey: ["dsa-partners"], queryFn: () => api<Partner[]>("/dsa-partners"), refetchOnWindowFocus: false });
  const partner = q.data?.find((p) => p.id === partnerId) ?? q.data?.[0];
  const sheet = partner?.sheets.find((s) => s.id === sheetId) ?? partner?.sheets[0];

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["dsa-best"] });
    void queryClient.invalidateQueries({ queryKey: ["dsa-application"] });
    return queryClient.invalidateQueries({ queryKey: ["dsa-partners"] });
  };
  const run = useMutation({ mutationFn: (job: () => Promise<unknown>) => job(), onMutate: () => setNote("") });
  const leave = async () => !dirty || (await ask("Leave without saving the changes to this sheet?"));
  const open = async (p: string, s = "") => {
    if (!(await leave())) return;
    setDirty(false);
    setPartnerId(p);
    setSheetId(s);
  };

  const addPartner = () =>
    run.mutate(async () => {
      const made = await api<Partner>("/dsa-partners", json("POST", { name, sharePercent: share === "" ? 100 : Number(share) }));
      setName("");
      setShare("");
      await refresh();
      setPartnerId(made.id);
      setSheetId("");
    });

  const upload = (f: File) =>
    run.mutate(async () => {
      const body = new FormData();
      body.append("file", f);
      const done = await api<{ sheets: { name: string; rows: number; payoutRows: number }[] }>(`/dsa-partners/${partner!.id}/import`, { method: "POST", body });
      setDirty(false);
      await refresh();
      setNote(`Uploaded. ${done.sheets.map((s) => `${s.name}: ${s.payoutRows} payout rows read`).join("; ")}.`);
    });

  return (
    <div className="space-y-4">
      <PageHeader title="DSA payouts" subtitle="Partner DSA firms, their payout sheets and the share that comes to us" />

      <form
        className="card flex flex-wrap items-end gap-2 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          addPartner();
        }}
      >
        <label className="text-[12px] font-semibold text-navy">
          New DSA partner *
          <input className="field mt-1 w-64" value={name} onChange={(e) => setName(e.target.value)} placeholder="Firm name" required />
        </label>
        <label className="text-[12px] font-semibold text-navy">
          Our share of their payout (%) *
          <input className="field mt-1 w-40" type="number" min={0} max={100} step="0.01" value={share} onChange={(e) => setShare(e.target.value)} placeholder="e.g. 95" required />
        </label>
        <button className="btn-gold" disabled={run.isPending}>
          <Plus className="h-4 w-4" /> Add partner
        </button>
      </form>

      {(run.isError || q.isError) && <p className="rounded-lg bg-red-50 px-3 py-2 text-[13px] font-medium text-red-700">{((run.error ?? q.error) as Error).message}</p>}
      {note && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-[13px] font-medium text-emerald-800">{note}</p>}
      {q.data?.length === 0 && <p className="text-[13px] text-muted">No DSA partners yet. Add one above, then upload their Excel file or type the payouts in.</p>}

      {partner && (
        <>
          <div className="flex flex-wrap gap-2">
            {q.data!.map((p) => (
              <button key={p.id} type="button" onClick={() => void open(p.id)} className={clsx("rounded-full border px-3 py-1.5 text-[13px] font-semibold", p.id === partner.id ? "border-navy bg-navy text-white" : "border-border bg-white text-navy")}>
                {p.name} · {Number(p.sharePercent)}%{p.active ? "" : " (off)"}
              </button>
            ))}
          </div>

          <div className="card space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-[12px] font-semibold text-navy">
                Our share %
                <input
                  key={partner.id}
                  className="field w-24"
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  defaultValue={Number(partner.sharePercent)}
                  onBlur={(e) => {
                    const v = Number(e.target.value);
                    if (e.target.value !== "" && v !== Number(partner.sharePercent)) run.mutate(async () => { await api(`/dsa-partners/${partner.id}`, json("PATCH", { sharePercent: v })); await refresh(); });
                  }}
                />
              </label>
              <label className="flex items-center gap-1.5 text-[12px] font-semibold text-navy">
                <input type="checkbox" checked={partner.active} onChange={(e) => run.mutate(async () => { await api(`/dsa-partners/${partner.id}`, json("PATCH", { active: e.target.checked })); await refresh(); })} />
                Use in suggestions
              </label>
              <span className="ml-auto flex flex-wrap gap-2">
                <input ref={file} type="file" accept=".xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f); }} />
                <button type="button" className="btn-gold" disabled={run.isPending} onClick={async () => (await leave()) && file.current?.click()}>
                  <Upload className="h-4 w-4" /> Upload Excel
                </button>
                <button type="button" className="btn-ghost" disabled={run.isPending} onClick={async () => {
                  if (!(await leave())) return;
                  run.mutate(async () => { const s = await api<Sheet>(`/dsa-partners/${partner.id}/sheets`, json("POST", {})); await refresh(); setDirty(false); setSheetId(s.id); });
                }}>
                  <Plus className="h-4 w-4" /> New blank sheet
                </button>
                <button type="button" className="btn-ghost text-red-700" onClick={async () => {
                  if (await ask(`Delete ${partner.name} and all its payout sheets?`)) run.mutate(async () => { await api(`/dsa-partners/${partner.id}`, json("DELETE")); setDirty(false); setPartnerId(""); await refresh(); });
                }}>
                  <Trash2 className="h-4 w-4" /> Delete partner
                </button>
              </span>
            </div>
            <p className="text-[12px] text-muted">
              Uploading a file replaces sheets with the same name. A payout written as a fee or a slab is not turned into a number: type the percentage to use in the "Rate to use %" column.
            </p>
            {partner.sheets.length > 0 && (
              <div className="flex flex-wrap gap-1 border-b border-border">
                {partner.sheets.map((s) => (
                  <button key={s.id} type="button" onClick={() => void open(partner.id, s.id)} className={clsx("border-b-2 px-3 py-1.5 text-[13px] font-semibold", s.id === sheet?.id ? "border-gold text-navy" : "border-transparent text-muted")}>
                    {s.name}
                  </button>
                ))}
              </div>
            )}
            {sheet ? (
              <SheetGrid key={sheet.id + sheet.updatedAt} sheet={sheet} onDirty={setDirty} refresh={refresh} />
            ) : (
              <p className="text-[13px] text-muted">No sheets yet. Upload an Excel file or start a blank sheet.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function SheetGrid({ sheet, onDirty, refresh }: { sheet: Sheet; onDirty: (v: boolean) => void; refresh: () => Promise<unknown> }) {
  const [grid, setGrid] = useState({ name: sheet.name, columns: sheet.columns, rows: sheet.rows });
  const [changed, setChanged] = useState(false);
  const change = (next: Partial<typeof grid>) => {
    setGrid((g) => ({ ...g, ...next }));
    setChanged(true);
    onDirty(true);
  };
  useEffect(() => {
    if (!changed) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  const save = useMutation({
    mutationFn: () => api(`/dsa-partners/sheets/${sheet.id}`, json("PUT", grid)),
    onSuccess: () => {
      setChanged(false);
      onDirty(false);
      return refresh();
    },
  });

  const blank = () => grid.columns.map(() => "");
  const addRow = (at: number) => change({ rows: [...grid.rows.slice(0, at), blank(), ...grid.rows.slice(at)] });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input className="field w-56" aria-label="Sheet name" value={grid.name} onChange={(e) => change({ name: e.target.value })} />
        <button type="button" className="btn-ghost" onClick={() => addRow(grid.rows.length)}>
          <Plus className="h-4 w-4" /> Row
        </button>
        <button type="button" className="btn-ghost" onClick={() => change({ columns: [...grid.columns, `Column ${grid.columns.length + 1}`], rows: grid.rows.map((r) => [...r, ""]) })}>
          <Plus className="h-4 w-4" /> Column
        </button>
        <button type="button" className="btn-gold ml-auto" disabled={!changed || save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "Saving…" : "Save sheet"}
        </button>
        <button type="button" className="btn-ghost text-red-700" onClick={async () => {
          if (await ask(`Delete the sheet ${sheet.name}?`)) {
            await api(`/dsa-partners/sheets/${sheet.id}`, json("DELETE"));
            onDirty(false);
            await refresh();
          }
        }}>
          <Trash2 className="h-4 w-4" /> Delete sheet
        </button>
      </div>
      {save.isError && <p className="text-[13px] font-medium text-red-700">{(save.error as Error).message}</p>}
      <div className="max-h-[65vh] overflow-auto rounded-lg border border-border">
        <table className="min-w-full border-collapse text-[12px]">
          <thead className="sticky top-0 z-10 bg-bg-light">
            <tr>
              {grid.columns.map((c, i) => (
                <th key={i} className="min-w-36 border border-border p-0">
                  <div className="flex items-center">
                    <input className="w-full bg-transparent px-2 py-1.5 font-bold text-navy" aria-label={`Column ${i + 1} name`} value={c} onChange={(e) => change({ columns: grid.columns.map((x, j) => (j === i ? e.target.value : x)) })} />
                    {grid.columns.length > 1 && (
                      <button type="button" className="px-1 text-muted hover:text-red-700" aria-label={`Delete column ${c}`} onClick={async () => {
                        if (await ask(`Delete the column ${c}?`)) change({ columns: grid.columns.filter((_, j) => j !== i), rows: grid.rows.map((r) => r.filter((_, j) => j !== i)) });
                      }}>
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </th>
              ))}
              <th className="w-16 border border-border" />
            </tr>
          </thead>
          <tbody>
            {grid.rows.map((row, r) => (
              <tr key={r}>
                {grid.columns.map((c, i) => (
                  <td key={i} className="border border-border p-0">
                    <input className="w-full px-2 py-1" aria-label={`${c}, row ${r + 1}`} title={row[i]} value={row[i] ?? ""} onChange={(e) => change({ rows: grid.rows.map((x, j) => (j === r ? grid.columns.map((_, k) => (k === i ? e.target.value : (x[k] ?? ""))) : x)) })} />
                  </td>
                ))}
                <td className="border border-border px-1 whitespace-nowrap">
                  <button type="button" className="px-1 text-muted hover:text-navy" aria-label={`Add a row below row ${r + 1}`} onClick={() => addRow(r + 1)}>
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" className="px-1 text-muted hover:text-red-700" aria-label={`Delete row ${r + 1}`} onClick={() => change({ rows: grid.rows.filter((_, j) => j !== r) })}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
