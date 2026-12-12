import { hasAllWords } from "../lib/words";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDateTime } from "../lib/format";
import { Modal } from "./modal";

type Request = { id: string; name: string; phone: string; email: string | null; receivedAt: string; detail: string | null; lead: { id: string; leadNo: number; cibilScore: number | null } | null };

/** The website sends its answers as "Label: value | Label: value". */
const answers = (detail: string | null) =>
  (detail ?? "")
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const at = part.indexOf(":");
      return at > 0 ? [part.slice(0, at), part.slice(at + 1).trim()] : ["Note", part];
    });
const said = (r: Request, label: string) => answers(r.detail).find(([l]) => l === label)?.[1] ?? "—";

/** Under 650 is red, 650 to 699 amber, 700 and above green. */
const scoreTone = (n: number | null | undefined) => (!n ? "text-navy" : n < 650 ? "text-red-600" : n < 700 ? "text-amber-600" : "text-emerald-600");

/** The score is kept on the person's CAM, so it works before there is any application. */
function RecordScore({ leadId, current, done }: { leadId: string; current: number | null; done: () => void }) {
  const queryClient = useQueryClient();
  const [score, setScore] = useState(current ? String(current) : "");
  const [date, setDate] = useState(new Date().toLocaleDateString("en-CA"));
  const [file, setFile] = useState<File | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      // the report first, so a file that is refused leaves nothing half recorded
      if (file) {
        const body = new FormData();
        body.append("file", file);
        body.append("caption", `CIBIL report dated ${date}`);
        await api(`/leads/${leadId}/files`, { method: "POST", body });
      }
      return api(`/leads/${leadId}/cam`, { method: "PUT", body: JSON.stringify({ data: { obligations: { cibilScore: Number(score), cibilDate: date } } }) });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["cibil-requests"] });
      done();
    },
  });
  return (
    <form
      className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <label className="text-[12px] font-semibold text-navy">
        CIBIL score *
        <input className="field mt-1 w-28" type="number" min={300} max={900} required value={score} onChange={(e) => setScore(e.target.value)} />
      </label>
      <label className="text-[12px] font-semibold text-navy">
        Report date *
        <input className="field mt-1 w-40" type="date" required max={new Date().toLocaleDateString("en-CA")} value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className="w-full text-[12px] font-semibold text-navy">
        CIBIL report (PDF or picture), saved to the lead's files
        <input className="field mt-1" type="file" accept=".pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <button className="btn-primary" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save score"}</button>
      {save.isError && <p className="w-full text-[12px] font-medium text-red-700">{(save.error as Error).message}</p>}
    </form>
  );
}

/** Every credit report request sent from the website, including repeats from people already in the CRM. */
export function CibilRequests() {
  const { user } = useAuth();
  const allowed = user?.role === "ADMIN" || user?.role === "MANAGER";
  const [open, setOpen] = useState<Request | null>(null);
  const [search, setSearch] = useState("");
  const q = useQuery({
    queryKey: ["cibil-requests"],
    queryFn: () => api<{ items: Request[]; total: number }>("/website-submissions?form=cibil-report-request&pageSize=100"),
    enabled: allowed,
  });
  if (!q.data) return q.isError ? <p className="text-[13px] font-medium text-red-700">{(q.error as Error).message}</p> : null;

  // name, phone, email, lead number, payment number or anything else that was sent
  const word = search.trim().toLowerCase();
  const shown = q.data.items.filter((r) => !word || hasAllWords([r.name, r.phone, r.email, r.detail, r.lead && `#${r.lead.leadNo}`].join(" "), word));

  return (
    <section className="card p-4">
      <h2 className="text-sm font-bold text-navy">Website CIBIL requests ({q.data.total})</h2>
      <p className="mt-0.5 text-[12px] text-muted">Newest first. Tap a request to see what was sent. "Payment submitted" is what the person told us: check the money has arrived before pulling a report.</p>
      <input className="field mt-3 w-full max-w-sm" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone, email or UTR number" aria-label="Search CIBIL requests" />
      {word && <p className="mt-1 text-[12px] text-muted">{shown.length} found</p>}
      {q.data.items.length === 0 ? (
        <p className="mt-3 text-[13px] text-muted">No requests yet.</p>
      ) : (
        <div className="mt-3 max-h-80 overflow-auto rounded-lg border border-line">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-line bg-bg-light/60 text-[11px] tracking-wide text-muted uppercase">
              <tr>{["Name", "Sent on", "Bureau", "Stage", "UTR (payment no.)", "Score"].map((h) => <th key={h} className="px-3 py-2 font-bold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} onClick={() => setOpen(r)} className="cursor-pointer border-b border-line/70 align-top last:border-0 hover:bg-bg-light/60">
                  <td className="px-3 py-2">
                    <button type="button" className="font-semibold text-navy underline-offset-2 hover:underline">{r.name}</button>
                    <p className="text-[12px] text-muted">{r.phone}</p>
                  </td>
                  <td className="px-3 py-2">{formatDateTime(r.receivedAt)}</td>
                  <td className="px-3 py-2">{said(r, "Bureau")}</td>
                  <td className="px-3 py-2">{said(r, "Stage")}</td>
                  <td className="px-3 py-2">
                    <span className="font-mono">{said(r, "UTR")}</span>
                    {said(r, "Paid") !== "—" && <p className="text-[12px] text-muted">{said(r, "Paid")}</p>}
                  </td>
                  <td className={`px-3 py-2 font-bold ${scoreTone(r.lead?.cibilScore)}`}>{r.lead?.cibilScore ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && (
        <Modal title={open.name} subtitle={`Credit report request · ${formatDateTime(open.receivedAt)}${open.lead ? ` · Lead #${open.lead.leadNo}` : ""}`} onClose={() => setOpen(null)} maxWidth="max-w-lg">
          <dl className="space-y-2 text-[13px]">
            {[["Phone", open.phone], ["Email", open.email ?? "—"], ...answers(open.detail)].map(([label, value], i) => (
              <div key={i} className="grid grid-cols-3 gap-3 border-b border-line/60 pb-2">
                <dt className="font-semibold text-muted">{label}</dt>
                <dd className="col-span-2 break-words text-navy">{value}</dd>
              </div>
            ))}
          </dl>
          {open.lead && <RecordScore key={open.id} leadId={open.lead.id} current={open.lead.cibilScore} done={() => setOpen(null)} />}
        </Modal>
      )}
    </section>
  );
}
