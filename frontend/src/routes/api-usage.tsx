import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown } from "lucide-react";
import { api } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { PageHeader } from "../components/app-shell";

type Period = { calls: number; failed: number; tokensIn: number; tokensOut: number; estUsd: number | null; operations: Record<string, number> };
type Summary = {
  generatedAt: string;
  trackingSince: string | null;
  months: { thisMonth: string; lastMonth: string };
  services: { name: string; thisMonth: Period; lastMonth: Period }[];
  plivo: { balance: { amount: number; symbol: string } | null; configured: boolean };
  voice: { thisMonth: { calls: number; minutes: number }; lastMonth: { calls: number; minutes: number } };
  whatsapp: { thisMonth: number; lastMonth: number };
  alerts: string[];
  balances: { service: string; balance: string | null; usedThisMonth: string | null; usedLastMonth: string | null; note: string }[];
  rates: { sarvamInrPerMin: number | null; whatsappInrPerMessage: number | null };
  spend: { thisMonth: { sarvamInr: number | null; whatsappInr: number | null }; lastMonth: { sarvamInr: number | null; whatsappInr: number | null } };
};

const WHAT: Record<string, string> = {
  OpenAI: "Website assistant, WhatsApp intake, lender-offer reading, loan profile",
  Sarvam: "Reading calls and documents, and sending outbound calls to the voice agent",
  Plivo: "Calling and phone numbers",
  "WhatsApp (Meta)": "Messages the CRM sends on WhatsApp, including sign-in codes for people with no email",
};
/** Where to look up each service's balance or bill: a page of this CRM, or the provider's own billing page in a new tab. */
const WHERE: Record<string, { text: string; href: string; external: boolean; also?: { text: string; href: string } }> = {
  Plivo: { text: "Live here (Telecaller)", href: "/crm/telephony", external: false, also: { text: "Plivo console → Add credits", href: "https://console.plivo.com/" } },
  OpenAI: { text: "platform.openai.com → Settings → Billing", href: "https://platform.openai.com/settings/organization/billing/overview", external: true },
  "WhatsApp (Meta)": { text: "Meta Business settings → Payments", href: "https://business.facebook.com/billing_hub/accounts", external: true },
  "Sarvam (voice)": { text: "Sarvam dashboard → Billing", href: "https://dashboard.sarvam.ai/", external: true },
};
const LINK = "font-medium text-navy underline underline-offset-2 hover:text-gold-dark";
const n = (v: number) => v.toLocaleString("en-IN");
const monthName = (iso: string) => new Date(iso).toLocaleString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const usd = (v: number | null) => (v === null ? "—" : `$${v < 1 ? v.toFixed(3) : v.toFixed(2)}`);
const TH = "px-4 py-2.5 font-bold";

/** Steps for finding the two rupee rates, open while either is missing. */
function RatesHelp({ sarvamSet, waSet }: { sarvamSet: boolean; waSet: boolean }) {
  const missing = [!sarvamSet && "Sarvam", !waSet && "WhatsApp"].filter(Boolean).join(" and ");
  return (
    <details className="card group p-4 text-[13px]" open={!sarvamSet || !waSet}>
      <summary className="flex cursor-pointer list-none items-center justify-between font-bold text-navy">
        <span>
          Show rupee costs: set the two rates{" "}
          {missing ? <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800">{missing} missing</span> : <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700">both set</span>}
        </span>
        <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
      </summary>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div>
          <p className="font-semibold text-navy">
            RATE_SARVAM_INR_PER_MIN <span className="font-normal text-muted">(₹ per minute of voice call)</span>
          </p>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-muted">
            <li>Open the Sarvam dashboard and go to Billing (or Usage).</li>
            <li>Find what was charged for voice calls last month, in ₹, and the minutes it covers.</li>
            <li>Divide: charged ÷ minutes. Example: ₹600 for 120 minutes is 5.</li>
            <li>If Billing only shows a price per minute, use that number as it is.</li>
          </ol>
        </div>
        <div>
          <p className="font-semibold text-navy">
            RATE_WHATSAPP_INR_PER_MESSAGE <span className="font-normal text-muted">(₹ per message we send)</span>
          </p>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-muted">
            <li>Open Meta Business settings → Payments (or WhatsApp Manager → Insights).</li>
            <li>Find what Meta charged last month for WhatsApp, in ₹.</li>
            <li>Divide by the WhatsApp messages the CRM sent in that month (the last-month figure in the table above).</li>
            <li>Meta's price differs by message type (marketing, utility, sign-in code), so this gives one average figure.</li>
          </ol>
        </div>
      </div>
      <p className="mt-3 text-muted">
        Then ask whoever manages the server to add two lines to the CRM's settings file (<code>RATE_SARVAM_INR_PER_MIN=5</code> and <code>RATE_WHATSAPP_INR_PER_MESSAGE=0.8</code>, with your own numbers) and restart the CRM. Costs here are estimates; the providers' own bills are the truth.
      </p>
    </details>
  );
}

