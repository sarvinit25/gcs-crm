import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, Minus, FolderOpen, Loader2, RefreshCw, Table2 } from "lucide-react";
import clsx from "clsx";
import { api, qs } from "../lib/api";
import { formatAmount, formatCompact } from "../lib/format";
import { SERIES } from "../lib/charts";
import { fillLast } from "../lib/grid-fill";
import type { Hub } from "../lib/reports";
import { useAuth } from "../lib/auth";
import { PageHeader } from "../components/app-shell";
import { ReportPanel } from "./report-detail";
import { DetailedReportCards, REPORT_ICON } from "../components/detailed-report-cards";
import { DatePicker } from "../components/date-picker";
import { DashboardSkeleton } from "../components/skeleton";
import { ChartCard, DonutChart, HBarChart, LineChart } from "../components/charts";


/** "▲ 12% vs last month" — the arrow and the words carry the direction, not just the colour. */
function Change({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return <p className="mt-0.5 text-[12px] text-muted">No change to compare</p>;
  const up = value > 0;
  const flat = value === 0;
  return (
    <p className={clsx("mt-0.5 flex items-center gap-1 text-[12px] font-semibold", flat ? "text-muted" : up ? "text-emerald-700" : "text-red-600")}>
      {flat ? <Minus className="h-3 w-3" /> : up ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
      {Math.abs(value)}% {flat ? "same as" : up ? "up on" : "down on"} last month
    </p>
  );
}

function Kpi({ label, value, sub, change, className }: { label: string; value: string; sub: string; change?: number | null; className?: string }) {
  return (
    <div className={clsx("card min-w-0 p-4", className)}>
      <p className="text-[11px] font-bold tracking-wide text-muted uppercase">{label}</p>
      <p className="mt-1.5 truncate text-2xl font-bold text-navy">{value}</p>
      <p className="mt-0.5 text-[12px] text-muted">{sub}</p>
      {change !== undefined && <Change value={change} />}
    </div>
  );
}

export function ReportsHubPage() {
  const { user } = useAuth();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  // The range only applies when "Refresh" is pressed or a date is picked — both just re-run the query.
  const query = useQuery({
    queryKey: ["reports-hub", { from, to }],
    queryFn: () => api<Hub>(`/reports/hub${qs({ from, to })}`),
    placeholderData: (prev) => prev,
  });
  const hub = query.data;
  const [tab, setTab] = useState<"overview" | "stages">("overview");
  const [kind, setKind] = useState("leads");

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle={user?.role === "ADVISOR" ? "Your own business at a glance" : "Your whole loan business at a glance"}
        actions={
          <Link to={"/reports/analysis" as never} className="btn-ghost">
            <Table2 className="h-4 w-4" /> Tables &amp; record reports
          </Link>
        }
      />

      <div className="px-4 py-5 sm:px-6">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <DatePicker value={from} onChange={setFrom} max={to || undefined} className="w-44" title="From" placeholder="From date" />
          <DatePicker value={to} onChange={setTo} min={from || undefined} className="w-44" title="To" placeholder="To date" />
          {(from || to) && (
            <button
              onClick={() => {
                setFrom("");
                setTo("");
              }}
              className="btn-ghost"
            >
              Clear
            </button>
          )}
          <button onClick={() => void query.refetch()} className="btn-ghost" disabled={query.isFetching}>
            {query.isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Refresh
          </button>
          {hub && <p className="ml-auto text-[12px] text-muted">{hub.range.label}</p>}
        </div>

        <div className="mb-4 flex gap-1 border-b border-line" role="tablist" aria-label="Reports">
          {([["overview", "Overview"], ["stages", "Stage reports"]] as const).map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={clsx("-mb-px border-b-2 px-4 py-2 text-[13px] font-semibold transition", tab === key ? "border-navy text-navy" : "border-transparent text-muted hover:text-navy")}
            >
              {label}
            </button>
          ))}
        </div>

        {query.isPending ? (
          <DashboardSkeleton />
        ) : query.isError || !hub ? (
          <p className="py-10 text-sm text-red-600">{(query.error as Error | null)?.message ?? "Could not load the reports."}</p>
        ) : tab === "overview" ? (
          <HubBody hub={hub} onOpen={(kind) => { setKind(kind); setTab("stages"); }} />
        ) : (
          <StageReports hub={hub} kind={kind} onKind={setKind} />
        )}
      </div>
    </>
  );
}

