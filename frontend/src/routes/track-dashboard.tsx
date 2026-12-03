import { useQuery } from "@tanstack/react-query";
import { Banknote, CalendarDays, Check, Clock, Landmark, Loader2, UserRound, X } from "lucide-react";
import clsx from "clsx";
import { borrowerApi } from "../lib/borrower-api";
import { formatAmount, formatDate } from "../lib/format";
import { Card, TrackDocuments, TrackHelp, TrackServices, NextStep } from "../components/track-extras";

type SanctionView = {
  technicalStatus: string | null;
  financialStatus: string | null;
  legalStatus: string | null;
  sanctionedAmount: string | null;
  interestRate: string | null;
  tenureMonths: number | null;
  validTill: string | null;
} | null;

type MyApplication = {
  applicationNo: string;
  contact: { company: string; phone: string; email: string };
  siteUrl: string;
  status: string;
  loanProduct: string;
  lender: string | null;
  requestedAmount: string;
  tenureMonths: number | null;
  createdAt: string;
  advisor: string | null;
  bankLogin: { done: boolean; at: string | null; bankReferenceNo: string | null } | null;
  rejectionReason: string | null;
  sanction: SanctionView;
  disbursements: { type: string; amount: string; disbursedAt: string }[];
  disbursedTotal: number;
};

const STAGES = [
  { key: "SUBMITTED", label: "Submitted" },
  { key: "BANK_LOGIN", label: "Bank login" },
  { key: "UNDER_REVIEW", label: "Under review" },
  { key: "SANCTIONED", label: "Sanctioned" },
  { key: "DISBURSED", label: "Disbursed" },
];

const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Being prepared",
  ...Object.fromEntries(STAGES.map((s) => [s.key, s.label])),
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};

