import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, FileSpreadsheet, Loader2 } from "lucide-react";
import { ApiError, api, tokenStore } from "../lib/api";
import { Modal } from "./modal";

type City = { city: string; rows: number; usable: number };
type Sheet = { name: string; rows: number; usable: number; cities: City[] };
type Job = { state: "running" | "done" | "failed"; total: number; done: number; created: number; duplicates: number; invalid: number; error?: string };

async function post<T>(path: string, body: FormData): Promise<T> {
  const res = await fetch(`/crm/api/leads/${path}`, { method: "POST", headers: { Authorization: `Bearer ${tokenStore.get()}` }, body });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, (Array.isArray(json?.message) ? json.message.join(", ") : json?.message) ?? "That did not work");
  return json as T;
}

const n = (v: number) => v.toLocaleString("en-IN");

/** A big company list: choose the sheet and the cities, and only those companies with a mobile number become leads. */
export function CityImportModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [sheetName, setSheetName] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [find, setFind] = useState("");
  const [channel, setChannel] = useState("Company data");
  const [jobId, setJobId] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const scan = useMutation({
    mutationFn: (f: File) => { const b = new FormData(); b.append("file", f); return post<{ sheets: Sheet[] }>("import-cities/scan", b); },
    onSuccess: (d) => { setSheetName(d.sheets.slice().sort((a, b) => b.usable - a.usable)[0]!.name); setPicked(new Set()); },
  });
  const start = useMutation({
    mutationFn: () => {
      const b = new FormData();
      b.append("file", file!); b.append("sheet", sheetName); b.append("cities", JSON.stringify([...picked])); b.append("channel", channel);
      return post<{ id: string; total: number; noMobile: number }>("import-cities", b);
    },
    onSuccess: (d) => setJobId(d.id),
  });
  const job = useQuery({
    queryKey: ["city-import", jobId],
    enabled: !!jobId,
    queryFn: async () => { const j = await api<Job>(`/leads/import-cities/${jobId}`); if (j.state !== "running") onDone(); return j; },
    refetchInterval: (q) => (q.state.data?.state === "running" || !q.state.data ? 1500 : false),
  });

  const sheets = scan.data?.sheets ?? [];
  const sheet = sheets.find((s) => s.name === sheetName);
  const shown = useMemo(() => (sheet?.cities ?? []).filter((c) => c.city.toLowerCase().includes(find.trim().toLowerCase())), [sheet, find]);
  const chosen = (sheet?.cities ?? []).filter((c) => picked.has(c.city));
  const willAdd = chosen.reduce((t, c) => t + c.usable, 0);
  const toggle = (c: string) => setPicked((p) => { const x = new Set(p); if (x.has(c)) x.delete(c); else x.add(c); return x; });

  const j = job.data;
  return (
    <Modal title="Import a company list by city" subtitle="Only the cities you tick are added, and only companies with a mobile number." onClose={() => !start.isPending && onClose()} maxWidth="max-w-2xl">
      {jobId ? (
        <div className="space-y-2 text-[13px]">
          {j?.state === "done" ? (
            <p className="flex items-center gap-2 font-semibold text-emerald-700"><CheckCircle2 className="h-4 w-4" /> {n(j.created)} leads added</p>
          ) : j?.state === "failed" ? (
            <p className="rounded-md bg-red-50 px-3 py-2 text-red-700">Stopped: {j.error}. {n(j.created)} were added before it stopped.</p>
          ) : (
            <p className="flex items-center gap-2 font-semibold text-navy"><Loader2 className="h-4 w-4 animate-spin" /> Adding… {n(j?.done ?? 0)} of {n(j?.total ?? start.data?.total ?? 0)}</p>
          )}
          {j && <p className="text-muted">{n(j.created)} added · {n(j.duplicates)} already in the CRM · {n(j.invalid)} could not be used</p>}
          {start.data && start.data.noMobile > 0 && <p className="text-muted">{n(start.data.noMobile)} companies in those cities have no mobile number and were left out.</p>}
          <div className="flex justify-end pt-2"><button type="button" className="btn-primary" onClick={onClose}>{j?.state === "running" ? "Close (keeps running)" : "Done"}</button></div>
        </div>
      ) : !scan.data ? (
        <div className="space-y-3">
          <input ref={input} type="file" accept=".xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); scan.mutate(f); } }} />
          <button type="button" onClick={() => input.current?.click()} disabled={scan.isPending} className="flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed border-line px-4 py-8 text-[13px] font-semibold text-navy hover:border-navy/40">
            {scan.isPending ? <Loader2 className="h-6 w-6 animate-spin" /> : <FileSpreadsheet className="h-6 w-6" />}
            {scan.isPending ? `Reading ${file?.name}…` : "Choose the Excel file (.xlsx)"}
          </button>
          <p className="text-[12px] text-muted">The file needs a Company Name and a City column. Nothing is added until you choose the cities.</p>
          {scan.isError && <p className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(scan.error as Error).message}</p>}
        </div>
      ) : (
        <div className="space-y-3 text-[13px]">
          {sheets.length > 1 && (
            <label className="block font-semibold text-navy">Sheet
              <select className="field mt-1.5 font-normal" value={sheetName} onChange={(e) => { setSheetName(e.target.value); setPicked(new Set()); }}>
                {sheets.map((s) => <option key={s.name} value={s.name}>{s.name.trim()} — {n(s.rows)} companies, {n(s.usable)} with a mobile</option>)}
              </select>
            </label>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <input className="field max-w-48" placeholder="Find a city" value={find} onChange={(e) => setFind(e.target.value)} />
            <button type="button" className="btn-ghost" onClick={() => setPicked(new Set([...picked, ...shown.filter((c) => c.usable).map((c) => c.city)]))}>Tick all shown</button>
            <button type="button" className="btn-ghost" onClick={() => setPicked(new Set())}>Clear</button>
          </div>
          <div className="max-h-[40vh] overflow-y-auto rounded-md border border-line">
            <table className="w-full text-left text-[13px]">
              <thead className="sticky top-0 bg-bg-light text-[11px] tracking-wide text-muted uppercase"><tr><th className="w-8 px-3 py-2" /><th className="px-2 py-2">City</th><th className="px-2 py-2 text-right">Companies</th><th className="px-3 py-2 text-right">With a mobile</th></tr></thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.city || "(blank)"} className="border-t border-line/70">
                    <td className="px-3 py-1.5"><input type="checkbox" disabled={!c.usable} checked={picked.has(c.city)} onChange={() => toggle(c.city)} aria-label={c.city || "No city"} /></td>
                    <td className="px-2 py-1.5">{c.city || <span className="text-muted">(no city)</span>}</td>
                    <td className="px-2 py-1.5 text-right">{n(c.rows)}</td>
                    <td className="px-3 py-1.5 text-right font-semibold">{n(c.usable)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="block font-semibold text-navy">Lead source name
            <input className="field mt-1.5 font-normal" value={channel} maxLength={60} onChange={(e) => setChannel(e.target.value)} />
          </label>
          {start.isError && <p className="rounded-md bg-red-50 px-3 py-2 text-red-700">{(start.error as Error).message}</p>}
          <div className="flex items-center justify-between border-t border-line pt-3">
            <span className="text-muted">{picked.size} cit{picked.size === 1 ? "y" : "ies"} ticked · <b className="text-navy">{n(willAdd)}</b> leads will be added (those already in the CRM are skipped)</span>
            <button type="button" className="btn-primary" disabled={!willAdd || start.isPending} onClick={() => start.mutate()}>{start.isPending ? "Starting…" : `Add ${n(willAdd)} leads`}</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
