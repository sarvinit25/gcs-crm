import { useChannels } from "./channel-field";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { api } from "../lib/api";
import { Modal } from "./modal";

type Detail = { label: string; value: string };
export type Person = { name: string; phone: string; email?: string; city?: string; product?: string; amount?: number; notes?: string; details: Detail[]; existing: { id: string; name: string; leadNo: number } | null };
type Saved = { results: { name: string; status: "created" | "updated" | "skipped"; leadId?: string; message?: string }[] };
type Item = Person & { key: number; on: boolean };
export type Original = { files: { name: string; type: string; url: string }[]; text: string };

/** What was uploaded, to read beside the boxes. Pictures and pasted words show here; a PDF opens in its own tab. */
export function Originals({ original }: { original: Original }) {
  return (
    <div className="max-h-[62vh] space-y-3 overflow-auto rounded-lg border border-line bg-bg-light p-2">
      {original.files.map((f) => (
        <div key={f.url} className="rounded-md bg-white p-2">
          <p className="mb-1 truncate text-[12px] font-bold text-navy">{f.name}</p>
          {f.type.startsWith("image/") ? (
            <a href={f.url} target="_blank" rel="noreferrer" title="Open full size"><img src={f.url} alt={f.name} className="h-auto max-w-full" /></a>
          ) : f.type === "application/pdf" ? (
            <a href={f.url} target="_blank" rel="noreferrer" className="btn-ghost">Open the PDF in a new tab</a>
          ) : (
            <a href={f.url} download={f.name} className="btn-ghost">Download to look at it</a>
          )}
        </div>
      ))}
      {original.text && <pre className="rounded-md bg-white p-2 text-[12px] leading-relaxed whitespace-pre-wrap">{original.text}</pre>}
    </div>
  );
}

/** Folds the others into the first: blanks are filled, and anything different is kept as an extra detail, so nothing is lost. */
export function merge(people: Person[]): Person {
  const out: Person = { ...people[0]!, details: [...people[0]!.details] };
  const keep = (label: string, value: string) => {
    if (out.details.some((d) => d.label === label && d.value === value)) return;
    let name = label;
    for (let i = 2; out.details.some((d) => d.label === name); i++) name = `${label} ${i}`;
    out.details.push({ label: name, value });
  };
  for (const p of people.slice(1)) {
    if (p.name && !out.name) out.name = p.name;
    else if (p.name && p.name.toLowerCase() !== out.name.toLowerCase()) keep("Other name", p.name);
    if (p.phone && !out.phone) { out.phone = p.phone; out.existing = p.existing; }
    else if (p.phone && p.phone !== out.phone) keep("Other phone", p.phone);
    for (const [key, label] of [["email", "Other email"], ["city", "Other city"], ["product", "Other loan asked"]] as const) {
      const v = p[key];
      if (v && !out[key]) out[key] = v;
      else if (v && v !== out[key]) keep(label, v);
    }
    if (p.amount && !out.amount) out.amount = p.amount;
    else if (p.amount && p.amount !== out.amount) keep("Other amount", String(p.amount));
    if (p.notes) out.notes = [out.notes, p.notes].filter(Boolean).join(" | ").slice(0, 500);
    for (const d of p.details) keep(d.label, d.value);
  }
  return out;
}

