import { Fragment, useState } from "react";
import { Link } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import clsx from "clsx";
import { api, qs } from "../lib/api";
import { ExportMenu } from "../components/export-menu";
import { formatAmount, formatDate } from "../lib/format";
import {
  COMMISSION_STATUS_LABEL,
  type CommissionOverview,
  type CommissionPayee,
  type CommissionRow,
  type CommissionSummary,
  type Paginated,
  type PayoutStatus,
} from "../lib/types";
import { CommissionBlock, SPLIT_STATUS_LABEL, STATUS_STYLE } from "../components/commission-block";
import { PayoutStatementTab } from "../components/payout-statement";
import { CaseReportTab } from "../components/commission-case-report";
import { AgentBillsTab, ToInvoiceTab } from "../components/billing-tabs";
import { InvoiceTab } from "../components/invoice-tab";
import { PageHeader } from "../components/app-shell";
import { DatePicker } from "../components/date-picker";
import { TableSkeleton } from "../components/skeleton";
import { ask } from "../components/confirm";

type Ledger = Paginated<CommissionRow> & { totalAmount: string | number; summary: CommissionSummary };

const STAGES: PayoutStatus[] = ["PENDING", "CLAIMED", "PARTIAL", "PAID"];
/** The four kinds of money, each with its own tabs; the figures are entered once and show in all of them. */
const SECTIONS = [
  { label: "Commission received", tabs: [["ledger", "Ledger"], ["record", "To record"], ["lenders", "By lender"]] },
  { label: "Invoices raised", tabs: [["toinvoice", "To invoice"], ["raised", "Invoices raised"]] },
  { label: "Commission paid", tabs: [["payouts", "Payouts"]] },
  { label: "Invoices received", tabs: [["bills", "Agent bills to record"], ["received", "Invoices received"]] },
  { label: "Reports", tabs: [["report", "Case report"], ["statement", "Payout statement"]] },
] as const;
type Tab = (typeof SECTIONS)[number]["tabs"][number][0];

const PAGE_SIZE = 25;

