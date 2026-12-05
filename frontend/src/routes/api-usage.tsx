import { PageHeader } from "../components/app-shell";

type Service = { name: string; what: string; note: string; links: { text: string; href: string; external: boolean }[] };

const noLink = (partner: string) => `${partner} does not provide a link to connect its balance or bill to the CRM. Check it on their site.`;

const SERVICES: Service[] = [
  {
    name: "Plivo",
    what: "Calling and phone numbers",
    note: "The balance shows live on the Telecaller page.",
    links: [
      { text: "Telecaller page", href: "/crm/telephony", external: false },
      { text: "Plivo console → Add credits", href: "https://console.plivo.com/", external: true },
    ],
  },
  {
    name: "OpenAI",
    what: "Website assistant, WhatsApp intake, lender-offer reading, loan profile",
    note: noLink("OpenAI"),
    links: [{ text: "OpenAI → Billing", href: "https://platform.openai.com/settings/organization/billing/overview", external: true }],
  },
  {
    name: "WhatsApp (Meta)",
    what: "Messages the CRM sends on WhatsApp, including sign-in codes",
    note: noLink("Meta"),
    links: [{ text: "Meta Business → Payments", href: "https://business.facebook.com/billing_hub/accounts", external: true }],
  },
  {
    name: "Sarvam (voice)",
    what: "Reading calls and documents, and outbound calls by the voice agent",
    note: noLink("Sarvam"),
    links: [{ text: "Sarvam dashboard → Billing", href: "https://dashboard.sarvam.ai/", external: true }],
  },
];

export function ApiUsagePage() {
  return (
    <>
      <PageHeader title="API usage" subtitle="Where to check the balance and bill of each outside service" />
      <div className="grid gap-4 px-4 py-4 md:grid-cols-2 lg:px-6">
        {SERVICES.map((s) => (
          <section key={s.name} className="card space-y-2 p-4 text-[13px]">
            <div>
              <h2 className="text-sm font-bold text-navy">{s.name}</h2>
              <p className="text-muted">{s.what}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {s.links.map((l) => (
                <a key={l.href} href={l.href} className="btn-ghost" {...(l.external ? { target: "_blank", rel: "noreferrer noopener" } : {})}>
                  {l.text}
                  {l.external ? " ↗" : ""}
                </a>
              ))}
            </div>
            <p className="text-[12px] text-muted">{s.note}</p>
          </section>
        ))}
      </div>
    </>
  );
}
