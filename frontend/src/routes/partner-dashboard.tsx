import { hasAllWords } from "../lib/words";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeIndianRupee, Briefcase, CheckCircle2, Loader2, Mail, MessageCircle, Percent, Phone, Search, UserRound } from "lucide-react";
import clsx from "clsx";
import { partnerApi } from "../lib/partner-api";
import { formatAmount, formatDate } from "../lib/format";
import { usePartnerAuth } from "../lib/partner-auth";
import { Card } from "../components/track-extras";

type Stats = { totalReferred: number; converted: number; conversionRate: number };

type Case = {
  id: string;
  leadNo: number;
  name: string;
  status: string;
  createdAt: string;
  amount: string | null;
  loanProduct: { name: string } | null;
  files?: { id: string; fileName: string; createdAt: string }[];
  file: { fileNo: string; status: string; requestedAmount: string; sanctionedAmount: string | null; disbursedAmount: number } | null;
};

type Payout = { id: string; amount: string; sharePercent: string; status: string; paidAt: string | null; disbursedAt: string; fileNo: string; leadNo: number | null; customer: string };

type RateCard = { id: string; label: string; minRate: string; maxRate: string; avgAmountLabel: string; earningLabel: string };

const STEPS = ["Enquiry", "File", "Bank", "Sanction", "Disbursal"];
const LEAD_LABEL: Record<string, string> = { NEW: "New", CONTACTED: "Contacted", QUALIFIED: "Qualified", DOCS_PENDING: "Documents pending", CONVERTED: "File opened", LOST: "Closed" };
const FILE_LABEL: Record<string, string> = { DRAFT: "Being prepared", SUBMITTED: "Submitted", BANK_LOGIN: "Bank login", UNDER_REVIEW: "Under review", SANCTIONED: "Sanctioned", DISBURSED: "Disbursed", REJECTED: "Rejected", WITHDRAWN: "Withdrawn" };
const REACHED: Record<string, number> = { DRAFT: 1, SUBMITTED: 1, BANK_LOGIN: 2, UNDER_REVIEW: 2, SANCTIONED: 3, DISBURSED: 4 };

const closed = (c: Case) => (c.file ? ["REJECTED", "WITHDRAWN"].includes(c.file.status) : c.status === "LOST");
const stageOf = (c: Case) => (c.file ? (FILE_LABEL[c.file.status] ?? c.file.status) : (LEAD_LABEL[c.status] ?? c.status));

/** One referred case: who, how much, and how far it has come. */
function CaseRow({ c }: { c: Case }) {
  const reached = c.file ? (REACHED[c.file.status] ?? 1) : 0;
  const stopped = closed(c);
  const figure = c.file?.disbursedAmount ? ["Disbursed", c.file.disbursedAmount] : c.file?.sanctionedAmount ? ["Sanctioned", c.file.sanctionedAmount] : ["Asked", c.file?.requestedAmount ?? c.amount];
  return (
    <li className="rounded-xl border border-line p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[14px] font-bold text-navy">{c.name}</p>
          <p className="text-[12px] text-muted">
            Lead #{c.leadNo}
            {c.file && ` · ${c.file.fileNo}`} · {c.loanProduct?.name ?? "Loan not chosen yet"} · {formatDate(c.createdAt)}
          </p>
        </div>
        <div className="text-right">
          <span className={clsx("inline-block rounded-full px-2.5 py-1 text-[11px] font-bold", stopped ? "bg-red-50 text-red-700" : reached >= 3 ? "bg-emerald-50 text-emerald-700" : "bg-gold-pale text-gold-dark")}>{stageOf(c)}</span>
          {figure[1] ? <p className="mt-1 text-[12px] text-muted">{figure[0]} <span className="font-bold text-navy">{formatAmount(figure[1])}</span></p> : null}
        </div>
      </div>
      <ol className="mt-3 grid grid-cols-5 gap-1" aria-label={`Stage: ${stageOf(c)}`}>
        {STEPS.map((step, i) => (
          <li key={step}>
            <span className={clsx("block h-1.5 rounded-full", stopped ? "bg-red-100" : i <= reached ? (i === reached ? "bg-gold" : "bg-navy") : "bg-line")} />
            <span className={clsx("mt-1 block truncate text-[10px] font-semibold", !stopped && i <= reached ? "text-navy" : "text-muted")}>{step}</span>
          </li>
        ))}
      </ol>
      <CaseSend c={c} />
    </li>
  );
}