export function CommissionsPage() {
  const [tab, setTab] = useState<Tab>("ledger");
  const [openInvoice, setOpenInvoice] = useState<string | null>(null);
  const section = (SECTIONS.find((sec) => (sec.tabs as readonly (readonly [string, string])[]).some(([k]) => k === tab)) ?? SECTIONS[0]) as { label: string; tabs: readonly (readonly [Tab, string])[] };
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const filters = { search: search || undefined, from: from || undefined, to: to || undefined };

  const overview = useQuery({
    queryKey: ["commission-overview", filters],
    queryFn: () => api<CommissionOverview>(`/commissions/overview${qs(filters)}`),
    placeholderData: keepPreviousData,
  });
  const ledger = useQuery({
    queryKey: ["commissions", { ...filters, status, page }],
    queryFn: () => api<Ledger>(`/commissions${qs({ ...filters, status: status || undefined, page, pageSize: PAGE_SIZE })}`),
    placeholderData: keepPreviousData,
  });

  const t = overview.data?.totals;
  const counts: Partial<Record<Tab, number>> = {
    record: t?.unrecordedCount,
    payouts: overview.data?.payees.filter((p) => p.due > 0).length,
  };
  /** Any change to the filters starts again from the first page. */
  const filter = (set: (v: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="Commissions"
        subtitle="What lenders owe GCS, what has come in, and who is still to be paid"
        actions={
          <ExportMenu type="commissions" filters={{ q: search, status: status || undefined, from: from || undefined, to: to || undefined }} />
        }
      />

      <div className="px-6 py-5">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted/60" />
            <input value={search} onChange={(e) => filter(setSearch)(e.target.value)} placeholder="Application no or applicant" className="field w-64 pl-9" />
          </div>
          <DatePicker value={from} onChange={filter(setFrom)} max={to || undefined} className="w-48" title="Disbursed from" placeholder="From date" />
          <DatePicker value={to} onChange={filter(setTo)} min={from || undefined} className="w-48" title="Disbursed to" placeholder="To date" />
          {(search || from || to) && (
            <button
              onClick={() => {
                setSearch("");
                setFrom("");
                setTo("");
                setPage(1);
              }}
              className="text-[12px] font-semibold text-gold-dark hover:text-navy"
            >
              Clear
            </button>
          )}
        </div>

        {overview.isError && <p className="mb-3 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(overview.error as Error).message}</p>}

        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat
            label="Not yet recorded"
            value={t ? String(t.unrecordedCount) : "—"}
            note={t ? (t.unrecordedExpected > 0 ? `about ${formatAmount(t.unrecordedExpected)} expected` : "disbursed cases without a commission") : ""}
            alert={Boolean(t?.unrecordedCount)}
            onClick={() => setTab("record")}
          />
          <Stat label="To collect from lenders" value={t ? formatAmount(t.outstanding) : "—"} note={t ? `of ${formatAmount(t.commission)} commission` : ""} onClick={() => setTab("lenders")} />
          <Stat label="Received" value={t ? formatAmount(t.received) : "—"} note={t && t.extras > 0 ? `plus extras ${formatAmount(t.extras - t.extrasDue)}` : "from lenders"} onClick={() => setTab("ledger")} />
          <Stat label="To pay out" value={t ? formatAmount(t.payoutsDue) : "—"} note={t ? `${formatAmount(t.payoutsPaid)} paid` : ""} onClick={() => setTab("payouts")} />
          <Stat label="GCS keeps" value={t ? formatAmount(t.net) : "—"} note="commission + extras − payouts" dark />
        </div>

        <div className="mb-3 inline-flex flex-wrap gap-1 rounded-lg border border-line bg-white p-1">
          {SECTIONS.map((sec) => (
            <button key={sec.label} onClick={() => setTab(sec.tabs[0][0] as Tab)} className={clsx("rounded-md px-3 py-1.5 text-[13px] font-semibold transition", sec.label === section.label ? "bg-navy text-white" : "text-muted hover:text-navy")}>
              {sec.label}
            </button>
          ))}
        </div>
        {section.tabs.length > 1 && (
          <div role="tablist" className="mb-4 flex flex-wrap gap-1 border-b border-line">
            {section.tabs.map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={clsx("-mb-px border-b-2 px-4 py-2 text-[13px] font-semibold whitespace-nowrap transition", tab === key ? "border-navy text-navy" : "border-transparent text-muted hover:text-navy")}
              >
                {label}
                {Boolean(counts[key]) && <span className="ml-1.5 rounded-full bg-gold-pale px-1.5 py-0.5 text-[10px] font-bold text-navy">{counts[key]}</span>}
              </button>
            ))}
          </div>
        )}

        {tab === "toinvoice" ? (
          <ToInvoiceTab onCreated={(id) => { setOpenInvoice(id); setTab("raised"); }} />
        ) : tab === "bills" ? (
          <AgentBillsTab onCreated={(id) => { setOpenInvoice(id); setTab("received"); }} />
        ) : tab === "raised" ? (
          <InvoiceTab key={`r-${openInvoice}`} direction="RAISED" openId={openInvoice} />
        ) : tab === "received" ? (
          <InvoiceTab key={`i-${openInvoice}`} direction="RECEIVED" openId={openInvoice} />
        ) : tab === "report" ? (
          <CaseReportTab filters={filters} />
        ) : tab === "statement" ? (
          <PayoutStatementTab />
        ) : tab === "ledger" ? (
          <LedgerTab
            query={ledger}
            status={status}
            onStatus={filter(setStatus)}
            page={page}
            onPage={setPage}
          />
        ) : !overview.data ? (
          <div className="card">{overview.isPending && <TableSkeleton />}</div>
        ) : tab === "record" ? (
          <RecordTab rows={overview.data.unrecorded} />
        ) : tab === "payouts" ? (
          <PayoutsTab payees={overview.data.payees} />
        ) : (
          <LendersTab rows={overview.data.lenders} />
        )}
      </div>
    </>
  );
}

