import { exact } from "../lib/exact";
import { ask } from "./confirm";
import { CommissionStatement } from "./commission-statement";
import { dsaSummary, type DsaOption } from "./best-dsa";
import { SelectWithOther } from "./select-with-other";
import { withNote } from "../lib/other-label";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
import clsx from "clsx";
import { api } from "../lib/api";
import { formatAmount, formatDate } from "../lib/format";
import {
  COMMISSION_STATUS_LABEL,
  EXTRA_SOURCE_LABEL,
  type Commission,
  type ExtraCommissionSource,
  type PayoutStatus,
  type Sanction,
} from "../lib/types";
import { Modal } from "./modal";
import { DatePicker } from "./date-picker";

type Assignable = { id: string; name: string };
type PartnerOption = { id: string; name: string };
type SplitRow = {
  kind: "user" | "partner";
  id: string;
  mode: "percent" | "amount";
  value: string;
  stakeholderRole: string;
};
type ExtraRow = { source: ExtraCommissionSource; amount: string; note: string; sourceOther?: string };

export const STATUS_STYLE: Record<PayoutStatus, string> = {
  PENDING: "bg-slate-100 text-slate-600",
  CLAIMED: "bg-amber-50 text-amber-700",
  PARTIAL: "bg-sky-50 text-sky-700",
  PAID: "bg-emerald-50 text-emerald-700",
};

export const SPLIT_STATUS_LABEL: Record<PayoutStatus, string> = {
  PENDING: "Pending",
  CLAIMED: "Pending",
  PARTIAL: "Partly completed",
  PAID: "Completed",
};

const STAKEHOLDER_ROLES = ["Lead Creator", "RO", "Sales Manager", "Manager"];
const EXTRA_SOURCES = Object.keys(EXTRA_SOURCE_LABEL) as ExtraCommissionSource[];

const today = () => new Date().toISOString().slice(0, 10);
const round = (n: number) => Math.round(n * 100);

/**
 * Recorded per-disbursement — what the lender pays GCS on a payout (a rate or a
 * flat sum), any extra earnings, how it is split, and where the claim stands:
 * due → claimed → received.
 */
