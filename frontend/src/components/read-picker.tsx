import { hasAllWords } from "../lib/words";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ListChecks } from "lucide-react";
import { api } from "../lib/api";
import { Modal } from "./modal";

type Item = { id: string; fileName: string; category: string; needed: boolean; alreadyRead: boolean };

/** Pick exactly which documents the AI reads, or add a new one for it, so nothing is paid for by accident. */
export function ReadPicker({ label, url, uploadUrl, busy, onRead }: { label: string; url: string; uploadUrl: string; busy: boolean; onRead: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn-ghost" onClick={() => setOpen(true)}>
        <ListChecks className="h-4 w-4" /> {label}
      </button>
      {open && <Picker url={url} uploadUrl={uploadUrl} busy={busy} onClose={() => setOpen(false)} onRead={(ids) => { onRead(ids); setOpen(false); }} />}
    </>
  );
}

function Picker({ url, uploadUrl, busy, onRead, onClose }: { url: string; uploadUrl: string; busy: boolean; onRead: (ids: string[]) => void; onClose: () => void }) {
  // null until the person changes anything: the required files not yet read start ticked.
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [all, setAll] = useState(false);
  const [search, setSearch] = useState("");
  const [confirming, setConfirming] = useState(false);
  const q = useQuery({ queryKey: ["read-plan", url], queryFn: () => api<Item[]>(url), refetchOnWindowFocus: false, gcTime: 0 });
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData();
      body.append("file", file);
      // an application's documents need a kind; "Other" is never read by itself, only when ticked
      if (uploadUrl.endsWith("/documents")) {
        body.append("category", "Other");
        body.append("categoryNote", "Added to be read");
      }
      await api(uploadUrl, { method: "POST", body });
      const before = new Set((q.data ?? []).map((d) => d.id));
      const after = await q.refetch();
      setPicked((p) => [...p, ...(after.data ?? []).filter((d) => !before.has(d.id)).map((d) => d.id)]);
    },
  });
  const required = (q.data ?? []).filter((d) => d.needed && !d.alreadyRead).map((d) => d.id);
  const picked = chosen ?? required;
  const setPicked = (next: string[] | ((p: string[]) => string[])) => setChosen((p) => (typeof next === "function" ? next(p ?? required) : next));
  const again = (q.data ?? []).filter((d) => d.alreadyRead && picked.includes(d.id));
  const word = search.trim().toLowerCase();
  const items = (q.data ?? []).filter((d) => d.category !== "KYC").filter((d) => all || word || d.needed || picked.includes(d.id)).filter((d) => hasAllWords(`${d.fileName} ${d.category}`, word));

  return (
    <Modal title="Documents the AI will read" subtitle="Only the ticked ones are read. Each one costs money." onClose={onClose} maxWidth="max-w-2xl">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <input className="field flex-1" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search documents" aria-label="Search documents" />
          <button type="button" className="btn-ghost" onClick={() => setAll((v) => !v)}>
            {all ? "Show required only" : "Show all documents"}
          </button>
          <button type="button" className="btn-ghost" onClick={() => setPicked([])}>Clear</button>
        </div>
        <ul className="max-h-[45vh] divide-y divide-line overflow-auto rounded-lg border border-line">
          {q.isLoading && <li className="px-3 py-3 text-[13px] text-muted">Loading…</li>}
          {q.data && !items.length && <li className="px-3 py-3 text-[13px] text-muted">No documents to show here. Use "Show all documents".</li>}
          {items.map((d) => (
            <li key={d.id}>
              <label className="flex cursor-pointer items-start gap-2 px-3 py-2 text-[13px]">
                <input type="checkbox" className="mt-1" checked={picked.includes(d.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, d.id] : p.filter((x) => x !== d.id)))} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-navy">{d.fileName}</span>
                  <span className="text-[11px] text-muted">{d.category}{d.needed ? " · required for the CAM" : ""}{d.alreadyRead ? " · already read" : ""}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <label className="block text-[12px] font-semibold text-navy">
          Add another document to read
          <input className="field mt-1" type="file" accept=".pdf,image/*" disabled={upload.isPending} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload.mutate(f); }} />
        </label>
        {(q.error || upload.error) && <p className="text-[12px] font-medium text-red-700">{((q.error ?? upload.error) as Error).message}</p>}
        {confirming && again.length > 0 ? (
          <div role="alert" className="space-y-2 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
            <p>
              {again.length === 1 ? "This file is" : `These ${again.length} files are`} already read: {again.map((d) => d.fileName).join(", ")}. Reading again costs money again. Read again?
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => { setPicked((p) => p.filter((id) => !again.some((d) => d.id === id))); setConfirming(false); }}>
                No, untick {again.length === 1 ? "it" : "them"}
              </button>
              <button type="button" className="btn-primary" disabled={busy} onClick={() => onRead(picked)}>Yes, read again</button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end">
            <button type="button" className="btn-primary" disabled={!picked.length || busy || upload.isPending} onClick={() => (again.length ? setConfirming(true) : onRead(picked))}>
              Read ticked into CAM ({picked.length})
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
