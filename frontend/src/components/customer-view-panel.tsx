import { useEffect, useState } from "react";
import { Eye, Loader2 } from "lucide-react";
import { APPLICATION_STATUS_LABEL, type ApplicationDetail, type ApplicationStatus } from "../lib/types";

const PARTS: { key: string; label: string; from: ApplicationStatus[] }[] = [
  { key: "lender", label: "Lender name", from: ["BANK_LOGIN", "UNDER_REVIEW", "SANCTIONED", "DISBURSED"] },
  { key: "bankLogin", label: "Bank login date and reference", from: ["BANK_LOGIN", "UNDER_REVIEW", "SANCTIONED", "DISBURSED"] },
  { key: "sanctionStatus", label: "Sanction progress (technical, financial, legal)", from: ["UNDER_REVIEW", "SANCTIONED", "DISBURSED"] },
  { key: "sanctionTerms", label: "Sanctioned amount, rate, tenure and validity", from: ["SANCTIONED", "DISBURSED"] },
  { key: "disbursements", label: "Disbursals", from: ["DISBURSED"] },
  { key: "rejectionReason", label: "Why it was rejected", from: ["REJECTED"] },
];

/** Staff choose what the customer sees in their portal. The stage, loan type and amount asked are always shown. */
export function CustomerViewPanel({ app, busy, onSave }: { app: ApplicationDetail; busy: boolean; onSave: (parts: string[]) => void }) {
  const saved = app.portalShared ?? [];
  const [picked, setPicked] = useState<string[]>(saved);
  const key = saved.join(",");
  useEffect(() => setPicked(key ? key.split(",") : []), [key]);
  const changed = [...picked].sort().join(",") !== [...saved].sort().join(",");
  const toggle = (part: string) => setPicked((p) => (p.includes(part) ? p.filter((x) => x !== part) : [...p, part]));
  // the reason can be offered only on a rejected file
  const offered = PARTS.filter((p) => p.key !== "rejectionReason" || app.status === "REJECTED");

  return (
    <section id="customer-view" className="card p-5">
      <h2 className="flex items-center gap-2 text-sm font-bold text-navy">
        <Eye className="h-4 w-4" /> What the customer can see
      </h2>
      <p className="mt-1 text-[12px] text-muted">
        Always shown: the stage ({APPLICATION_STATUS_LABEL[app.status]}), loan type and amount asked. Tick what else to show at this stage.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {offered.map((p) => (
          <label key={p.key} className="flex items-start gap-2 text-[13px] text-ink">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={picked.includes(p.key)} onChange={() => toggle(p.key)} />
            <span>
              {p.label}
              {p.from.includes(app.status) && !picked.includes(p.key) && <span className="ml-1 text-[11px] text-gold-dark">(usual at this stage)</span>}
              {saved.includes(p.key) && <span className="ml-1 text-[11px] font-semibold text-emerald-700">Showing</span>}
            </span>
          </label>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn-primary" disabled={!changed || busy} onClick={() => onSave(picked)}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />} Show these to the customer
        </button>
        <button type="button" className="btn-ghost" onClick={() => setPicked([...new Set([...picked, ...offered.filter((p) => p.from.includes(app.status)).map((p) => p.key)])])}>
          Tick the usual ones
        </button>
        {saved.length > 0 && (
          <button type="button" className="btn-ghost" disabled={busy} onClick={() => { setPicked([]); onSave([]); }}>
            Hide all
          </button>
        )}
      </div>
    </section>
  );
}
