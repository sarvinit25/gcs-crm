import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { api } from "../lib/api";
import { formatDate } from "../lib/format";

type Request = { id: string; leadNo: number; name: string; phone: string; createdAt: string; notes: string | null };

/** The last value a repeat enquiry wrote for this label, e.g. "Stage: payment submitted | Bureau: ...". */
const said = (notes: string | null, label: string) => [...(notes ?? "").matchAll(new RegExp(`${label}:\s*([^|\n]+)`, "g"))].pop()?.[1].trim() ?? "—";

/** People who asked for their credit report on the website. */
export function CibilRequests() {
  const q = useQuery({ queryKey: ["leads", "cibil-requests"], queryFn: () => api<{ items: Request[]; total: number }>("/leads?source=cibil-report-request") });
  if (!q.data) return q.isError ? <p className="text-[13px] font-medium text-red-700">{(q.error as Error).message}</p> : null;

  return (
    <section className="card p-4">
      <h2 className="text-sm font-bold text-navy">Website CIBIL requests ({q.data.total})</h2>
      <p className="mt-0.5 text-[12px] text-muted">Newest first. "Payment submitted" is what the person told us: check the money has arrived before pulling a report.</p>
      {q.data.items.length === 0 ? (
        <p className="mt-3 text-[13px] text-muted">No requests yet.</p>
      ) : (
        <div className="mt-3 max-h-80 overflow-auto rounded-lg border border-line">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-line bg-bg-light/60 text-[11px] tracking-wide text-muted uppercase">
              <tr>{["Name", "Asked on", "Bureau", "Stage"].map((h) => <th key={h} className="px-3 py-2 font-bold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {q.data.items.map((r) => (
                <tr key={r.id} className="border-b border-line/70 align-top last:border-0">
                  <td className="px-3 py-2">
                    <Link to="/leads/$leadId" params={{ leadId: r.id }} className="font-semibold text-navy underline-offset-2 hover:underline">{r.name}</Link>
                    <p className="text-[12px] text-muted">{r.phone} · Lead #{r.leadNo}</p>
                  </td>
                  <td className="px-3 py-2">{formatDate(r.createdAt)}</td>
                  <td className="px-3 py-2">{said(r.notes, "Bureau")}</td>
                  <td className="px-3 py-2">{said(r.notes, "Stage")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
