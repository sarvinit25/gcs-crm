import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { api } from "../lib/api";
import { Modal } from "./modal";
import { ask } from "./confirm";

type Conflict = { key: string; program: string; label: string; held: string; flyer: string };
type Preview = {
  into: { id: string; name: string };
  policies: { slug: string; product: string; changes: string[]; conflicts: Conflict[] }[];
  counts: { contacts: number; codes: number; branches: number; files: number; outcomes: number; flyers: number };
};

/** Merges a duplicate lender into the one to keep: shows what moves and what differs before anything changes. */
export function LenderMergeModal({ from, onClose }: { from: { id: string; name: string }; onClose: () => void }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [into, setInto] = useState("");
  const [replace, setReplace] = useState<Set<string>>(new Set());
  const lenders = useQuery({ queryKey: ["lenders", "assignable"], queryFn: () => api<{ id: string; name: string }[]>("/lenders/assignable") });
  const preview = useQuery({ queryKey: ["lender-merge", from.id, into], queryFn: () => api<Preview>(`/lenders/${from.id}/merge-into/${into}`), enabled: Boolean(into) });
  const merge = useMutation({
    mutationFn: () => api(`/lenders/${from.id}/merge-into/${into}`, { method: "POST", body: JSON.stringify({ replace: [...replace] }) }),
    onSuccess: () => { void queryClient.invalidateQueries(); onClose(); void navigate({ to: "/lenders/$lenderId", params: { lenderId: into } }); },
  });
  const p = preview.data;
  const conflicts = p?.policies.flatMap((x) => x.conflicts.map((c) => ({ ...c, product: x.product }))) ?? [];

  return (
    <Modal title={`Merge ${from.name} into another lender`} subtitle={`${from.name} is switched off afterwards. It stays under Inactive for 15 days, then it is removed.`} onClose={onClose} maxWidth="max-w-3xl">
      <div className="grid gap-4 text-[13px]">
        <label className="grid gap-1 font-semibold text-navy">Lender to keep
          <select className="field font-normal" value={into} onChange={(e) => { setInto(e.target.value); setReplace(new Set()); }}>
            <option value="">Choose a lender</option>
            {(lenders.data ?? []).filter((x) => x.id !== from.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        {preview.isFetching && <Loader2 className="h-5 w-5 animate-spin text-muted" />}
        {p && (
          <>
            <p>Moves to <strong>{p.into.name}</strong>: {p.counts.contacts} contact(s), {p.counts.codes} code(s), {p.counts.branches} branch(es), {p.counts.files} loan file(s), {p.counts.flyers} flyer(s).</p>
            {p.policies.map((x) => (
              <div key={x.slug} className="rounded-md bg-bg-light px-3 py-2">
                <p className="font-semibold text-navy">{x.product}</p>
                <ul className="mt-1 list-disc pl-5 text-muted">{(x.changes.length ? x.changes : ["Nothing new to add"]).map((c) => <li key={c}>{c}</li>)}</ul>
              </div>
            ))}
            {conflicts.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-amber-300">
                <p className="border-b border-amber-300 bg-amber-50 px-3 py-2 font-bold text-amber-900">These differ. Tick the ones to take from {from.name}; the rest stay as {p.into.name} has them.</p>
                <table className="data-table">
                  <thead><tr><th>Take</th><th>Loan type</th><th>Program</th><th>Detail</th><th>{p.into.name}</th><th>{from.name}</th></tr></thead>
                  <tbody>
                    {conflicts.map((c) => (
                      <tr key={c.key}>
                        <td><input type="checkbox" aria-label={`Take ${c.label} from ${from.name}`} checked={replace.has(c.key)} onChange={() => { const next = new Set(replace); if (!next.delete(c.key)) next.add(c.key); setReplace(next); }} /></td>
                        <td className="wrap">{c.product}</td><td className="wrap">{c.program}</td><td>{c.label}</td><td className="wrap text-muted">{c.held}</td><td className="wrap">{c.flyer}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">Changed policies are marked <strong>not yet verified</strong> until someone checks them.</p>
          </>
        )}
        {(preview.isError || merge.isError) && <p className="rounded-md bg-red-50 px-3 py-2 text-red-700">{((merge.error ?? preview.error) as Error).message}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" disabled={!p || merge.isPending} onClick={async () => (await ask(`Merge ${from.name} into ${p!.into.name}?`)) && merge.mutate()}>
            {merge.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Merge
          </button>
        </div>
      </div>
    </Modal>
  );
}