/** The partner can add documents and information to their case; the team does everything else. */
function CaseSend({ c }: { c: Case }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");

  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setSaid("");
    try {
      await work();
      setSaid(done);
      await queryClient.invalidateQueries({ queryKey: ["partner-leads"] });
    } catch (err) {
      setSaid((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const upload = (files: File[]) =>
    run(async () => {
      for (const file of files) {
        const body = new FormData();
        body.append("file", file);
        await partnerApi(`/partner/leads/${c.id}/files`, { method: "POST", body });
      }
    }, "Uploaded. Our team has been told.");

  return (
    <details className="mt-3 border-t border-line pt-2">
      <summary className="cursor-pointer text-[12px] font-bold text-gold-dark">Send documents or information{c.files?.length ? ` (${c.files.length} sent)` : ""}</summary>
      <div className="mt-2 space-y-2">
        <label className="block text-[12px] text-muted">
          Documents (PDF or photo)
          <input type="file" multiple accept=".pdf,image/*" disabled={busy} className="mt-1 block w-full text-[12px]" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; if (files.length) void upload(files); }} />
        </label>
        {c.files?.length ? <ul className="text-[12px] text-muted">{c.files.map((f) => <li key={f.id} className="truncate">{f.fileName} · {formatDate(f.createdAt)}</li>)}</ul> : null}
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={1000} aria-label="Information for the team" placeholder="Anything our team should know about this case" className="field w-full" />
        <button type="button" className="btn-primary" disabled={busy || !text.trim()} onClick={() => void run(async () => { await partnerApi(`/partner/leads/${c.id}/note`, { method: "POST", body: JSON.stringify({ text }) }); setText(""); }, "Sent to our team.")}>Send information</button>
        {said && <p className="text-[12px] text-navy" role="status">{said}</p>}
      </div>
    </details>
  );
}

const Loading = () => (
  <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
    <Loader2 className="h-4 w-4 animate-spin" /> Loading…
  </p>
);

export function PartnerDashboardPage() {
  const { partner } = usePartnerAuth();
  const [search, setSearch] = useState("");
  const stats = useQuery({ queryKey: ["partner-stats"], queryFn: () => partnerApi<Stats>("/partner/stats") });
  const cases = useQuery({ queryKey: ["partner-leads"], queryFn: () => partnerApi<Case[]>("/partner/leads"), refetchInterval: 60_000 });
  const payouts = useQuery({ queryKey: ["partner-payouts"], queryFn: () => partnerApi<Payout[]>("/partner/payouts") });
  const rateCard = useQuery({ queryKey: ["partner-rate-card"], queryFn: () => partnerApi<RateCard[]>("/partner/commission-structure") });

  const term = search.trim().toLowerCase();
  const shown = (cases.data ?? []).filter((c) => hasAllWords(`${c.name} ${c.leadNo} ${c.file?.fileNo ?? ""}`, term));
  const paid = (payouts.data ?? []).filter((p) => p.status === "PAID").reduce((s, p) => s + Number(p.amount), 0);
  const due = (payouts.data ?? []).filter((p) => p.status !== "PAID").reduce((s, p) => s + Number(p.amount), 0);
  const digits = partner?.contact?.phone.replace(/\D/g, "").slice(-10);
  const tiles = [
    { icon: Briefcase, label: "Cases referred", value: String(stats.data?.totalReferred ?? "—") },
    { icon: CheckCircle2, label: "Files opened", value: stats.data ? `${stats.data.converted} (${stats.data.conversionRate}%)` : "—" },
    { icon: BadgeIndianRupee, label: "Commission paid", value: payouts.data ? formatAmount(paid) : "—" },
    { icon: BadgeIndianRupee, label: "Commission due", value: payouts.data ? formatAmount(due) : "—" },
  ];

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-2xl bg-navy p-5 text-white shadow-lg sm:p-7">
        <span aria-hidden className="absolute -top-16 -right-10 h-48 w-48 rounded-full bg-gold/15 blur-2xl" />
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-gold" />
        <p className="text-[11px] font-bold tracking-[0.18em] text-gold uppercase">{partner?.code ?? "Partner"}</p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">Welcome, {partner?.name.split(" ")[0]}</h1>
        <ul className="mt-4 flex flex-wrap gap-2 text-[12px] text-white/85">
          <li className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1"><Percent className="h-3.5 w-3.5 text-gold" /> Your commission rate {partner?.commissionRate}%</li>
          {partner?.manager && <li className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1"><UserRound className="h-3.5 w-3.5 text-gold" /> Relationship manager: {partner.manager.name}</li>}
        </ul>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(({ icon: Icon, label, value }) => (
          <div key={label} className="rounded-2xl border border-line bg-white p-4 shadow-sm">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-gold-pale text-gold-dark"><Icon className="h-4 w-4" /></span>
            <p className="mt-3 text-[11px] font-bold tracking-wide text-muted uppercase">{label}</p>
            <p className="mt-0.5 text-lg font-extrabold break-words text-navy">{value}</p>
          </div>
        ))}
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-5">
          <Card
            title="Your cases"
            icon={Briefcase}
            aside={
              <span className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted/60" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or number" aria-label="Search your cases" className="field w-48 pl-9" />
              </span>
            }
          >
            {cases.isPending ? <Loading /> : cases.isError ? <p className="text-[13px] text-red-700">{(cases.error as Error).message}</p> : !shown.length ? (
              <p className="py-6 text-center text-[13px] text-muted">{term ? "No case matches." : "No cases yet. Customers you refer appear here."}</p>
            ) : (
              <ul className="space-y-3">{shown.map((c) => <CaseRow key={c.id} c={c} />)}</ul>
            )}
          </Card>

          <Card title="Your commission" icon={BadgeIndianRupee}>
            {payouts.isPending ? <Loading /> : !payouts.data?.length ? (
              <p className="text-[13px] text-muted">Commission appears here once a loan on your case is disbursed and recorded.</p>
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {payouts.data.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-bold text-navy">{p.customer || p.fileNo}</span>
                      <span className="block text-[11px] text-muted">{p.fileNo} · disbursed {formatDate(p.disbursedAt)}</span>
                    </span>
                    <span className="text-right">
                      <span className="block text-[13px] font-bold text-navy">{formatAmount(p.amount)}</span>
                      <span className={clsx("text-[11px] font-bold", p.status === "PAID" ? "text-emerald-700" : "text-gold-dark")}>{p.status === "PAID" ? `Paid ${formatDate(p.paidAt)}` : "Due"}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Commission structure" icon={Percent}>
            {rateCard.isPending ? <Loading /> : (
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b border-line bg-bg-light/60 text-[11px] tracking-wide text-muted uppercase">
                    <tr>{["Loan product", "Commission range", "Avg. loan amount", "Potential earning / deal"].map((h) => <th key={h} className="px-4 py-2.5 font-bold">{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {rateCard.data?.map((c) => (
                      <tr key={c.id} className="border-b border-line/70 last:border-0">
                        <td className="px-4 py-2.5 font-semibold text-navy">{c.label}</td>
                        <td className="px-4 py-2.5 text-muted">{c.minRate}% – {c.maxRate}%</td>
                        <td className="px-4 py-2.5 text-muted">{c.avgAmountLabel}</td>
                        <td className="px-4 py-2.5 font-medium text-gold-dark">{c.earningLabel}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-3 text-[12px] text-muted">Rates may vary by lender, loan amount and partner tier.</p>
          </Card>
        </div>

        <div className="space-y-5 lg:sticky lg:top-5">
          <Card title="Talk to us">
            <p className="text-[13px] text-muted">{partner?.manager ? `Your relationship manager is ${partner.manager.name}.` : "Our team is here to help."}</p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {digits && (
                <>
                  <a className="btn-ghost flex-col !py-3 text-[12px]" href={`tel:+91${digits}`}><Phone className="h-5 w-5 text-gold-dark" /> Call</a>
                  <a className="btn-ghost flex-col !py-3 text-[12px]" target="_blank" rel="noreferrer" href={`https://wa.me/91${digits}?text=${encodeURIComponent(`Hello, my Partner ID is ${partner?.code ?? ""}.`)}`}><MessageCircle className="h-5 w-5 text-emerald-600" /> WhatsApp</a>
                </>
              )}
              {partner?.contact?.email && <a className="btn-ghost flex-col !py-3 text-[12px]" href={`mailto:${partner.contact.email}`}><Mail className="h-5 w-5 text-gold-dark" /> Email</a>}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
