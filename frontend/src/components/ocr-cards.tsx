import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { Modal } from "./modal";
import { ProductPicker } from "./product-picker";
import { Originals, type Original } from "./ocr-people";

export type Card = { name: string; designation: string | null; company: string | null; phone: string | null; altPhone: string | null; email: string | null; city: string | null; address: string | null; branch: string | null; branchAddress: string | null; products: string[]; lenderId: string };
export type Lender = { id: string; name: string };
type Saved = { results: { name: string; lender: string | null; status: "added" | "updated" | "skipped"; message?: string }[] };
type Item = Card & { key: number; on: boolean };

const FIELDS = [["name", "Name *"], ["designation", "Designation"], ["company", "Company on the card"], ["phone", "Mobile"], ["altPhone", "Other number"], ["email", "Email"], ["city", "City"], ["branch", "Branch"], ["address", "Business address"], ["branchAddress", "Branch address"]] as const;

/** Visiting cards read from an upload: correct anything, choose the lender, tick which to save, or merge two sides of one card. */
export function OcrCards({ cards, lenders, original, onClose, readings = [] }: { readings?: string[]; cards: Card[]; lenders: Lender[]; original: Original; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [showOriginal, setShowOriginal] = useState(true);
  const [items, setItems] = useState<Item[]>(() => cards.map((c, key) => ({ ...c, products: c.products ?? [], key, on: true })));
  const ticked = items.filter((i) => i.on);
  const change = (key: number, patch: Partial<Item>) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const save = useMutation({
    mutationFn: () => api<Saved>("/lender-offers/import/cards", { method: "POST", body: JSON.stringify({ readings, cards: ticked.map(({ key: _k, on: _o, ...c }) => c) }) }),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["lenders"] }); void queryClient.invalidateQueries({ queryKey: ["lender-offers"] }); },
  });
  const mergeTicked = () => {
    const [first, ...rest] = ticked;
    const one: Item = { ...first! };
    for (const c of rest) {
      if (c.phone && one.phone && c.phone !== one.phone && !one.altPhone) one.altPhone = c.phone;
      for (const [k] of FIELDS) if (!one[k] && c[k]) one[k] = c[k]!;
      one.products = [...new Set([...one.products, ...c.products])];
      if (!one.lenderId) one.lenderId = c.lenderId;
    }
    setItems((all) => all.filter((i) => !i.on || i.key === first!.key).map((i) => (i.key === first!.key ? one : i)));
  };

  if (save.data) {
    return (
      <Modal title="Done" onClose={onClose}>
        <ul className="space-y-1 text-[13px]">
          {save.data.results.map((r, i) => <li key={i}><b>{r.name}</b> <span className="text-muted">{r.status === "skipped" ? `skipped: ${r.message}` : `${r.status} under ${r.lender}`}</span></li>)}
        </ul>
      </Modal>
    );
  }

  return (
    <Modal title={`${items.length} visiting card${items.length === 1 ? "" : "s"} read`} subtitle="Check each one, choose the lender, and tick which to save." onClose={() => !save.isPending && onClose()} maxWidth={showOriginal ? "max-w-6xl" : "max-w-3xl"}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-[13px] font-semibold text-navy">
          <input type="checkbox" checked={ticked.length === items.length} onChange={(e) => setItems(items.map((i) => ({ ...i, on: e.target.checked })))} /> Select all
        </label>
        <button type="button" className="btn-ghost" onClick={() => setShowOriginal(!showOriginal)}>{showOriginal ? "Hide the original" : "Show the original"}</button>
      </div>
      <div className={showOriginal ? "grid gap-3 lg:grid-cols-[3fr_2fr]" : ""}>
        <div className="max-h-[62vh] space-y-2 overflow-y-auto pr-1">
          {items.map((i) => (
            <div key={i.key} className="flex items-start gap-2 rounded-lg border border-line p-3">
              <input type="checkbox" className="mt-2.5" checked={i.on} onChange={(e) => change(i.key, { on: e.target.checked })} aria-label={`Select ${i.name}`} />
              <div className="grid flex-1 gap-2 sm:grid-cols-2">
                {FIELDS.map(([k, label]) => <input key={k} className={`field ${k === "address" || k === "branchAddress" ? "sm:col-span-2" : ""}`} value={i[k] ?? ""} placeholder={label} aria-label={label} onChange={(e) => change(i.key, { [k]: e.target.value })} />)}
                <div className="sm:col-span-2"><ProductPicker value={i.products} onChange={(products) => change(i.key, { products })} /></div>
                <select className="field" value={i.lenderId} aria-label="Lender" onChange={(e) => change(i.key, { lenderId: e.target.value })}>
                  <option value="">Choose the lender *</option>
                  {lenders.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </div>
            </div>
          ))}
        </div>
        {showOriginal && <Originals original={original} />}
      </div>
      {save.isError && <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(save.error as Error).message}</p>}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button type="button" className="btn-ghost" disabled={ticked.length < 2 || save.isPending} onClick={mergeTicked}>Merge ticked into one</button>
        <button type="button" className="btn-primary" disabled={!ticked.length || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : `Save ${ticked.length} card${ticked.length === 1 ? "" : "s"}`}</button>
      </div>
    </Modal>
  );
}