export function ApiUsagePage() {
  const q = useQuery({ queryKey: ["api-usage"], queryFn: () => api<Summary>("/api-usage"), refetchInterval: 60_000 });
  const d = q.data;
  const cur = d ? monthName(d.months.thisMonth) : "This month";
  const prev = d ? monthName(d.months.lastMonth) : "Last month";

  return (
    <>
      <PageHeader title="API usage" subtitle="What the CRM uses from outside services, so nothing runs dry or costs more than expected" />
      <div className="space-y-4 px-4 py-4 lg:px-6">
        {q.isPending ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : q.isError ? (
          <p className="text-sm text-red-600">{(q.error as Error).message}</p>
        ) : (
          <>
            {d!.alerts.length > 0 && (
              <ul className="space-y-1 rounded-lg bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
                {d!.alerts.map((a, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    {a}
                  </li>
                ))}
              </ul>
            )}

            <section>
              <h2 className="mb-2 text-[12px] font-bold tracking-wide text-muted uppercase">Balance and spending</h2>
              <div className="card overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b border-line bg-bg-light/60 text-[11px] tracking-wide text-muted uppercase">
                    <tr>
                      <th className={TH}>Service</th>
                      <th className={TH}>Balance left</th>
                      <th className={TH}>{cur}</th>
                      <th className={TH}>{prev}</th>
                      <th className={TH}>Where to check</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d!.balances.map((b) => (
                      <tr key={b.service} className="border-b border-line/70 align-top last:border-0">
                        <td className="px-4 py-3 font-semibold text-navy">{b.service}</td>
                        <td className="px-4 py-3 font-bold">{b.balance ?? <span className="font-normal text-muted">In provider</span>}</td>
                        <td className="px-4 py-3">{b.usedThisMonth ?? "—"}</td>
                        <td className="px-4 py-3 text-muted">{b.usedLastMonth ?? "—"}</td>
                        <td className="px-4 py-3 text-[12px] text-muted">
                          {WHERE[b.service] ? (
                            <>
                              <a href={WHERE[b.service]!.href} className={LINK} {...(WHERE[b.service]!.external ? { target: "_blank", rel: "noreferrer noopener" } : {})}>
                                {WHERE[b.service]!.text}
                                {WHERE[b.service]!.external ? " ↗" : ""}
                              </a>
                              {WHERE[b.service]!.also && (
                                <a href={WHERE[b.service]!.also!.href} target="_blank" rel="noreferrer noopener" className={`${LINK} mt-1 block`}>
                                  {WHERE[b.service]!.also!.text} ↗
                                </a>
                              )}
                            </>
                          ) : (
                            ""
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-1.5 text-[12px] text-muted">
                {!d!.plivo.configured ? "Plivo is not connected: add its login to the server settings. " : ""}
                Voice: {n(d!.voice.thisMonth.calls)} calls this month, {d!.voice.thisMonth.minutes} min. WhatsApp: {n(d!.whatsapp.thisMonth)} messages sent ({n(d!.whatsapp.lastMonth)} last month). OpenAI cost is an estimate from tokens ({usd(d!.services.find((s) => s.name === "OpenAI")?.thisMonth.estUsd ?? null)} so far).
              </p>
            </section>

            <RatesHelp sarvamSet={d!.rates.sarvamInrPerMin !== null} waSet={d!.rates.whatsappInrPerMessage !== null} />

            <section>
              <h2 className="mb-2 text-[12px] font-bold tracking-wide text-muted uppercase">Requests the CRM made</h2>
              <div className="card overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b border-line bg-bg-light/60 text-[11px] tracking-wide text-muted uppercase">
                    <tr>
                      <th className={TH}>Service</th>
                      <th className={`${TH} text-right`}>{cur}</th>
                      <th className={`${TH} text-right`}>Failed</th>
                      <th className={`${TH} text-right`}>Tokens</th>
                      <th className={`${TH} text-right`}>{prev}</th>
                      <th className={TH}>What for</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d!.services.map((s) => {
                      const ops = Object.entries(s.thisMonth.operations).map(([k, v]) => `${k} ${n(v)}`).join(" · ");
                      const tokens = s.thisMonth.tokensIn + s.thisMonth.tokensOut;
                      return (
                        <tr key={s.name} className="border-b border-line/70 align-top last:border-0">
                          <td className="px-4 py-3 font-semibold text-navy">{s.name}</td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">{n(s.thisMonth.calls)}</td>
                          <td className={`px-4 py-3 text-right tabular-nums ${s.thisMonth.failed ? "font-semibold text-red-700" : "text-muted"}`}>{n(s.thisMonth.failed)}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-muted">{tokens > 0 ? n(tokens) : "—"}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-muted">{n(s.lastMonth.calls)}</td>
                          <td className="px-4 py-3 text-[12px] text-muted">
                            {WHAT[s.name] ?? ""}
                            {ops && <span className="block">{ops}</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <p className="text-[12px] text-muted">
              Request counts began {d!.trackingSince ? formatDateTime(d!.trackingSince) : "when this page was first deployed"}; anything before that is not in them. Voice and WhatsApp counts come from our own records and go further back. Sarvam's own bill and balance are in Sarvam's dashboard.
            </p>
          </>
        )}
      </div>
    </>
  );
}