export function CommissionBlock({
  applicationId,
  disbursementId,
  amount,
  commission,
  expected,
}: {
  applicationId: string;
  disbursementId: string;
  amount: string | number;
  commission: Commission | null | undefined;
  /** A rate to offer when the sanction carries none, e.g. the lender's usual one. */
  expected?: { rate: number; from: string } | null;
}) {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [dialog, setDialog] = useState<"claim" | "part" | "receive" | "extra" | "details" | "gst" | null>(null);
  const [editing, setEditing] = useState<Commission["splits"][number] | null>(null);
  const [grossMode, setGrossMode] = useState<"rate" | "amount">("rate");
  const [grossValue, setGrossValue] = useState("");
  const [corporateDsa, setCorporateDsa] = useState("");
  const [bankRate, setBankRate] = useState("");
  const [rows, setRows] = useState<SplitRow[]>([
    { kind: "user", id: "", mode: "percent", value: "", stakeholderRole: "" },
  ]);
  const [extras, setExtras] = useState<ExtraRow[]>([]);
  const [paying, setPaying] = useState<Commission["splits"][number] | null>(null);

  const staffQuery = useQuery({
    queryKey: ["team-assignable"],
    queryFn: () => api<Assignable[]>("/team/assignable"),
    enabled: showForm,
  });
  const partnersQuery = useQuery({
    queryKey: ["partners", { includeInactive: false }],
    queryFn: () => api<PartnerOption[]>("/partners?includeInactive=false"),
    enabled: showForm,
  });
  // The rate agreed at sanction time, offered as the starting point.
  const sanction = useQuery({
    queryKey: ["sanction", applicationId],
    queryFn: () => api<Sanction | null>(`/applications/${applicationId}/sanction`),
    enabled: showForm,
  });

  // What each partner DSA would pass on for this lender; the one chosen on the file fills the rate in.
  const dsa = useQuery({
    queryKey: ["dsa-application", applicationId],
    queryFn: () => api<{ lender: string | null; selected: string | null; options: DsaOption[] }>(`/dsa-partners/for-application/${applicationId}`),
    enabled: showForm,
  });
  const [dsaPick, setDsaPick] = useState<number | null>(null);
  const dsaOptions = (dsa.data?.options ?? []).filter((o) => o.ourRate !== null);
  const pickDsa = (i: number) => {
    const o = dsaOptions[i];
    setDsaPick(o ? i : null);
    if (!o) return;
    setGrossMode("rate");
    setGrossValue(String(o.ourRate));
    // the file records which partner it went through
    void api(`/applications/${applicationId}`, { method: "PATCH", body: JSON.stringify({ dsaChannel: o.partner }) }).then(() =>
      queryClient.invalidateQueries({ queryKey: ["application", applicationId] }),
    );
  };
  useEffect(() => {
    // only when exactly one line of the file's partner applies; with more, a person chooses
    const own = dsaOptions.flatMap((o, i) => (o.partner === dsa.data?.selected ? [i] : []));
    if (own.length === 1 && !grossValue) {
      setDsaPick(own[0]);
      setGrossValue(String(dsaOptions[own[0]].ourRate));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dsa.data]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["disbursements", applicationId] });
    void queryClient.invalidateQueries({ queryKey: ["money-trail", applicationId] });
    void queryClient.invalidateQueries({ queryKey: ["commissions"] });
    void queryClient.invalidateQueries({ queryKey: ["commission-overview"] });
  };

  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api(`/disbursements/${disbursementId}/commission`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      setShowForm(false);
      invalidate();
    },
  });

  const send = useMutation({
    mutationFn: ({ path, method, body, form }: { path: string; method: string; body?: Record<string, unknown>; form?: FormData }) =>
      api(path, { method, ...(body && { body: JSON.stringify(body) }), ...(form && { body: form }) }),
    onSuccess: () => {
      setDialog(null);
      invalidate();
    },
  });

  const base = commission ? `/commissions/${commission.id}` : "";
  const gross = Number(commission?.grossAmount ?? 0);
  const received = Number(commission?.receivedAmount ?? (commission?.status === "PAID" ? gross : 0));
  const outstanding = Math.max(gross - received, 0);

  const gstDue = Math.round(gross * Number(commission?.gstRate ?? 18)) / 100;
  const gstIn = Number(commission?.gstReceivedAmount ?? 0);
  const payments = commission?.receipts ?? [];
  const paymentsTotal = payments.reduce((sum, p) => sum + Number(p.amount), 0);

  const paidOn = (s: Commission["splits"][number]) =>
    s.status === "PAID" ? Number(s.amount) - Number(s.tdsAmount ?? 0) : (s.payments ?? []).reduce((t, p) => t + Number(p.amount), 0);
  const nameOf = (s: Commission["splits"][number]) => s.user?.name ?? s.sourcingPartner?.name ?? "—";

  const payout = Number(amount);
  const offered =
    sanction.data?.commissionPercent != null
      ? { rate: Number(sanction.data.commissionPercent), from: "sanction" }
      : expected;
  const grossPreview =
    grossMode === "rate" ? (payout * (Number(grossValue) || 0)) / 100 : Number(grossValue) || 0;
  const splitAmount = (r: SplitRow) =>
    r.mode === "percent" ? (grossPreview * (Number(r.value) || 0)) / 100 : Number(r.value) || 0;
  const splitTotal = rows.reduce((sum, r) => sum + splitAmount(r), 0);

  if (commission) {
    const extrasTotal = commission.extras.reduce((sum, e) => sum + Number(e.amount), 0);
    return (
      <div className="mt-2 rounded-lg border border-gold/20 bg-gold-pale/20 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12px] font-bold text-navy">
            Commission {formatAmount(commission.grossAmount)}
            <span className="ml-1.5 font-normal text-muted">({commission.grossRate}%)</span>
          </p>
          <span className={clsx("rounded-full px-2 py-0.5 text-[10px] font-bold", STATUS_STYLE[commission.status])}>
            {COMMISSION_STATUS_LABEL[commission.status]}
          </span>
        </div>

        <p className="mt-1 text-[12px] text-muted">
          {commission.claimedAt && `Claimed ${formatDate(commission.claimedAt)}`}
          {commission.claimNote && ` — ${commission.claimNote}`}
          {received > 0 &&
            `${commission.claimedAt ? " · " : ""}Received ${formatAmount(received)} of ${formatAmount(gross)}${
              commission.receivedAt ? ` (last ${formatDate(commission.receivedAt)})` : ""
            }${commission.receivedRef ? ` · ref ${commission.receivedRef}` : ""}`}
        </p>

        <TaxPanel commission={commission} gross={gross} onDetails={() => setDialog("details")} onGst={() => setDialog("gst")} />

        <div className="mt-2 flex flex-wrap items-center gap-2">
          {commission.status === "PENDING" && (
            <button onClick={() => setDialog("claim")} className="btn-ghost !py-1 text-[12px]">
              Claim from lender
            </button>
          )}
          {commission.status !== "PAID" && (
            <>
              <button onClick={() => setDialog("part")} className="btn-ghost !py-1 text-[12px]">
                Add part received
              </button>
              <button onClick={() => setDialog("receive")} className="btn-ghost !py-1 text-[12px]">
                Mark fully received
              </button>
            </>
          )}
          <button
            onClick={() =>
              send.mutate({
                path: base,
                method: "PATCH",
                body: {
                  status:
                    commission.status === "PENDING"
                      ? "CLAIMED"
                      : commission.status === "CLAIMED"
                        ? "PARTIAL"
                        : commission.status === "PARTIAL"
                          ? "PAID"
                          : "PENDING",
                },
              })
            }
            title="Move the status by hand — for correcting a mistake"
            className="text-[11px] text-muted underline decoration-dotted hover:text-navy"
          >
            correct status
          </button>
        </div>
        {send.isError && <p className="mt-1 text-[12px] text-red-600">{(send.error as Error).message}</p>}

        {(received > 0 || payments.length > 0) && (
          <div className="mt-3 border-t border-gold/20 pt-2">
            <p className="text-[11px] font-bold tracking-wide text-muted uppercase">
              Payments received · {formatAmount(outstanding)} pending
            </p>
            <ul className="mt-1 space-y-0.5 text-[12px] text-muted">
              {received - paymentsTotal > 0.009 && <li>{formatAmount(received - paymentsTotal)} recorded earlier</li>}
              {payments.map((p) => (
                <li key={p.id}>
                  {formatDate(p.receivedAt)} · <span className="font-semibold text-navy">{Number(p.amount) > 0 ? formatAmount(p.amount) : "GST only"}</span>
                  {Number(p.tds) > 0 && ` · TDS ${formatAmount(p.tds ?? 0)} held`}
                  {Number(p.gst) > 0 && ` · GST ${formatAmount(p.gst ?? 0)}`}
                  {p.reference && ` · ref ${p.reference}`}
                  {commission.splits.length > 0 && gross > 0 && (
                    <span className="block pl-3">
                      Share of this payment:{" "}
                      {commission.splits.map((s) => `${nameOf(s)} ${formatAmount((Number(s.amount) * Number(p.amount)) / gross)}`).join(" · ")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-3 border-t border-gold/20 pt-2">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold tracking-wide text-muted uppercase">
              Extra commissions{extrasTotal > 0 && ` · ${formatAmount(extrasTotal)}`}
            </p>
            <button
              onClick={() => setDialog("extra")}
              className="text-[12px] font-semibold text-gold-dark hover:text-navy"
            >
              <Plus className="mr-0.5 inline h-3 w-3" /> Add source
            </button>
          </div>
          {commission.extras.length === 0 ? (
            <p className="mt-1 text-[12px] text-muted">
              None — subvention, insurance and cross-sell earnings go here.
            </p>
          ) : (
            <ul className="mt-1.5 space-y-1.5">
              {commission.extras.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-muted">
                    <span className="mr-1 rounded bg-navy/5 px-1.5 py-0.5 text-[10px] font-bold text-navy">
                      {withNote(EXTRA_SOURCE_LABEL[e.source], e.sourceOther)}
                    </span>
                    {formatAmount(e.amount)}
                    {e.note && ` · ${e.note}`}
                    {e.receivedAt && ` · received ${formatDate(e.receivedAt)}`}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <button
                      onClick={() =>
                        send.mutate({
                          path: `${base}/extras/${e.id}`,
                          method: "PATCH",
                          body: { status: e.status === "PAID" ? "PENDING" : "PAID" },
                        })
                      }
                      title={e.status === "PAID" ? "Mark as not yet received" : "Mark as received"}
                      className={clsx("rounded-full px-2 py-0.5 text-[10px] font-bold", STATUS_STYLE[e.status])}
                    >
                      {e.status === "PAID" ? "Received" : "Due"}
                    </button>
                    <button
                      onClick={() => send.mutate({ path: `${base}/extras/${e.id}`, method: "DELETE" })}
                      className="rounded p-1 text-muted hover:bg-red-50 hover:text-red-600"
                      title="Remove"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {commission.splits.length > 0 && (
          <div className="mt-3 border-t border-gold/20 pt-2">
            <p className="text-[11px] font-bold tracking-wide text-muted uppercase">Payouts</p>
            {gross > 0 && received > 0 && (
              <p className="mt-0.5 text-[11px] text-muted">
                Of {formatAmount(received)} received, GCS keeps{" "}
                {formatAmount((Math.max(gross - commission.splits.reduce((t, s) => t + Number(s.amount), 0), 0) * Math.min(received, gross)) / gross)}.
              </p>
            )}
            <ul className="mt-1.5 space-y-1.5">
              {commission.splits.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-muted">
                    {s.stakeholderRole && (
                      <span className="mr-1 rounded bg-navy/5 px-1.5 py-0.5 text-[10px] font-bold text-navy">
                        {s.stakeholderRole}
                      </span>
                    )}
                    {s.user?.name ?? s.sourcingPartner?.name ?? "—"} · {s.sharePercent}% ·{" "}
                    {formatAmount(s.amount)}
                    {gross > 0 && received > 0 && (
                      <span className="block">
                        From money received: {formatAmount((Number(s.amount) * Math.min(received, gross)) / gross)} · still to come:{" "}
                        {formatAmount((Number(s.amount) * outstanding) / gross)}
                      </span>
                    )}
                    {Number(s.tdsAmount) > 0 && (
                      <span className="block">
                        TDS {s.tdsRate}% {formatAmount(s.tdsAmount ?? 0)} held · net payable {formatAmount(Number(s.amount) - Number(s.tdsAmount))}
                      </span>
                    )}
                    {s.remarks && <span className="block italic">{s.remarks}</span>}
                    <span className="block font-semibold text-navy">
                      Paid {exact(paidOn(s))} · pending {exact(Math.max(Number(s.amount) - Number(s.tdsAmount ?? 0) - paidOn(s), 0))}
                    </span>
                    {(s.payments ?? []).map((p) => (
                      <span key={p.id} className="block pl-3">
                        {formatDate(p.paidAt)} · {formatAmount(p.amount)}
                        {p.reference && ` · ref ${p.reference}`}
                        <button
                          type="button"
                          className="ml-2 font-semibold text-red-600 underline"
                          onClick={async () => {
                            if (await ask(`Delete the payment of ${exact(p.amount)} to ${nameOf(s)}? You can then record it again correctly.`))
                              send.mutate({ path: `${base}/splits/${s.id}/payments/${p.id}`, method: "DELETE" });
                          }}
                        >
                          Remove
                        </button>
                      </span>
                    ))}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <button className="text-[11px] text-muted underline decoration-dotted hover:text-navy" onClick={() => setEditing(s)}>
                      TDS / remarks
                    </button>
                    {s.status !== "PAID" && (
                      <button className="btn-ghost !py-1 text-[11px]" onClick={() => setPaying(s)}>
                        Record payment
                      </button>
                    )}
                    <button
                      // Once payments are recorded the status follows them; by hand it only flips between to pay and paid.
                      disabled={(s.payments ?? []).length > 0}
                      title={(s.payments ?? []).length > 0 ? "Set by the payments recorded" : s.status === "PAID" ? "Mark as not paid" : "Mark as paid in full"}
                      onClick={() =>
                        send.mutate({
                          path: `${base}/splits/${s.id}`,
                          method: "PATCH",
                          body: { status: s.status === "PAID" ? "PENDING" : "PAID" },
                        })
                      }
                      className={clsx("rounded-full px-2 py-0.5 text-[10px] font-bold", STATUS_STYLE[s.status])}
                    >
                      {SPLIT_STATUS_LABEL[s.status]}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <CommissionStatement commission={commission} />

        {paying && (
          <LifecycleModal
            title={`Pay ${nameOf(paying)}`}
            subtitle={`${exact(Math.max(Number(paying.amount) - Number(paying.tdsAmount ?? 0) - paidOn(paying), 0))} still to be paid on this share (after TDS)`}
            submitLabel="Record payment"
            pending={send.isPending}
            error={send.isError ? (send.error as Error).message : undefined}
            onClose={() => setPaying(null)}
            onSubmit={(f) => {
              const body = new FormData();
              body.append("amount", String(f.get("amount")));
              if (f.get("date")) body.append("paidAt", new Date(f.get("date") as string).toISOString());
              for (const key of ["reference", "fromAccount", "toAccount"]) if (f.get(key)) body.append(key, String(f.get(key)));
              const file = f.get("file");
              if (file instanceof File && file.size) body.append("file", file);
              send.mutate({ path: `${base}/splits/${paying.id}/payments`, method: "POST", form: body }, { onSuccess: () => setPaying(null) });
            }}
          >
            <input name="amount" type="number" step="0.01" min={0.01} required placeholder="Amount paid" className="field" />
            <DatePicker name="date" defaultValue={today()} placeholder="Date paid" />
            <input name="reference" placeholder="UTR / reference" className="field" />
            <input name="fromAccount" maxLength={120} placeholder="Paid from (our bank account)" className="field" />
            <input name="toAccount" maxLength={120} placeholder="Received into (their bank account or UPI)" className="field" />
            <label className="block text-[12px] font-semibold text-navy">
              Payment screenshot
              <input name="file" type="file" accept=".pdf,image/*" className="field mt-1" />
            </label>
          </LifecycleModal>
        )}

        {dialog === "claim" && (
          <LifecycleModal
            title="Claim commission"
            subtitle={`Raise ${formatAmount(gross)} with the lender`}
            submitLabel="Mark as claimed"
            pending={send.isPending}
            error={send.isError ? (send.error as Error).message : undefined}
            onClose={() => setDialog(null)}
            onSubmit={(f) =>
              send.mutate({
                path: `${base}/claim`,
                method: "POST",
                body: {
                  claimedAt: f.get("date") ? new Date(f.get("date") as string).toISOString() : undefined,
                  note: (f.get("note") as string) || undefined,
                },
              })
            }
          >
            <DatePicker name="date" defaultValue={today()} placeholder="Claim date" />
            <input name="note" placeholder="Note (invoice or claim number)" className="field" />
          </LifecycleModal>
        )}

        {(dialog === "receive" || dialog === "part") && (
          <LifecycleModal
            key={dialog}
            title={dialog === "part" ? "Record a part payment" : "Record receipt"}
            subtitle={`${formatAmount(outstanding)} still outstanding from the lender`}
            submitLabel={dialog === "part" ? "Record part payment" : "Record receipt"}
            pending={send.isPending}
            error={send.isError ? (send.error as Error).message : undefined}
            onClose={() => setDialog(null)}
            onSubmit={(f) =>
              send.mutate({
                path: `${base}/receive`,
                method: "POST",
                body: {
                  amount: f.get("amount") ? Number(f.get("amount")) : undefined,
                  receivedAt: f.get("date") ? new Date(f.get("date") as string).toISOString() : undefined,
                  reference: (f.get("reference") as string) || undefined,
                  tds: f.get("tds") ? Number(f.get("tds")) : undefined,
                  gst: f.get("gst") ? Number(f.get("gst")) : undefined,
                },
              })
            }
          >
            <input
              name="amount"
              type="number"
              step="0.01"
              min={0.01}
              max={outstanding || undefined}
              defaultValue={dialog === "part" ? undefined : outstanding || undefined}
              required={dialog === "part"}
              placeholder="Amount received"
              className="field"
            />
            <DatePicker name="date" defaultValue={today()} placeholder="Date received" />
            <input name="tds" type="number" step="0.01" min={0} defaultValue={dialog === "part" ? undefined : round(outstanding * Number(commission.tdsRate ?? 2)) / 100 || undefined} placeholder="TDS held back by the payer (part of the amount)" className="field" />
            <input name="gst" type="number" step="0.01" min={0} placeholder="GST received in the same payment (direct bank pays both together)" className="field" />
            <input name="reference" placeholder="UTR / reference" className="field" />
          </LifecycleModal>
        )}

        {dialog === "details" && (
          <LifecycleModal
            title="Payer and tax"
            subtitle="Who pays GCS this commission, and the GST and TDS on it"
            submitLabel="Save"
            pending={send.isPending}
            error={send.isError ? (send.error as Error).message : undefined}
            onClose={() => setDialog(null)}
            onSubmit={(f) =>
              send.mutate({
                path: `${base}/details`,
                method: "PATCH",
                body: {
                  corporateDsa: String(f.get("corporateDsa") ?? ""),
                  bankRate: f.get("bankRate") ? Number(f.get("bankRate")) : undefined,
                  gstRate: f.get("gstRate") ? Number(f.get("gstRate")) : undefined,
                  tdsRate: f.get("tdsRate") ? Number(f.get("tdsRate")) : undefined,
                },
              })
            }
          >
            <input name="corporateDsa" defaultValue={commission.corporateDsa ?? ""} maxLength={120} placeholder="Corporate DSA name (leave empty if the bank pays directly)" className="field" />
            <input name="bankRate" type="number" step="0.0001" min={0} max={100} defaultValue={commission.bankRate ?? ""} placeholder="Bank / Corporate DSA commission rate %" className="field" />
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[12px] font-semibold text-navy">GST %<input name="gstRate" type="number" step="0.01" min={0} max={100} defaultValue={commission.gstRate ?? 18} className="field mt-1" /></label>
              <label className="text-[12px] font-semibold text-navy">TDS %<input name="tdsRate" type="number" step="0.01" min={0} max={100} defaultValue={commission.tdsRate ?? 2} className="field mt-1" /></label>
            </div>
          </LifecycleModal>
        )}

        {dialog === "gst" && (
          <LifecycleModal
            title="GST on this commission"
            subtitle={`${formatAmount(Math.max(gstDue - gstIn, 0))} of GST still to come. GST is not GCS income.`}
            submitLabel="Save"
            pending={send.isPending}
            error={send.isError ? (send.error as Error).message : undefined}
            onClose={() => setDialog(null)}
            onSubmit={(f) => {
              const d = (k: string) => (f.get(k) ? new Date(f.get(k) as string).toISOString() : undefined);
              send.mutate({
                path: `${base}/gst`,
                method: "POST",
                body: { portalPaidAt: d("portal"), b2bInvoiceAt: d("b2b"), amount: f.get("amount") ? Number(f.get("amount")) : undefined, receivedAt: d("date"), reference: (f.get("reference") as string) || undefined },
              });
            }}
          >
            <label className="block text-[12px] font-semibold text-navy">GST paid on the GST portal on<DatePicker name="portal" defaultValue={commission.gstPortalPaidAt?.slice(0, 10) ?? ""} placeholder="Date" /></label>
            <label className="block text-[12px] font-semibold text-navy">B2B invoice sent to the Corporate DSA on<DatePicker name="b2b" defaultValue={commission.b2bInvoiceAt?.slice(0, 10) ?? ""} placeholder="Date" /></label>
            <input name="amount" type="number" step="0.01" min={0.01} max={Math.max(gstDue - gstIn, 0) || undefined} placeholder="GST amount received now (leave empty if not yet)" className="field" />
            <DatePicker name="date" defaultValue={today()} placeholder="Date GST received" />
            <input name="reference" placeholder="UTR / reference" className="field" />
          </LifecycleModal>
        )}

        {editing && (
          <LifecycleModal
            title={`TDS and remarks · ${nameOf(editing)}`}
            subtitle={`Share ${formatAmount(editing.amount)} · TDS GCS holds back is deducted from what is paid`}
            submitLabel="Save"
            pending={send.isPending}
            error={send.isError ? (send.error as Error).message : undefined}
            onClose={() => setEditing(null)}
            onSubmit={(f) =>
              send.mutate({ path: `${base}/splits/${editing.id}`, method: "PATCH", body: { tdsRate: Number(f.get("tdsRate") || 0), remarks: String(f.get("remarks") ?? "") } }, { onSuccess: () => setEditing(null) })
            }
          >
            <label className="block text-[12px] font-semibold text-navy">TDS % on this person's share<input name="tdsRate" type="number" step="0.01" min={0} max={30} defaultValue={editing.tdsRate ?? 0} className="field mt-1" /></label>
            <input name="remarks" defaultValue={editing.remarks ?? ""} maxLength={300} placeholder="Remarks" className="field" />
          </LifecycleModal>
        )}

        {dialog === "extra" && (
          <LifecycleModal
            title="Add extra commission"
            subtitle="Earnings on this payout apart from the lender's commission"
            submitLabel="Add"
            pending={send.isPending}
            error={send.isError ? (send.error as Error).message : undefined}
            onClose={() => setDialog(null)}
            onSubmit={(f) =>
              send.mutate({
                path: `${base}/extras`,
                method: "POST",
                body: {
                  source: f.get("source"),
                  sourceOther: (f.get("sourceOther") as string) || undefined,
                  amount: Number(f.get("amount")),
                  note: (f.get("note") as string) || undefined,
                },
              })
            }
          >
            <SelectWithOther otherName="sourceOther" name="source" defaultValue="SUBVENTION" className="field">
              {EXTRA_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {EXTRA_SOURCE_LABEL[s]}
                </option>
              ))}
            </SelectWithOther>
            <input name="amount" type="number" step="0.01" min={0.01} required placeholder="Amount" className="field" />
            <input name="note" placeholder="Note (optional)" className="field" />
          </LifecycleModal>
        )}
      </div>
    );
  }

  return (
    <div className="mt-2">
      <button
        onClick={() => {
          setShowForm(true);
          setGrossValue("");
        }}
        className="text-[12px] font-semibold text-gold-dark hover:text-navy"
      >
        <Plus className="mr-1 inline h-3 w-3" /> Record commission
      </button>

      {showForm && (
        <Modal
          title="Record Commission"
          subtitle="What the lender pays GCS on this payout, plus extras, split across stakeholders"
          onClose={() => setShowForm(false)}
          maxWidth="max-w-xl"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({
                corporateDsa: corporateDsa.trim() || undefined,
                bankRate: bankRate ? Number(bankRate) : undefined,
                ...(grossMode === "rate"
                  ? { grossRate: Number(grossValue) }
                  : { grossAmount: Number(grossValue) }),
                splits: rows
                  .filter((r) => r.id && r.value)
                  .map((r) => ({
                    [r.kind === "user" ? "userId" : "sourcingPartnerId"]: r.id,
                    [r.mode === "percent" ? "sharePercent" : "amount"]: Number(r.value),
                    stakeholderRole: r.stakeholderRole || undefined,
                  })),
                extras: extras
                  .filter((x) => Number(x.amount) > 0)
                  .map((x) => ({ source: x.source, sourceOther: x.source === "OTHER" ? x.sourceOther?.trim() || undefined : undefined, amount: Number(x.amount), note: x.note || undefined })),
              });
            }}
            className="space-y-3"
          >
            {create.isError && (
              <p className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">
                {(create.error as Error).message}
              </p>
            )}

            {dsaOptions.length > 0 && (
              <div>
                <select className="field" aria-label="DSA partner" value={dsaPick ?? ""} onChange={(e) => pickDsa(e.target.value === "" ? -1 : Number(e.target.value))}>
                  <option value="">Through a DSA partner? Choose to fill the rate</option>
                  {dsaOptions.map((o, i) => (
                    <option key={i} value={i}>
                      {o.partner} · {o.product || o.sheet}{o.group ? ` · ${o.group}` : ""} · {o.ourRate}% to us
                    </option>
                  ))}
                </select>
                {dsaPick !== null && dsaOptions[dsaPick] && <p className="mt-1 text-[12px] text-muted">{dsaSummary(dsaOptions[dsaPick])}</p>}
              </div>
            )}

            <div className="flex items-center gap-2">
              <select
                value={grossMode}
                onChange={(e) => {
                  setGrossMode(e.target.value as "rate" | "amount");
                  setGrossValue("");
                }}
                className="field w-28"
              >
                <option value="rate">Rate %</option>
                <option value="amount">Flat ₹</option>
              </select>
              <input
                value={grossValue}
                onChange={(e) => setGrossValue(e.target.value)}
                type="number"
                step={grossMode === "rate" ? "0.0001" : "0.01"}
                min={0.01}
                max={grossMode === "rate" ? 100 : payout}
                required
                placeholder={grossMode === "rate" ? "Commission rate from lender" : "Commission amount from lender"}
                className="field flex-1"
              />
              <span className="whitespace-nowrap text-[13px] text-muted">≈ {formatAmount(grossPreview)}</span>
            </div>
            {grossMode === "rate" && !grossValue && offered && (
              <button
                type="button"
                onClick={() => setGrossValue(String(offered.rate))}
                className="text-[12px] font-semibold text-gold-dark hover:text-navy"
              >
                Use {offered.rate}% from the {offered.from}
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <input value={corporateDsa} onChange={(e) => setCorporateDsa(e.target.value)} maxLength={120} placeholder="Corporate DSA (if any)" className="field" />
              <input value={bankRate} onChange={(e) => setBankRate(e.target.value)} type="number" step="0.0001" min={0} max={100} placeholder="Bank / Corporate DSA rate %" className="field" />
            </div>
            <p className="text-[12px] text-muted">GST (18%) is added on top of the commission and TDS (2%) is held back by the payer. Neither is GCS income. Change the rates after saving if needed.</p>

            <div className="space-y-2">
              <p className="text-[11px] font-bold tracking-wide text-muted uppercase">
                Extra commissions (optional)
              </p>
              {extras.map((x, i) => (
                <div key={i} className="grid grid-cols-[120px_1fr_1fr_28px] items-center gap-1.5">
                  <select
                    value={x.source}
                    onChange={(e) =>
                      setExtras((xs) =>
                        xs.map((r, idx) => (idx === i ? { ...r, source: e.target.value as ExtraCommissionSource } : r)),
                      )
                    }
                    className="field text-[12px]"
                  >
                    {EXTRA_SOURCES.map((s) => (
                      <option key={s} value={s}>
                        {EXTRA_SOURCE_LABEL[s]}
                      </option>
                    ))}
                  </select>
                  <input
                    value={x.amount}
                    onChange={(e) => setExtras((xs) => xs.map((r, idx) => (idx === i ? { ...r, amount: e.target.value } : r)))}
                    type="number"
                    step="0.01"
                    min={0.01}
                    placeholder="Amount ₹"
                    className="field text-[12px]"
                  />
                  <input
                    value={x.note}
                    onChange={(e) => setExtras((xs) => xs.map((r, idx) => (idx === i ? { ...r, note: e.target.value } : r)))}
                    placeholder="Note"
                    className="field text-[12px]"
                  />
                  <button
                    type="button"
                    aria-label="Remove this source"
                    onClick={() => setExtras((xs) => xs.filter((_, idx) => idx !== i))}
                    className="rounded p-1 text-muted hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  {x.source === "OTHER" && <input required data-specify value={x.sourceOther ?? ""} maxLength={120} aria-label="Please specify the source" placeholder="Please specify the source" className="field col-span-3 text-[12px]" onChange={(e) => setExtras((xs) => xs.map((r, idx) => (idx === i ? { ...r, sourceOther: e.target.value } : r)))} />}
                </div>
              ))}
              <button
                type="button"
                onClick={() => setExtras((xs) => [...xs, { source: "SUBVENTION", amount: "", note: "" }])}
                className="text-[12px] font-semibold text-navy hover:text-gold-dark"
              >
                <Plus className="mr-1 inline h-3 w-3" /> Add source
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-bold tracking-wide text-muted uppercase">
                Split among stakeholders (optional)
              </p>
              <datalist id="stakeholder-roles">
                {STAKEHOLDER_ROLES.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
              {rows.map((row, i) => (
                <div key={i} className="grid grid-cols-[76px_1fr_1fr_88px_28px] items-center gap-1.5">
                  <select
                    value={row.kind}
                    onChange={(e) => {
                      const kind = e.target.value as SplitRow["kind"];
                      setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, kind, id: "" } : r)));
                    }}
                    className="field text-[12px]"
                  >
                    <option value="user">Staff</option>
                    <option value="partner">Partner</option>
                  </select>
                  <select
                    value={row.id}
                    onChange={(e) =>
                      setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, id: e.target.value } : r)))
                    }
                    className="field text-[12px]"
                  >
                    <option value="">Select…</option>
                    {(row.kind === "user" ? staffQuery.data : partnersQuery.data)?.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    value={row.stakeholderRole}
                    onChange={(e) =>
                      setRows((rs) =>
                        rs.map((r, idx) => (idx === i ? { ...r, stakeholderRole: e.target.value } : r)),
                      )
                    }
                    list="stakeholder-roles"
                    placeholder="Role (e.g. RO)"
                    className="field text-[12px]"
                  />
                  <div className="flex">
                    <input
                      value={row.value}
                      onChange={(e) =>
                        setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, value: e.target.value } : r)))
                      }
                      type="number"
                      step="0.01"
                      min={0.01}
                      max={row.mode === "percent" ? 100 : undefined}
                      placeholder={row.mode === "percent" ? "%" : "₹"}
                      className="field min-w-0 rounded-r-none text-[12px]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setRows((rs) =>
                          rs.map((r, idx) =>
                            idx === i ? { ...r, mode: r.mode === "percent" ? "amount" : "percent", value: "" } : r,
                          ),
                        )
                      }
                      title="Switch between a percentage share and a flat amount"
                      className="rounded-r-md border border-l-0 border-line px-1.5 text-[11px] font-bold text-navy hover:bg-bg-light"
                    >
                      {row.mode === "percent" ? "%" : "₹"}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRows((rs) => rs.filter((_, idx) => idx !== i))}
                    className="rounded p-1 text-muted hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setRows((rs) => [...rs, { kind: "user", id: "", mode: "percent", value: "", stakeholderRole: "" }])
                }
                className="text-[12px] font-semibold text-navy hover:text-gold-dark"
              >
                <Plus className="mr-1 inline h-3 w-3" /> Add split
              </button>
              {grossPreview > 0 && (
                <p className="rounded-md bg-bg-light px-3 py-2 text-[13px] text-navy">
                  Commission {formatAmount(grossPreview)} + extras {formatAmount(extras.reduce((t, x) => t + (Number(x.amount) || 0), 0))} − shares {formatAmount(splitTotal)} ={" "}
                  <strong>{formatAmount(grossPreview + extras.reduce((t, x) => t + (Number(x.amount) || 0), 0) - splitTotal)} left for GCS</strong>
                </p>
              )}
              {splitTotal > grossPreview + 0.01 && (
                <p className="text-[12px] text-red-600">
                  Splits add up to {formatAmount(splitTotal)} — more than the {formatAmount(grossPreview)} commission.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <button type="button" onClick={() => setShowForm(false)} className="btn-ghost">
                Cancel
              </button>
              <button type="submit" disabled={create.isPending} className="btn-primary">
                {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Save commission
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

/** Who pays GCS, and the GST and TDS on the commission. GST is not GCS income; TDS is a tax credit. */
function TaxPanel({ commission, gross, onDetails, onGst }: { commission: Commission; gross: number; onDetails: () => void; onGst: () => void }) {
  const gstRate = Number(commission.gstRate ?? 18);
  const tdsRate = Number(commission.tdsRate ?? 2);
  const gst = Math.round(gross * gstRate) / 100;
  const gstIn = Number(commission.gstReceivedAmount ?? 0);
  const tds = Math.round(gross * tdsRate) / 100;
  return (
    <div className="mt-2 rounded-md bg-white/60 px-2.5 py-2 text-[12px] text-muted">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <span className="font-semibold text-navy">{commission.corporateDsa ? `Paid via ${commission.corporateDsa}` : "Paid directly by the lender"}</span>
          {commission.bankRate != null && ` · bank / Corporate DSA rate ${commission.bankRate}%${commission.bankAmount != null ? ` (${formatAmount(commission.bankAmount)})` : ""} · GCS rate ${commission.grossRate}%`}
        </span>
        <span className="flex gap-3">
          <button onClick={onDetails} className="font-semibold text-gold-dark hover:text-navy">Payer and tax</button>
          <button onClick={onGst} className="font-semibold text-gold-dark hover:text-navy">GST received</button>
        </span>
      </div>
      <p className="mt-1">
        TDS {tdsRate}% {formatAmount(tds)} expected · held so far {formatAmount(commission.tdsDeducted ?? 0)} · net commission {formatAmount(gross - tds)}
      </p>
      <p>
        GST {gstRate}% {formatAmount(gst)} · received {formatAmount(gstIn)} · <span className={gst - gstIn > 0.009 ? "font-semibold text-amber-700" : ""}>pending {formatAmount(Math.max(gst - gstIn, 0))}</span>
        {commission.gstPortalPaidAt && ` · paid on portal ${formatDate(commission.gstPortalPaidAt)}`}
        {commission.b2bInvoiceAt && ` · B2B invoice ${formatDate(commission.b2bInvoiceAt)}`}
        {commission.gstReceivedAt && ` · GST received ${formatDate(commission.gstReceivedAt)}`}
      </p>
    </div>
  );
}

/** A small form in a modal — the claim, receipt and extra-source steps share this shell. */
function LifecycleModal({
  title,
  subtitle,
  submitLabel,
  pending,
  error,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  subtitle: string;
  submitLabel: string;
  pending: boolean;
  error?: string;
  onClose: () => void;
  onSubmit: (data: FormData) => void;
  children: React.ReactNode;
}) {
  return (
    <Modal title={title} subtitle={subtitle} onClose={onClose} maxWidth="max-w-sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(new FormData(e.currentTarget));
        }}
        className="space-y-2.5"
      >
        {error && <p className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{error}</p>}
        {children}
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" disabled={pending} className="btn-primary">
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
