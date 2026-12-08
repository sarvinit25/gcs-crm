import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { api } from "../lib/api";
import { Modal } from "./modal";

type Detail = { label: string; value: string };
export type Person = { name: string; phone: string; email?: string; city?: string; product?: string; amount?: number; notes?: string; details: Detail[]; existing: { id: string; name: string; leadNo: number } | null };
type Saved = { results: { name: string; status: "created" | "updated" | "skipped"; leadId?: string; message?: string }[] };
type Item = Person & { key: number; on: boolean };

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

export function OcrPeople({ people, onClose }: { people: Person[]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [items, setItems] = useState<Item[]>(() => people.map((p, key) => ({ ...p, key, on: true })));
  const ticked = items.filter((i) => i.on);
  const change = (key: number, patch: Partial<Item>) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const save = useMutation({
    mutationFn: () => api<Saved>("/lender-offers/import/leads", { method: "POST", body: JSON.stringify({ people: ticked.map(({ key: _k, on: _o, existing: _e, ...p }) => p) }) }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["leads"] }),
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
    <Modal title={`${items.length} ${items.length === 1 ? "person" : "people"} found`} subtitle="Check them, tick who to add. Tick two or more and press Merge if they are the same person or one file." onClose={() => !save.isPending && onClose()} maxWidth="max-w-3xl">
      <label className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-navy">
        <input type="checkbox" checked={ticked.length === items.length} onChange={(e) => setItems(items.map((i) => ({ ...i, on: e.target.checked })))} /> Select all
      </label>
      <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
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
            {(i.existing || i.product || i.email || i.notes || i.details.length > 0) && (
              <div className="mt-1.5 pl-6 text-[12px] text-muted">
                {i.existing && <p className="font-semibold text-amber-700">Already lead #{i.existing.leadNo} ({i.existing.name}): the details will be added to it.</p>}
                <p>{[i.product, i.email, i.notes].filter(Boolean).join(" · ")}</p>
                {i.details.length > 0 && <p>{i.details.map((d) => `${d.label}: ${d.value}`).join(" · ")}</p>}
              </div>
            )}
          </div>
        ))}
      </div>
      {save.isError && <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(save.error as Error).message}</p>}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button type="button" className="btn-ghost" disabled={ticked.length < 2 || save.isPending} onClick={mergeTicked}>Merge ticked into one</button>
        <button type="button" className="btn-primary" disabled={!ticked.length || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Adding…" : `Add ${ticked.length} to Leads`}</button>
      </div>
    </Modal>
  );
}