export function OcrPeople({ people, original, onClose, readings = [] }: { readings?: string[]; people: Person[]; original: Original; onClose: () => void }) {
  const [showOriginal, setShowOriginal] = useState(true);
  const [source, setSource] = useState("");
  const channels = useChannels().data ?? [];
  const queryClient = useQueryClient();
  const [items, setItems] = useState<Item[]>(() => people.map((p, key) => ({ ...p, key, on: true })));
  const ticked = items.filter((i) => i.on);
  const change = (key: number, patch: Partial<Item>) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const save = useMutation({
    mutationFn: () => api<Saved>("/lender-offers/import/leads", { method: "POST", body: JSON.stringify({ readings, source: source.trim(), people: ticked.map(({ key: _k, on: _o, existing: _e, ...p }) => p) }) }),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["leads"] }); void queryClient.invalidateQueries({ queryKey: ["lender-offers"] }); },
  });
  const mergeTicked = () => {
    const [first] = ticked;
    const one: Item = { ...merge(ticked), key: first!.key, on: true };
    setItems((all) => all.filter((i) => !i.on || i.key === first!.key).map((i) => (i.key === first!.key ? one : i)));
  };

  if (save.data) {
    const count = (s: string) => save.data.results.filter((r) => r.status === s).length;
    return (
      <Modal title="Done" onClose={onClose}>
        <p className="text-sm text-navy"><b>{count("created")}</b> added, <b>{count("updated")}</b> already in the CRM and updated, <b>{count("skipped")}</b> skipped.</p>
        <ul className="mt-2 space-y-1 text-[13px]">
          {save.data.results.map((r, i) => (
            <li key={i}>{r.leadId ? <Link to="/leads/$leadId" params={{ leadId: r.leadId }} className="font-semibold text-navy underline">{r.name}</Link> : <span className="font-semibold">{r.name}</span>} <span className="text-muted">{r.status === "skipped" ? `skipped: ${r.message}` : r.status === "updated" ? "updated" : "added"}</span></li>
          ))}
        </ul>
      </Modal>
    );
  }

  return (
    <Modal title={`${items.length} ${items.length === 1 ? "person" : "people"} found`} subtitle="Check them, tick who to add. Tick two or more and press Merge if they are the same person or one file." onClose={() => !save.isPending && onClose()} maxWidth={showOriginal ? "max-w-6xl" : "max-w-3xl"}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-[13px] font-semibold text-navy">
          <input type="checkbox" checked={ticked.length === items.length} onChange={(e) => setItems(items.map((i) => ({ ...i, on: e.target.checked })))} /> Select all
        </label>
        <button type="button" className="btn-ghost" onClick={() => setShowOriginal(!showOriginal)}>{showOriginal ? "Hide the original" : "Show the original"}</button>
      </div>
      <label className="mb-2 grid gap-1 text-[12px] font-semibold text-navy">
        Lead source: who gave these leads
        <input className="field font-normal" value={source} onChange={(e) => setSource(e.target.value)} list="ocr-lead-sources" maxLength={60} autoComplete="off" placeholder="A person, company or place, e.g. Ramesh (CA), Mulund property expo" />
        <datalist id="ocr-lead-sources">{channels.map((c) => <option key={c} value={c} />)}</datalist>
      </label>
      <div className={showOriginal ? "grid gap-3 lg:grid-cols-[3fr_2fr]" : ""}>
      <div className="max-h-[62vh] space-y-2 overflow-y-auto pr-1">
        {items.map((i) => (
          <div key={i.key} className="rounded-lg border border-line p-3">
            <div className="flex items-start gap-2">
              <input type="checkbox" className="mt-2.5" checked={i.on} onChange={(e) => change(i.key, { on: e.target.checked })} aria-label={`Select ${i.name || i.phone}`} />
              <div className="grid flex-1 gap-2 sm:grid-cols-4">
                <input className="field" value={i.name} placeholder="Name *" aria-label="Name" onChange={(e) => change(i.key, { name: e.target.value })} />
                <input className="field" value={i.phone} placeholder="Mobile *" aria-label="Mobile" onChange={(e) => change(i.key, { phone: e.target.value, existing: null })} />
                <input className="field" value={i.city ?? ""} placeholder="City" aria-label="City" onChange={(e) => change(i.key, { city: e.target.value })} />
                <input className="field" type="number" min={0} value={i.amount ?? ""} placeholder="Loan amount" aria-label="Loan amount" onChange={(e) => change(i.key, { amount: Number(e.target.value) || undefined })} />
              </div>
            </div>
            <div className="mt-2 space-y-1.5 pl-6">
              {i.existing && <p className="text-[12px] font-semibold text-amber-700">Already lead #{i.existing.leadNo} ({i.existing.name}): the details will be added to it.</p>}
              <div className="grid gap-2 sm:grid-cols-2">
                <input className="field" value={i.email ?? ""} placeholder="Email" aria-label="Email" onChange={(e) => change(i.key, { email: e.target.value })} />
                <input className="field" value={i.product ?? ""} placeholder="Loan asked" aria-label="Loan asked" onChange={(e) => change(i.key, { product: e.target.value })} />
              </div>
              <textarea className="field w-full" rows={2} maxLength={500} value={i.notes ?? ""} placeholder="Notes" aria-label="Notes" onChange={(e) => change(i.key, { notes: e.target.value })} />
              {i.details.map((d, n) => (
                <div key={n} className="flex gap-2">
                  <input className="field w-40" value={d.label} placeholder="What it is" aria-label="Detail name" onChange={(e) => change(i.key, { details: i.details.map((x, m) => (m === n ? { ...x, label: e.target.value } : x)) })} />
                  <input className="field flex-1" value={d.value} placeholder="Value" aria-label="Detail value" onChange={(e) => change(i.key, { details: i.details.map((x, m) => (m === n ? { ...x, value: e.target.value } : x)) })} />
                  <button type="button" className="text-[12px] text-red-700" onClick={() => change(i.key, { details: i.details.filter((_, m) => m !== n) })}>Remove</button>
                </div>
              ))}
              <button type="button" className="text-[12px] font-semibold text-navy" onClick={() => change(i.key, { details: [...i.details, { label: "", value: "" }] })}>+ Add a detail</button>
            </div>
          </div>
        ))}
      </div>
      {showOriginal && <Originals original={original} />}
      </div>
      {save.isError && <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(save.error as Error).message}</p>}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button type="button" className="btn-ghost" disabled={ticked.length < 2 || save.isPending} onClick={mergeTicked}>Merge ticked into one</button>
        <button type="button" className="btn-primary" disabled={!ticked.length || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Adding…" : `Add ${ticked.length} to Leads`}</button>
      </div>
    </Modal>
  );
}