/** The journey as a line: what is done, where the file is now, and what is still to come. */
function Stepper({ status }: { status: string }) {
  if (status === "REJECTED" || status === "WITHDRAWN") {
    return (
      <div className="flex items-center gap-3 rounded-xl bg-red-50 px-4 py-3 text-[13px] font-semibold text-red-700">
        <X className="h-5 w-5 shrink-0" />
        This application was {status === "REJECTED" ? "rejected" : "withdrawn"}.
      </div>
    );
  }

  // a draft has not reached the first step yet
  const current = STAGES.findIndex((s) => s.key === status);
  const finished = status === "DISBURSED";

  return (
    <ol className="flex flex-col sm:flex-row">
      {STAGES.map((s, i) => {
        const done = i < current || (finished && i === current);
        const now = i === current && !finished;
        const last = i === STAGES.length - 1;
        return (
          <li key={s.key} className="fade-enter relative flex flex-1 items-start gap-3 pb-5 last:pb-0 sm:flex-col sm:items-center sm:gap-2 sm:pb-0 sm:text-center" style={{ animationDelay: `${i * 80}ms` }} aria-current={now ? "step" : undefined}>
            {!last && <span className={clsx("absolute top-8 bottom-0 left-4 w-0.5 -translate-x-1/2 sm:top-4 sm:bottom-auto sm:left-[calc(50%+1.25rem)] sm:h-0.5 sm:w-[calc(100%-2.5rem)] sm:translate-x-0", i < current ? "bg-navy" : "bg-line")} />}
            <span className={clsx("relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-bold", done ? "bg-navy text-white" : now ? "bg-gold text-navy ring-4 ring-gold/25" : "border border-line bg-white text-muted")}>
              {done ? <Check className="h-4 w-4" /> : now ? <Clock className="h-4 w-4" /> : i + 1}
            </span>
            <span>
              <span className={clsx("block pt-1.5 text-[12px] font-bold sm:pt-0", done || now ? "text-navy" : "text-muted")}>{s.label}</span>
              {now && <span className="block text-[11px] font-semibold text-gold-dark">You are here</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold tracking-wide text-muted uppercase">{label}</dt>
      <dd className="mt-1 text-[15px] font-bold break-words text-navy">{value}</dd>
    </div>
  );
}

const SANCTION_LEG_LABEL: Record<string, string> = {
  technicalStatus: "Technical",
  financialStatus: "Financial",
  legalStatus: "Legal",
};

/** The top of the page: which loan, how much, and where it stands, at a glance. */
function Summary({ app }: { app: MyApplication }) {
  const chips = [
    { icon: CalendarDays, text: `Applied ${formatDate(app.createdAt)}` },
    ...(app.advisor ? [{ icon: UserRound, text: `Expert: ${app.advisor}` }] : []),
    ...(app.lender ? [{ icon: Landmark, text: app.lender }] : []),
  ];
  const bad = app.status === "REJECTED" || app.status === "WITHDRAWN";
  return (
    <section className="relative overflow-hidden rounded-2xl bg-navy p-5 text-white shadow-lg sm:p-7">
      <span aria-hidden className="absolute -top-16 -right-10 h-48 w-48 rounded-full bg-gold/15 blur-2xl" />
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-gold" />
      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-[0.18em] text-gold uppercase">{app.loanProduct}</p>
          <p className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">{formatAmount(app.requestedAmount)}</p>
          <p className="mt-1 text-[13px] text-white/65">
            Amount requested{app.tenureMonths ? ` for ${app.tenureMonths} months` : ""}
          </p>
        </div>
        <span className={clsx("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-bold", bad ? "bg-red-100 text-red-800" : "bg-gold text-navy")}>
          <span className={clsx("h-2 w-2 rounded-full", bad ? "bg-red-600" : "bg-navy")} />
          {STATUS_LABEL[app.status] ?? app.status}
        </span>
      </div>
      <ul className="relative mt-5 flex flex-wrap gap-2">
        {chips.map(({ icon: Icon, text }) => (
          <li key={text} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[12px] text-white/85">
            <Icon className="h-3.5 w-3.5 text-gold" /> {text}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TrackDashboardPage() {
  const query = useQuery({
    queryKey: ["borrower-me"],
    queryFn: () => borrowerApi<MyApplication>("/borrower/me"),
  });

  if (query.isPending) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    );
  }
  if (query.isError) {
    return <p className="py-16 text-center text-sm text-red-600">{(query.error as Error).message}</p>;
  }

  const app = query.data;
  const s = app.sanction;

  return (
    <div className="space-y-5">
      <Summary app={app} />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-5">
          <Card title="Your progress">
            <Stepper status={app.status} />
            <NextStep status={app.status} />
            {app.rejectionReason && (
              <p className="mt-3 text-[13px] whitespace-pre-line text-ink">
                <span className="font-semibold">Reason: </span>
                {app.rejectionReason}
              </p>
            )}
          </Card>

          {s && (
            <Card title="Sanction" icon={Check}>
              {s.financialStatus && (
                <div className="grid grid-cols-3 gap-2 sm:gap-3">
                  {(["technicalStatus", "financialStatus", "legalStatus"] as const).map((k) => (
                    <div key={k} className={clsx("rounded-xl border px-2 py-3 text-center", s[k] === "APPROVED" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : s[k] === "REJECTED" ? "border-red-200 bg-red-50 text-red-700" : "border-line bg-bg-light text-muted")}>
                      <p className="text-[10px] font-bold tracking-wide uppercase">{SANCTION_LEG_LABEL[k]}</p>
                      <p className="mt-1 flex items-center justify-center gap-1 text-[13px] font-bold capitalize">
                        {s[k] === "APPROVED" ? <Check className="h-3.5 w-3.5" /> : s[k] === "REJECTED" ? <X className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
                        {(s[k] ?? "").toLowerCase()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
              {s.sanctionedAmount && (
                <dl className={clsx("grid grid-cols-2 gap-4 sm:grid-cols-3", s.financialStatus && "mt-5 border-t border-line pt-4")}>
                  <Fact label="Sanctioned amount" value={formatAmount(s.sanctionedAmount)} />
                  <Fact label="Interest rate" value={s.interestRate ? `${s.interestRate}%` : "—"} />
                  <Fact label="Valid till" value={formatDate(s.validTill)} />
                </dl>
              )}
            </Card>
          )}

          {app.bankLogin && (
            <Card title="With the bank" icon={Landmark}>
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                {app.lender && <Fact label="Lender" value={app.lender} />}
                <Fact label="Bank login" value={app.bankLogin.done ? formatDate(app.bankLogin.at) : "Pending"} />
                <Fact label="Bank reference" value={app.bankLogin.bankReferenceNo ?? "—"} />
              </dl>
            </Card>
          )}

          {app.disbursements.length > 0 && (
            <Card title="Disbursements" icon={Banknote}>
              <p className="mb-3 text-[13px] text-muted">
                <span className="font-bold text-navy">{formatAmount(app.disbursedTotal)}</span> disbursed of {formatAmount(s?.sanctionedAmount ?? app.requestedAmount)}
              </p>
              <ul className="divide-y divide-line rounded-xl border border-line">
                {app.disbursements.map((d, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span>
                      <span className="block text-[13px] font-bold text-navy">{formatAmount(d.amount)}</span>
                      <span className="block text-[11px] text-muted capitalize">{d.type.toLowerCase()}</span>
                    </span>
                    <span className="text-[12px] text-muted">{formatDate(d.disbursedAt)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <TrackDocuments />
        </div>

        <div className="space-y-5 lg:sticky lg:top-5">
          <TrackHelp advisor={app.advisor} contact={app.contact} gcsId={app.applicationNo} />
          <TrackServices siteUrl={app.siteUrl} />
        </div>
      </div>

      <p className="pt-2 pb-4 text-center text-[11px] text-muted">Final approval and terms are decided by the lender. We will never ask for your password, PIN or bank OTP.</p>
    </div>
  );
}
