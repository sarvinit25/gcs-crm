import { useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import clsx from "clsx";
import { api, qs } from "../lib/api";
import { ExportMenu } from "../components/export-menu";
import { formatAmount, formatDate } from "../lib/format";
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABEL,
  type Application,
  type Paginated,
} from "../lib/types";
import { PageHeader } from "../components/app-shell";
import { ApplicationStatusBadge } from "../components/status-badge";
import { NewApplicationWizard } from "../components/new-application-wizard";
import { PeriodSelect } from "../components/period-select";
import { TableSkeleton } from "../components/skeleton";
import { ArchivedBadge } from "../components/archive-button";

export function ApplicationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  // A link from a dashboard chart can open this page already filtered by status.
  const linked = useSearch({ strict: false }) as { status?: string };
  const [status, setStatus] = useState(linked.status ?? "");
  const [page, setPage] = useState(1);
  const [showWizard, setShowWizard] = useState(false);
  const [tab, setTab] = useState<"application" | "login">("application");
  const [loanProductId, setLoanProductId] = useState("");
  const [archived, setArchived] = useState(false);
  const [timeRange, setTimeRange] = useState("all");
  const loggedIn = tab === "login" ? "true" : undefined;

  // Files per loan type under every other filter, so each chip's number matches what the list would show.
  const counts = useQuery({
    queryKey: ["applications-counts", { search, status, timeRange, tab, archived }],
    queryFn: () =>
      api<{ total: number; items: { id: string; name: string; count: number }[] }>(
        `/applications/counts-by-product${qs({ search, status, range: timeRange, loggedIn, archived: archived ? "true" : undefined })}`,
      ),
    placeholderData: (prev) => prev,
  });

  const query = useQuery({
    queryKey: ["applications", { search, status, page, loanProductId, timeRange, tab, archived }],
    queryFn: () =>
      api<Paginated<Application>>(
        `/applications${qs({ search, status, page, loanProductId, range: timeRange, loggedIn, archived: archived ? "true" : undefined })}`,
      ),
  });

  const exportFilters = { q: search, status, loanProductId, range: timeRange, loggedIn, archived: archived ? "true" : "false" };

  const reset = (fn: () => void) => {
    fn();
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="Applications"
        subtitle={query.data ? `${query.data.total} total` : "Case files, lead to disbursal"}
        actions={
          <div className="flex items-center gap-2">
            <ExportMenu type="applications" filters={exportFilters} />
            <button onClick={() => setShowWizard(true)} className="btn-primary">
              <Plus className="h-4 w-4" /> New Application
            </button>
          </div>
        }
      />

      {showWizard && (
        <NewApplicationWizard
          onClose={() => setShowWizard(false)}
          onCreated={(applicationId) => {
            setShowWizard(false);
            void queryClient.invalidateQueries({ queryKey: ["applications"] });
            void navigate({ to: "/applications/$applicationId", params: { applicationId } });
          }}
        />
      )}

      <div className="px-6 py-5">
        <div className="mb-4 flex gap-1 border-b border-line">
          {(
            [
              ["application", "Application"],
              ["login", "Login Status"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => reset(() => setTab(key))}
              className={clsx(
                "-mb-px border-b-2 px-4 py-2 text-[13px] font-semibold transition",
                tab === key ? "border-navy text-navy" : "border-transparent text-muted hover:text-navy",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {counts.data && (counts.data.items.length > 0 || loanProductId) && (
          <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Loan type">
            {[{ id: "", name: "All", count: counts.data.total }, ...counts.data.items].map((c) => (
              <button
                key={c.id || "all"}
                role="tab"
                aria-selected={loanProductId === c.id}
                onClick={() => reset(() => setLoanProductId(c.id))}
                className={clsx(
                  "inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] font-semibold transition",
                  loanProductId === c.id ? "border-navy bg-navy text-white" : "border-line bg-white text-navy hover:border-navy/30",
                )}
              >
                {c.name}
                <span className={clsx("rounded-full px-1.5 text-[11px]", loanProductId === c.id ? "bg-white/20" : "bg-bg-light text-muted")}>{c.count}</span>
              </button>
            ))}
          </div>
        )}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted/60" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Application no, name or phone"
              className="field w-72 pl-9"
            />
          </div>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="field w-44"
          >
            <option value="">All statuses</option>
            {APPLICATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {APPLICATION_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
          <PeriodSelect value={timeRange} onChange={(v) => reset(() => setTimeRange(v))} className="field w-56" />
          <label className="flex items-center gap-2 text-[13px] text-muted">
            <input type="checkbox" checked={archived} onChange={(e) => reset(() => setArchived(e.target.checked))} />
            Archived
          </label>
        </div>

        <div className="card overflow-x-auto">
          {query.isPending ? (
            <TableSkeleton />
          ) : query.isError ? (
            <p className="py-16 text-center text-sm text-red-600">
              {(query.error as Error).message}
            </p>
          ) : !query.data.items.length ? (
            <p className="py-16 text-center text-sm text-muted">
              {tab === "login"
                ? "No files have been logged in with a bank yet."
                : "No applications match — raise one from a lead, or create one directly."}
            </p>
          ) : (
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-line bg-bg-light/60 text-[11px] tracking-wide text-muted uppercase">
                <tr>
                  <th className="px-4 py-2.5 font-bold">Application</th>
                  <th className="px-4 py-2.5 font-bold">Applicant</th>
                  <th className="px-4 py-2.5 font-bold">Product</th>
                  <th className="px-4 py-2.5 font-bold">Amount</th>
                  <th className="px-4 py-2.5 font-bold">Lender</th>
                  {tab === "login" ? (
                    <>
                      <th className="px-4 py-2.5 font-bold">Bank ref.</th>
                      <th className="px-4 py-2.5 font-bold">Login date</th>
                      <th className="px-4 py-2.5 font-bold">Login fees</th>
                      <th className="px-4 py-2.5 font-bold">Banker</th>
                    </>
                  ) : (
                    <th className="px-4 py-2.5 font-bold">Owner</th>
                  )}
                  <th className="px-4 py-2.5 font-bold">Status</th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((app) => (
                  <tr
                    key={app.id}
                    className="border-b border-line/70 last:border-0 hover:bg-bg-light/70"
                  >
                    <td className="px-4 py-3">
                      <Link
                        to="/applications/$applicationId"
                        params={{ applicationId: app.id }}
                        className="font-semibold text-navy hover:text-gold-dark"
                      >
                        {app.applicationNo}
                      </Link>
                      {app.archivedAt && <ArchivedBadge />}
                      <p className="text-[12px] text-muted">{formatDate(app.createdAt)}</p>
                    </td>
                    <td className="px-4 py-3">{app.applicants[0]?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-muted">{app.loanProduct?.name ?? "—"}</td>
                    <td className="px-4 py-3 font-medium">{formatAmount(app.requestedAmount)}</td>
                    <td className="px-4 py-3 text-muted">
                      {app.lender?.name ?? <span className="text-amber-600">Not assigned</span>}
                    </td>
                    {tab === "login" ? (
                      <>
                        <td className="px-4 py-3 font-mono text-[12px]">{app.bankReferenceNo ?? "—"}</td>
                        <td className="px-4 py-3 text-muted">{formatDate(app.bankLoginAt)}</td>
                        <td className="px-4 py-3">{formatAmount(app.loginFees)}</td>
                        <td className="px-4 py-3 text-muted">
                          {app.bankerName ?? "—"}
                          {app.bankerMobile && <p className="text-[12px]">{app.bankerMobile}</p>}
                        </td>
                      </>
                    ) : (
                      <td className="px-4 py-3 text-muted">
                        {app.owner?.name ?? (app.lead?.sourcingPartner ? <>{app.lead.sourcingPartner.name} <span className="text-[11px]">(sourced)</span></> : "—")}
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <ApplicationStatusBadge status={app.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {query.data && query.data.total > query.data.pageSize && (
          <div className="mt-3 flex items-center justify-between text-[13px] text-muted">
            <span>
              Page {query.data.page} of {Math.ceil(query.data.total / query.data.pageSize)}
            </span>
            <div className="flex gap-2">
              <button
                className="btn-ghost"
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </button>
              <button
                className="btn-ghost"
                disabled={page >= Math.ceil(query.data.total / query.data.pageSize)}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