function Stat({ label, value, note, alert, dark, onClick }: { label: string; value: string; note: string; alert?: boolean; dark?: boolean; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      className={clsx(
        "card p-3.5 text-left transition",
        onClick && "hover:border-navy/30 hover:shadow-sm",
        alert && "!border-amber-300 !bg-amber-50",
        dark && "col-span-2 !border-navy !bg-navy lg:col-span-1",
      )}
    >
      <p className={clsx("text-[11px] font-bold tracking-wide uppercase", dark ? "text-gold-pale" : "text-muted")}>{label}</p>
      <p className={clsx("mt-1 text-[19px] font-bold tabular-nums", dark ? "text-white" : "text-navy")}>{value}</p>
      <p className={clsx("text-[11px]", dark ? "text-white/70" : "text-muted")}>{note}</p>
    </button>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="px-4 py-14 text-center text-sm text-muted">{children}</p>;

const FileCell = ({ id, no, sub }: { id: string; no: string; sub?: string | null }) => (
  <>
    <Link to="/applications/$applicationId" params={{ applicationId: id }} onClick={(e) => e.stopPropagation()} className="font-semibold text-navy hover:text-gold-dark">
      {no}
    </Link>
    {sub && <p className="text-[12px] text-muted">{sub}</p>}
  </>
);

function LedgerTab({
  query,
  status,
  onStatus,
  page,
  onPage,
}: {
  query: { data?: Ledger; isPending: boolean; isError: boolean; error: unknown };
  status: string;
  onStatus: (s: string) => void;
  page: number;
  onPage: (p: number) => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const data = query.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        {(["", ...STAGES] as const).map((st) => {
          const row = st && data ? data.summary[st] : null;
          return (
            <button
              key={st || "all"}
              onClick={() => onStatus(st)}
              className={clsx("rounded-full border px-3 py-1.5 text-[12px] font-semibold transition", status === st ? "border-navy bg-navy text-white" : "border-line bg-white text-navy hover:border-navy/30")}
            >
              {st ? COMMISSION_STATUS_LABEL[st] : "All"}
              {row && row.count > 0 && <span className="ml-1.5 font-normal opacity-75">{row.count} · {formatAmount(row.amount)}</span>}
            </button>
          );
        })}
      </div>

      <div className="card overflow-x-auto">
        {query.isPending ? (
          <TableSkeleton />
        ) : query.isError || !data ? (
          <p className="py-16 text-center text-sm text-red-600">{(query.error as Error)?.message}</p>
        ) : !data.items.length ? (
          <Empty>No commissions here yet. Disbursed cases waiting for one are under “To record”.</Empty>
        ) : (
          <table className="data-table clickable">
            <thead>
              <tr>
                <th className="w-8" />
                <th>Application</th>
                <th>Lender</th>
                <th className="num">Disbursed</th>
                <th className="num">Commission</th>
                <th className="num">Received</th>
                <th className="num">Balance</th>
                <th className="num">Shared out</th>
                <th className="num" title="Commission plus extras, minus every share">Left for GCS</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((c) => {
                const open = expanded === c.id;
                const gross = Number(c.grossAmount);
                const received = Number(c.receivedAmount ?? (c.status === "PAID" ? gross : 0));
                const balance = c.status === "PAID" ? 0 : Math.max(gross - received, 0);
                const app = c.disbursement.application;
                const shared = c.splits.reduce((t, s) => t + Number(s.amount), 0);
                const left = gross + c.extras.reduce((t, e) => t + Number(e.amount), 0) - shared;
                return (
                  <Fragment key={c.id}>
                    <tr onClick={() => setExpanded(open ? null : c.id)}>
                      <td className="text-muted">{open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</td>
                      <td>
                        <FileCell id={app.id} no={app.applicationNo} sub={[app.applicants[0]?.name, app.loanProduct?.name].filter(Boolean).join(" · ")} />
                        {c.invoice && <p className="text-[11px] text-muted">Invoice {c.invoice.number ?? "draft"} · {c.invoice.payState}</p>}
                      </td>
                      <td>{app.lender?.name ?? "—"}</td>
                      <td className="num">
                        {formatAmount(c.disbursement.amount)}
                        <p className="text-[12px] text-muted">{formatDate(c.disbursement.disbursedAt)}</p>
                      </td>
                      <td className="num font-semibold">
                        {formatAmount(gross)}
                        <p className="text-[12px] font-normal text-muted">{c.grossRate}%</p>
                      </td>
                      <td className="num">{received > 0 ? formatAmount(received) : "—"}</td>
                      <td className={clsx("num", balance > 0 && "font-semibold text-amber-700")}>{balance > 0 ? formatAmount(balance) : "—"}</td>
                      <td className="num">{shared > 0 ? formatAmount(shared) : "—"}</td>
                      <td className="num font-semibold text-navy">{formatAmount(left)}</td>
                      <td>
                        <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap", STATUS_STYLE[c.status])}>{COMMISSION_STATUS_LABEL[c.status]}</span>
                      </td>
                    </tr>
                    {open && (
                      <tr>
                        <td />
                        <td colSpan={9} className="wrap" style={{ cursor: "default" }}>
                          <div className="max-w-3xl whitespace-normal">
                            <CommissionBlock applicationId={app.id} disbursementId={c.disbursement.id} amount={c.disbursement.amount} commission={{ ...c, disbursementId: c.disbursement.id }} />
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {pages > 1 && (
        <div className="mt-3 flex items-center justify-end gap-3 text-[13px] text-muted">
          <span>Page {page} of {pages}</span>
          <button disabled={page <= 1} onClick={() => onPage(page - 1)} className="btn-ghost !py-1 disabled:opacity-50">Previous</button>
          <button disabled={page >= pages} onClick={() => onPage(page + 1)} className="btn-ghost !py-1 disabled:opacity-50">Next</button>
        </div>
      )}
    </>
  );
}

const RATE_FROM = { sanction: "on the sanction", "lender terms": "lender's terms", "lender default": "lender's usual" } as const;

function RecordTab({ rows }: { rows: CommissionOverview["unrecorded"] }) {
  if (!rows.length) return <div className="card"><Empty>Every disbursed case has its commission recorded.</Empty></div>;
  return (
    <div className="card overflow-x-auto">
      <table className="data-table">
        <thead>
          <tr>
            <th>Application</th>
            <th>Lender</th>
            <th>Disbursed on</th>
            <th className="num">Amount</th>
            <th className="num">Expected commission</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.disbursementId}>
              <td>
                <FileCell id={r.id} no={r.applicationNo} sub={[r.applicant, r.loan].filter(Boolean).join(" · ")} />
              </td>
              <td>{r.lender?.name ?? "—"}</td>
              <td>
                {formatDate(r.disbursedAt)}
                <p className={clsx("text-[12px]", r.days > 30 ? "font-semibold text-red-600" : "text-muted")}>{r.days === 0 ? "today" : `${r.days} days ago`}</p>
              </td>
              <td className="num">{formatAmount(r.amount)}</td>
              <td className="num">
                {r.expected !== null ? formatAmount(r.expected) : <span className="text-muted">No rate saved</span>}
                {r.rate !== null && r.rateFrom && <p className="text-[12px] text-muted">{r.rate}% · {RATE_FROM[r.rateFrom]}</p>}
              </td>
              <td>
                <CommissionBlock
                  applicationId={r.id}
                  disbursementId={r.disbursementId}
                  amount={r.amount}
                  commission={null}
                  expected={r.rate !== null && r.rateFrom ? { rate: r.rate, from: r.rateFrom } : null}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PayoutsTab({ payees }: { payees: CommissionPayee[] }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const setStatus = useMutation({
    mutationFn: ({ commissionId, splitId, status }: { commissionId: string; splitId: string; status: PayoutStatus }) =>
      api(`/commissions/${commissionId}/splits/${splitId}`, { method: "PATCH", body: JSON.stringify({ status }) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["commissions"] });
      void queryClient.invalidateQueries({ queryKey: ["commission-overview"] });
    },
  });

  if (!payees.length) return <div className="card"><Empty>No shares recorded yet. Add them when you record a commission.</Empty></div>;
  return (
    <div className="space-y-3">
      {setStatus.isError && <p className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(setStatus.error as Error).message}</p>}
      {payees.map((p) => (
        <div key={p.key} className="card overflow-hidden">
          <button onClick={() => setOpen(open === p.key ? null : p.key)} aria-expanded={open === p.key} className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left hover:bg-bg-light">
            <span className="flex items-center gap-2">
              {open === p.key ? <ChevronDown className="h-4 w-4 text-muted" /> : <ChevronRight className="h-4 w-4 text-muted" />}
              <span>
                <span className="text-[14px] font-bold text-navy">{p.name}</span>
                <span className="ml-2 rounded bg-navy/5 px-1.5 py-0.5 text-[10px] font-bold text-navy uppercase">{p.kind}</span>
                <span className="block text-[12px] text-muted">
                  {p.kind === "partner" ? (p.bank ?? "No bank account saved on the partner") : `${p.lines.length} ${p.lines.length === 1 ? "case" : "cases"}`}
                </span>
              </span>
            </span>
            <span className="flex gap-6 text-right">
              <Figure label="To pay" value={p.due} strong />
              <Figure label="Ready to pay" value={p.ready} />
              <Figure label="Paid" value={p.paid} />
            </span>
          </button>
          {open === p.key && (
            <div className="overflow-x-auto border-t border-line">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Application</th>
                    <th>Role</th>
                    <th className="num">Share</th>
                    <th className="num">Amount</th>
                    <th>Lender money</th>
                    <th>Payout</th>
                  </tr>
                </thead>
                <tbody>
                  {p.lines.map((l) => (
                    <tr key={l.splitId}>
                      <td><FileCell id={l.applicationId} no={l.applicationNo} sub={l.applicant} /></td>
                      <td>{l.role ?? "—"}</td>
                      <td className="num">{l.sharePercent}%</td>
                      <td className="num font-semibold">{formatAmount(l.amount)}</td>
                      <td>{l.funded ? <span className="text-emerald-700">Received</span> : <span className="text-amber-700">Not fully in yet</span>}</td>
                      <td>
                        <span className={clsx("mr-2 rounded-full px-2 py-0.5 text-[11px] font-bold", STATUS_STYLE[l.status])}>{SPLIT_STATUS_LABEL[l.status]}</span>
                        <button
                          disabled={setStatus.isPending}
                          onClick={async () => {
                            const paying = l.status !== "PAID";
                            const early = paying && !l.funded ? " The lender has not paid GCS for this case in full yet." : "";
                            const question = paying ? `Mark ${formatAmount(l.amount)} to ${p.name} as paid?${early}` : `Undo the payout to ${p.name} and show it as “To pay” again?`;
                            if (await ask(question)) setStatus.mutate({ commissionId: l.commissionId, splitId: l.splitId, status: paying ? "PAID" : "PENDING" });
                          }}
                          className="text-[12px] font-semibold text-gold-dark hover:text-navy"
                        >
                          {l.status === "PAID" ? "Undo" : "Mark paid"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

const Figure = ({ label, value, strong }: { label: string; value: number; strong?: boolean }) => (
  <span>
    <span className="block text-[10px] font-bold tracking-wide text-muted uppercase">{label}</span>
    <span className={clsx("text-[14px] tabular-nums", strong && value > 0 ? "font-bold text-amber-700" : "text-navy")}>{formatAmount(value)}</span>
  </span>
);

function LendersTab({ rows }: { rows: CommissionOverview["lenders"] }) {
  if (!rows.length) return <div className="card"><Empty>No disbursements in this range.</Empty></div>;
  return (
    <div className="card overflow-x-auto">
      <table className="data-table">
        <thead>
          <tr>
            <th>Lender</th>
            <th className="num">Payouts</th>
            <th className="num">Disbursed</th>
            <th className="num">Commission</th>
            <th className="num">Received</th>
            <th className="num">To collect</th>
            <th>Oldest open claim</th>
            <th className="num">Not recorded</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((l) => (
            <tr key={l.id ?? "none"}>
              <td className="font-semibold text-navy">
                {l.id ? <Link to="/lenders/$lenderId" params={{ lenderId: l.id }} className="hover:text-gold-dark">{l.name}</Link> : l.name}
              </td>
              <td className="num">{l.cases}</td>
              <td className="num">{formatAmount(l.disbursed)}</td>
              <td className="num">{formatAmount(l.commission)}</td>
              <td className="num">{formatAmount(l.received)}</td>
              <td className={clsx("num", l.outstanding > 0 && "font-semibold text-amber-700")}>{formatAmount(l.outstanding)}</td>
              <td className={clsx((l.oldestClaimDays ?? 0) > 45 && "font-semibold text-red-600")}>{l.oldestClaimDays === null ? "—" : `${l.oldestClaimDays} days`}</td>
              <td className="num">{l.unrecorded || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
