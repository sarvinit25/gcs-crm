import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2, Plus, X } from "lucide-react";
import { api } from "../lib/api";
import { formatAmount } from "../lib/format";

type Product = { id: string; name: string };
type Requirement = { id: string; productName: string; amount: string | null };

/** Every loan the client asked for, each with its own amount. Staff can add a loan or take one off. */
export function LeadRequirements({ leadId, requirements, onChanged }: { leadId: string; requirements: Requirement[]; onChanged: () => void }) {
  const products = useQuery({ queryKey: ["loan-products"], queryFn: () => api<Product[]>("/loan-products") });
  const [productId, setProductId] = useState("");
  const [amount, setAmount] = useState("");
  const add = useMutation({
    mutationFn: () => api(`/leads/${leadId}/requirements`, { method: "POST", body: JSON.stringify({ loanProductId: productId, ...(amount.trim() && { amount: Number(amount.replace(/[^\d.]/g, "")) }) }) }),
    onSuccess: () => {
      setProductId("");
      setAmount("");
      onChanged();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/leads/${leadId}/requirements/${id}`, { method: "DELETE" }),
    onSuccess: onChanged,
  });
  const error = (add.error ?? remove.error) as Error | null;

  return (
    <div className="mt-1">
      <p className="text-[11px] font-semibold text-muted">Loans asked for</p>
      <ul className="mt-1 space-y-1">
        {requirements.length === 0 && <li className="text-[12px] text-muted">None recorded yet.</li>}
        {requirements.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-2 rounded-md bg-bg-light px-2.5 py-1.5 text-[13px]">
            <span className="font-semibold text-navy">{r.productName}</span>
            <span className="flex items-center gap-2">
              <span className="font-semibold">{r.amount ? formatAmount(r.amount) : <span className="font-normal text-muted">amount not given</span>}</span>
              <button type="button" onClick={() => remove.mutate(r.id)} disabled={remove.isPending} className="text-muted hover:text-red-600" aria-label={`Remove ${r.productName}`}>
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          </li>
        ))}
      </ul>
      <form
        className="mt-2 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (productId) add.mutate();
        }}
      >
        <select value={productId} onChange={(e) => setProductId(e.target.value)} className="field w-52 font-normal" aria-label="Loan to add">
          <option value="">Add another loan…</option>
          {products.data?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" placeholder="Amount in ₹" className="field w-36 font-normal" aria-label="Amount" />
        <button type="submit" disabled={!productId || add.isPending} className="btn-ghost">
          {add.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add
        </button>
      </form>
      {error && <p className="mt-1 text-[11px] text-red-600">{error.message}</p>}
    </div>
  );
}