function HubBody({ hub, onOpen }: { hub: Hub; onOpen: (kind: string) => void }) {
  const k = hub.kpis;
  const cards = [
    { label: "Total leads", value: String(k.leads.total), sub: `${k.leads.thisMonth} this month`, change: k.change.leads },
    { label: "Active applications", value: String(k.activeFiles.total), sub: `${k.activeFiles.loggedIn} logged in with banks` },
    { label: "Sanctioned", value: formatCompact(k.sanctioned.amount), sub: `${k.sanctioned.count} sanctions · ${k.sanctioned.thisMonth} this month`, change: k.change.sanctioned },
    { label: "Disbursed", value: formatCompact(k.disbursed.amount), sub: `${formatCompact(k.disbursed.thisMonthAmount)} this month · ${k.disbursed.count} payouts`, change: k.change.disbursed },
    ...(k.commission ? [{ label: "Commission", value: formatCompact(k.commission.total), sub: `${formatCompact(k.commission.pending)} pending`, change: k.change.commission }] : []),
  ];
  const lastKpi = fillLast(cards.length, [{ at: "", cols: 2 }]);
  const kpiCols = cards.length === 5 ? "xl:grid-cols-5" : "xl:grid-cols-4";

  return (
    <div className="space-y-5">
      <div className={clsx("grid grid-cols-2 gap-3", kpiCols)}>
        {cards.map((card, i) => (
          <Kpi key={card.label} {...card} className={i === cards.length - 1 ? clsx(lastKpi, "xl:col-span-1") : undefined} />
        ))}
      </div>

      <HubCharts hub={hub} />

      <div>
        <h2 className="mb-3 text-sm font-bold text-navy">Detailed reports</h2>
        <DetailedReportCards reports={hub.reports} counts={hub.counts} onOpen={onOpen} />
      </div>
    </div>
  );
}

