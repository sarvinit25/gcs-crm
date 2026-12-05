import { api } from "../lib/api";
import { formatAmount, formatDate } from "../lib/format";
import { EXTRA_SOURCE_LABEL } from "../lib/types";
import type { Commission } from "../lib/types";

/** One commission set out line by line: what comes in, who it goes to, what has moved, and what stays with GCS. */
export function CommissionStatement({ commission }: { commission: Commission }) {
  const gross = Number(commission.grossAmount);
  const received = Number(commission.receivedAmount ?? (commission.status === "PAID" ? gross : 0));
  const incoming = [
    { what: "Commission from lender", amount: gross, done: received, dates: (commission.receipts ?? []).map((p) => `${formatDate(p.receivedAt)}: ${formatAmount(p.amount)}${p.reference ? ` (ref ${p.reference})` : ""}`) },
    ...commission.extras.map((e) => ({ what: `Extra: ${EXTRA_SOURCE_LABEL[e.source]}${e.note ? ` (${e.note})` : ""}`, amount: Number(e.amount), done: e.status === "PAID" ? Number(e.amount) : 0, dates: e.receivedAt ? [formatDate(e.receivedAt)] : [] })),
  ];
  const openProof = async (id: string) => {
    const { url } = await api<{ url: string }>(`/commissions/${commission.id}/payments/${id}/proof`);
    window.open(url, "_blank", "noopener");
  };
  const outgoing = commission.splits.map((s) => ({
    proofs: (s.payments ?? []).filter((p) => p.proofName),
    what: `${s.user?.name ?? s.sourcingPartner?.name ?? "—"} · ${s.user ? "Staff" : "Partner"}${s.stakeholderRole ? `, ${s.stakeholderRole}` : ""} · ${Number(s.sharePercent)}%`,
    amount: Number(s.amount),
    done: s.status === "PAID" ? Number(s.amount) : (s.payments ?? []).reduce((t, p) => t + Number(p.amount), 0),
    dates: (s.payments ?? []).map((p) => `${formatDate(p.paidAt)}: ${formatAmount(p.amount)}${p.reference ? ` (ref ${p.reference})` : ""}${p.fromAccount ? ` · from ${p.fromAccount}` : ""}${p.toAccount ? ` · into ${p.toAccount}` : ""}`),
  }));
  const sum = (rows: { amount: number; done: number }[], key: "amount" | "done") => rows.reduce((t, r) => t + r[key], 0);
  const left = sum(incoming, "amount") - sum(outgoing, "amount");
  const inHand = sum(incoming, "done") - sum(outgoing, "done");

  const rows = (list: (typeof incoming[number] & { proofs?: { id: string; paidAt: string }[] })[]) =>
    list.map((r, i) => (
      <tr key={i} className="border-t border-line/60 align-top">
        <td className="px-2 py-1.5">
          <span className="text-navy">{r.what}</span>
          {r.dates.map((d, j) => (
            <span key={j} className="block text-[11px] text-muted">{d}</span>
          ))}
          {r.proofs?.map((p) => (
            <button key={p.id} type="button" onClick={() => void openProof(p.id)} className="mr-2 text-[11px] font-semibold text-gold-dark underline hover:text-navy">
              Screenshot {formatDate(p.paidAt)}
            </button>
          ))}
        </td>
        <td className="px-2 py-1.5 text-right tabular-nums">{formatAmount(r.amount)}</td>
        <td className="px-2 py-1.5 text-right tabular-nums">{formatAmount(r.done)}</td>
        <td className="px-2 py-1.5 text-right tabular-nums">{formatAmount(Math.max(r.amount - r.done, 0))}</td>
      </tr>
    ));
  const total = (label: string, list: typeof incoming) => (
    <tr className="border-t border-line bg-bg-light/60 font-bold text-navy">
      <td className="px-2 py-1.5">{label}</td>
      <td className="px-2 py-1.5 text-right tabular-nums">{formatAmount(sum(list, "amount"))}</td>
      <td className="px-2 py-1.5 text-right tabular-nums">{formatAmount(sum(list, "done"))}</td>
      <td className="px-2 py-1.5 text-right tabular-nums">{formatAmount(Math.max(sum(list, "amount") - sum(list, "done"), 0))}</td>
    </tr>
  );
  const head = (title: string, done: string) => (
    <tr className="border-t border-line text-[10px] tracking-wide text-muted uppercase">
      <th className="px-2 py-1.5 text-left">{title}</th>
      <th className="px-2 py-1.5 text-right">Amount</th>
      <th className="px-2 py-1.5 text-right">{done}</th>
      <th className="px-2 py-1.5 text-right">Pending</th>
    </tr>
  );

  return (
    <div className="mt-3 overflow-x-auto rounded-lg border border-line bg-white">
      <table className="w-full text-[12px]">
        <tbody>
          {head("Money coming in", "Received")}
          {rows(incoming)}
          {total("Total earned", incoming)}
          {head("Money going out", "Paid")}
          {outgoing.length ? rows(outgoing) : (
            <tr className="border-t border-line/60"><td colSpan={4} className="px-2 py-1.5 text-muted">No share given to anyone.</td></tr>
          )}
          {total("Total to staff and partners", outgoing)}
        </tbody>
      </table>
      <div className="bg-navy px-3 py-2.5 text-white">
        <p className="flex justify-between gap-3 text-[14px] font-bold">
          <span>Left for GCS</span>
          <span className="tabular-nums">{formatAmount(left)}</span>
        </p>
        <p className="text-[11px] text-white/75">Total earned minus every share. In hand today (received minus paid out): {formatAmount(inHand)}. Taxes such as GST and TDS are not taken off.</p>
      </div>
    </div>
  );
}