/** The Stage reports tab: pick a report, and it opens right here with its filters, charts, tables and export buttons. */
function StageReports({ hub, kind, onKind }: { hub: Hub; kind: string; onKind: (kind: string) => void }) {
  const active = hub.reports.some((r) => r.kind === kind) ? kind : hub.reports[0]!.kind;
  return (
    <div className="space-y-5">
      <div className={"grid grid-cols-2 gap-2 sm:grid-cols-4"} role="group" aria-label="Choose a report">
        {hub.reports.map((r, i) => {
          const Icon = REPORT_ICON[r.kind] ?? FolderOpen;
          return (
            <button
              key={r.kind}
              type="button"
              aria-pressed={active === r.kind}
              onClick={() => onKind(r.kind)}
              className={clsx(
                "card flex min-w-0 items-center gap-2.5 px-3 py-2.5 text-left text-[13px] font-semibold transition",
                active === r.kind ? "border-navy bg-navy text-white" : "text-navy hover:border-navy/30",
                i === hub.reports.length - 1 && fillLast(hub.reports.length, [{ at: "", cols: 2 }, { at: "sm:", cols: 4 }]),
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{r.title}</span>
              <span className={clsx("rounded-full px-2 py-0.5 text-[11px]", active === r.kind ? "bg-white/20" : "bg-bg-light text-muted")}>{hub.counts[r.kind] ?? 0}</span>
            </button>
          );
        })}
      </div>
      <ReportPanel key={active} kind={active} />
    </div>
  );
}

/** Every chart on the hub: trends, pipeline, lenders, commission, loan types and rejection reasons. Also shown on the Dashboard. */
export function HubCharts({ hub }: { hub: Hub }) {
  const months = hub.trends.map((t) => t.month);
  const noTrend = hub.trends.every((t) => t.leads + t.files + t.sanctions + t.disbursals === 0);
  const pipelineSlices = hub.pipeline.stages.map((s) => ({ key: s.key, label: s.label, value: s.count }));
  const c = hub.commission;

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <ChartCard title="Monthly trends" note="Last 6 months" empty={noTrend} emptyText="No leads, applications, sanctions or disbursals in the last 6 months.">
        <LineChart
          months={months}
          labels={hub.trends.map((t) => t.label)}
          ariaLabel="Monthly trends for the last 6 months: leads, applications, sanctions and disbursals"
          series={[
            { name: "Leads", color: SERIES[0], values: hub.trends.map((t) => t.leads) },
            { name: "Applications", color: SERIES[1], values: hub.trends.map((t) => t.files) },
            { name: "Sanctions", color: SERIES[2], values: hub.trends.map((t) => t.sanctions) },
            { name: "Disbursals", color: SERIES[3], values: hub.trends.map((t) => t.disbursals) },
          ]}
        />
      </ChartCard>

      <ChartCard title="Application pipeline" note="Applications by stage" empty={hub.pipeline.total === 0} emptyText="No applications in this period.">
        <DonutChart slices={pipelineSlices} centreValue={String(hub.pipeline.total)} centreLabel="applications" ariaLabel={`Application pipeline: ${hub.pipeline.total} files by stage`} />
      </ChartCard>

      <ChartCard
        title="Lender performance"
        note="Top by sanctioned amount"
        empty={hub.lenders.length === 0}
        emptyText="No sanctions from lenders in this period."
        className={c ? undefined : "lg:col-span-2"}
      >
        <HBarChart
          ariaLabel="Lenders by sanctioned amount"
          rows={hub.lenders.map((l) => ({
            key: l.lender,
            label: l.lender,
            value: l.sanctionedAmount,
            display: formatCompact(l.sanctionedAmount),
            sub: `${l.sanctions} ${l.sanctions === 1 ? "sanction" : "sanctions"}${l.approvalRate === null ? "" : ` · ${l.approvalRate}% approved`}`,
          }))}
        />
      </ChartCard>

      {c && (
        <ChartCard title="Commission breakdown" note="Due, claimed and received" empty={c.total === 0} emptyText="No commission in this period.">
          <DonutChart
            slices={[
              { key: "due", label: "Due", value: c.due, display: formatCompact(c.due) },
              { key: "claimed", label: "Claimed", value: c.claimed, display: formatCompact(c.claimed) },
              { key: "received", label: "Received", value: c.received, display: formatCompact(c.received) },
            ]}
            centreValue={formatCompact(c.total)}
            centreLabel="gross"
            ariaLabel={`Commission of ${formatAmount(c.total)}: ${formatAmount(c.due)} due, ${formatAmount(c.claimed)} claimed, ${formatAmount(c.received)} received`}
          />
        </ChartCard>
      )}

      {hub.lenderBook && (
        <>
          <ChartCard title="Lenders" note="Banks and finance companies you work with" empty={hub.lenderBook.lenders.banks + hub.lenderBook.lenders.nbfcs === 0} emptyText="No lenders yet.">
            <DonutChart
              slices={[
                { key: "bank", label: "Banks", value: hub.lenderBook.lenders.banks, display: String(hub.lenderBook.lenders.banks) },
                { key: "nbfc", label: "NBFCs", value: hub.lenderBook.lenders.nbfcs, display: String(hub.lenderBook.lenders.nbfcs) },
              ]}
              centreValue={String(hub.lenderBook.lenders.banks + hub.lenderBook.lenders.nbfcs)}
              centreLabel="lenders"
              ariaLabel={`Lenders: ${hub.lenderBook.lenders.banks} banks, ${hub.lenderBook.lenders.nbfcs} NBFCs`}
            />
          </ChartCard>

          <ChartCard title="Lender policies" note={`${hub.lenderBook.policies.total} policies recorded, by loan type`} empty={hub.lenderBook.policies.byProduct.length === 0} emptyText="No lender policies recorded yet.">
            <HBarChart
              ariaLabel="Lender policies by loan type"
              rows={hub.lenderBook.policies.byProduct.map((p) => ({ key: p.name, label: p.name, value: p.count, display: String(p.count) }))}
            />
          </ChartCard>

          <ChartCard title="Lender offers" note="Offers read in from uploads and pasted messages" empty={hub.lenderBook.offers.draft + hub.lenderBook.offers.applied + hub.lenderBook.offers.discarded === 0} emptyText="No lender offers yet.">
            <DonutChart
              slices={[
                { key: "applied", label: "Added", value: hub.lenderBook.offers.applied, display: String(hub.lenderBook.offers.applied) },
                { key: "draft", label: "To review", value: hub.lenderBook.offers.draft, display: String(hub.lenderBook.offers.draft) },
                { key: "discarded", label: "Discarded", value: hub.lenderBook.offers.discarded, display: String(hub.lenderBook.offers.discarded) },
              ]}
              centreValue={String(hub.lenderBook.offers.draft + hub.lenderBook.offers.applied + hub.lenderBook.offers.discarded)}
              centreLabel="offers"
              ariaLabel="Lender offers by status"
            />
          </ChartCard>
        </>
      )}

      <ChartCard title="Loan type breakdown" note="Applications by loan type" empty={hub.loanTypes.length === 0} emptyText="No applications in this period.">
        <DonutChart
          slices={hub.loanTypes.map((t, i) => ({ key: `${i}`, label: t.name, value: t.count, display: `${t.count} · ${formatCompact(t.amount)}` }))}
          centreValue={String(hub.loanTypes.reduce((n, t) => n + t.count, 0))}
          centreLabel="applications"
          ariaLabel={`Applications by loan type: ${hub.loanTypes.map((t) => `${t.name} ${t.count}`).join(", ")}`}
        />
      </ChartCard>

      {hub.rejectionReasons.length > 0 && (
        <ChartCard title="Why applications get rejected" note="Lender reasons recorded on rejected cases">
          <HBarChart
            ariaLabel="Reasons lenders rejected applications"
            rows={hub.rejectionReasons.map((r) => ({ key: r.reason, label: r.reason, value: r.count, display: String(r.count) }))}
          />
        </ChartCard>
      )}
    </div>
  );
}
