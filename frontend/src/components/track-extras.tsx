import { useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Check, FileText, FolderOpen, Gauge, Landmark, LifeBuoy, Loader2, Mail, MessageCircle, Phone, Scale, Send, ShieldCheck, Upload, type LucideIcon } from "lucide-react";
import clsx from "clsx";
import { borrowerApi } from "../lib/borrower-api";
import { formatDate } from "../lib/format";

type Line = { label: string; description: string | null; category: string; received: boolean };
type Files = { canUpload: boolean; maxFileMb: number; checklist: Line[]; mine: { id: string; fileName: string; category: string; createdAt: string }[] };

const NEXT: Record<string, string> = {
  DRAFT: "We are preparing your file. Send us the documents listed below so it can go to the bank.",
  SUBMITTED: "Your file is with our team. We check the documents before it goes to the bank.",
  BANK_LOGIN: "Your file is logged in with the bank. The bank may call you to verify your details.",
  UNDER_REVIEW: "The bank is reviewing your file. Please keep your phone available and send any paper they ask for.",
  SANCTIONED: "Your loan is sanctioned. Check the terms with your GCS expert before disbursal.",
  DISBURSED: "Your loan is disbursed. Contact us for anything else you need.",
};

/** One section of the tracking page. */
export function Card({ title, icon: Icon, aside, children }: { title: string; icon?: LucideIcon; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2.5 text-[15px] font-bold text-navy">
          {Icon ? (
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-gold-pale text-gold-dark">
              <Icon className="h-4 w-4" />
            </span>
          ) : (
            <span className="h-4 w-1 rounded-full bg-gold" />
          )}
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function NextStep({ status }: { status: string }) {
  if (!NEXT[status]) return null;
  return (
    <div className="mt-5 flex gap-3 rounded-xl border border-gold/40 bg-gold-pale/40 px-4 py-3">
      <span className="w-1 shrink-0 rounded-full bg-gold" />
      <p className="text-[13px] text-ink">
        <span className="block font-bold text-navy">What happens now</span>
        {NEXT[status]}
      </p>
    </div>
  );
}

/** The documents asked for on this file, with an upload button against each. */
export function TrackDocuments() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["borrower-documents"], queryFn: () => borrowerApi<Files>("/borrower/documents") });
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<{ category: string; item?: string }>({ category: "Other" });
  const [busyFor, setBusyFor] = useState("");

  const upload = useMutation({
    mutationFn: async (picked: File[]) => {
      for (const file of picked) {
        const body = new FormData();
        body.append("file", file);
        body.append("category", target.current.category);
        if (target.current.item) body.append("item", target.current.item);
        await borrowerApi("/borrower/documents", { method: "POST", body });
      }
    },
    onSettled: () => {
      setBusyFor("");
      if (input.current) input.current.value = "";
      void queryClient.invalidateQueries({ queryKey: ["borrower-documents"] });
    },
  });
  const pick = (category: string, item?: string) => {
    target.current = { category, ...(item && { item }) };
    setBusyFor(item ?? "other");
    input.current?.click();
  };

  const d = query.data;
  const received = d?.checklist.filter((l) => l.received).length ?? 0;
  const total = d?.checklist.length ?? 0;
  const groups = [...new Set(d?.checklist.map((l) => l.category) ?? [])].map((name) => ({ name, lines: d!.checklist.filter((l) => l.category === name) }));
  const button = (key: string, label: string, onClick: () => void, quiet = false) => (
    <button
      type="button"
      className={clsx("inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-bold transition disabled:opacity-50", quiet ? "text-muted hover:bg-bg-light hover:text-navy" : "bg-navy text-white hover:bg-navy/90")}
      disabled={upload.isPending}
      onClick={onClick}
    >
      {upload.isPending && busyFor === key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} {label}
    </button>
  );

  return (
    <div id="documents">
      <Card title="Your documents" icon={FolderOpen} aside={total > 0 && <span className="rounded-full bg-bg-light px-3 py-1 text-[12px] font-bold text-navy">{received} of {total} received</span>}>
        {query.isPending ? (
          <p className="flex items-center gap-2 text-[13px] text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
        ) : query.isError || !d ? (
          <p className="text-[13px] text-red-700">{(query.error as Error | null)?.message ?? "Could not load your documents"}</p>
        ) : (
          <>
            {total > 0 && (
              <div className="h-2 overflow-hidden rounded-full bg-bg-light" role="progressbar" aria-valuenow={received} aria-valuemin={0} aria-valuemax={total}>
                <div className="h-full rounded-full bg-gold transition-all duration-500" style={{ width: `${(received / total) * 100}%` }} />
              </div>
            )}
            <p className="mt-2 text-[12px] text-muted">
              {d.canUpload ? `PDF or a clear photo, up to ${d.maxFileMb} MB each. Never send a password, PIN or bank OTP.` : "This file is closed, so documents can no longer be added."}
            </p>
            {upload.isError && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{(upload.error as Error).message}</p>}
            <input ref={input} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,application/pdf,image/*" className="hidden" onChange={(e) => (e.target.files?.length ? upload.mutate([...e.target.files]) : setBusyFor(""))} />
            <div className="mt-4 space-y-4">
              {groups.map((g) => (
                <div key={g.name}>
                  <p className="mb-1.5 flex items-center justify-between text-[11px] font-bold tracking-wide text-muted uppercase">
                    <span>{g.name}</span>
                    <span>{g.lines.filter((l) => l.received).length}/{g.lines.length}</span>
                  </p>
                  <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                    {g.lines.map((l) => (
                      <li key={l.label} className={clsx("flex items-center gap-3 px-3 py-3", l.received && "bg-emerald-50/50")}>
                        <span className={clsx("grid h-8 w-8 shrink-0 place-items-center rounded-lg", l.received ? "bg-emerald-500 text-white" : "bg-bg-light text-muted")}>
                          {l.received ? <Check className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] leading-snug font-semibold break-words text-navy">{l.label}</span>
                          {l.received ? <span className="block text-[11px] font-semibold text-emerald-700">Received</span> : l.description && <span className="block text-[11px] leading-snug text-muted">{l.description}</span>}
                        </span>
                        {d.canUpload && button(l.label, l.received ? "Add more" : "Upload", () => pick(l.category, l.label), l.received)}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            {d.canUpload && (
              <button type="button" disabled={upload.isPending} onClick={() => pick("Other")} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line px-4 py-4 text-[13px] font-bold text-navy transition hover:border-gold hover:bg-gold-pale/20 disabled:opacity-50">
                {upload.isPending && busyFor === "other" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4 text-gold-dark" />} Upload another document
              </button>
            )}
            {d.mine.length > 0 && (
              <div className="mt-4 rounded-xl bg-bg-light/70 p-3.5">
                <p className="text-[11px] font-bold tracking-wide text-muted uppercase">Sent by you ({d.mine.length})</p>
                <ul className="mt-2 space-y-1.5">
                  {d.mine.map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-3 text-[12px]">
                      <span className="flex min-w-0 items-center gap-2 text-ink"><FileText className="h-3.5 w-3.5 shrink-0 text-gold-dark" /><span className="truncate">{m.fileName}</span></span>
                      <span className="shrink-0 text-muted">{formatDate(m.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}

/** How to reach the team: call, WhatsApp, email, or leave a message on the file. */
export function TrackHelp({ advisor, contact, gcsId }: { advisor: string | null; contact: { company: string; phone: string; email: string }; gcsId: string }) {
  const [text, setText] = useState("");
  const send = useMutation({
    mutationFn: () => borrowerApi("/borrower/message", { method: "POST", body: JSON.stringify({ message: text.trim() }) }),
    onSuccess: () => setText(""),
  });
  const digits = contact.phone.replace(/\D/g, "").slice(-10);
  const way = "flex flex-col items-center gap-1.5 rounded-xl border border-line px-2 py-3 text-[12px] font-bold text-navy transition hover:border-gold hover:bg-gold-pale/20";
  return (
    <Card title="Need help?" icon={LifeBuoy}>
      <p className="text-[13px] text-muted">
        {advisor ? <>Your GCS expert is <span className="font-semibold text-navy">{advisor}</span>.</> : "Our team is here to help."} Quote <span className="font-semibold whitespace-nowrap text-navy">{gcsId}</span> when you contact us.
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {digits && (
          <>
            <a className={way} href={`tel:+91${digits}`}><Phone className="h-5 w-5 text-gold-dark" /> Call</a>
            <a className={way} target="_blank" rel="noreferrer" href={`https://wa.me/91${digits}?text=${encodeURIComponent(`Hello, my GCS ID is ${gcsId}.`)}`}><MessageCircle className="h-5 w-5 text-emerald-600" /> WhatsApp</a>
          </>
        )}
        {contact.email && <a className={way} href={`mailto:${contact.email}?subject=${encodeURIComponent(gcsId)}`}><Mail className="h-5 w-5 text-gold-dark" /> Email</a>}
      </div>
      <form className="mt-4 border-t border-line pt-4" onSubmit={(e) => { e.preventDefault(); if (text.trim().length >= 3) send.mutate(); }}>
        <label className="text-[13px] font-bold text-navy" htmlFor="track-message">Message us or ask for a call back</label>
        <textarea id="track-message" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} rows={3} className="field mt-2 w-full resize-none py-2 font-normal" placeholder="e.g. Please call me after 5 pm" />
        <button type="submit" className="btn-primary mt-2 w-full justify-center py-2.5" disabled={send.isPending || text.trim().length < 3}>
          {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send message
        </button>
        {send.isSuccess && <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-[12px] font-semibold text-emerald-700">Sent. Our team has your message.</p>}
        {send.isError && <p className="mt-2 text-[12px] font-medium text-red-700">{(send.error as Error).message}</p>}
      </form>
    </Card>
  );
}

const SERVICES = [
  { icon: Gauge, title: "Your CIBIL report", text: "Request your credit report and see where you stand.", path: "/cibil" },
  { icon: ShieldCheck, title: "CIBIL advisory", text: "Understand your report, spot errors and plan next steps.", path: "/cibil-advisory" },
  { icon: Scale, title: "CA & Legal services", text: "ITR, GST, company, agreements and property papers.", path: "/ca-legal-services" },
  { icon: Landmark, title: "Another loan", text: "Home, business, property and other loans.", path: "/" },
];

export function TrackServices({ siteUrl }: { siteUrl: string }) {
  return (
    <section className="overflow-hidden rounded-2xl bg-navy p-5 shadow-sm">
      <h2 className="text-[15px] font-bold text-white">Other ways we can help</h2>
      <span className="mt-2 block h-0.5 w-10 rounded-full bg-gold" />
      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
        {SERVICES.map(({ icon: Icon, title, text, path }) => (
          <a key={title} href={`${siteUrl}${path}`} target="_blank" rel="noreferrer" className="group flex items-start gap-3 rounded-xl bg-white/[0.07] p-3.5 transition hover:bg-white/[0.14]">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-gold text-navy"><Icon className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-bold text-white">{title}</span>
              <span className="block text-[12px] leading-snug text-white/65">{text}</span>
            </span>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-white/40 transition group-hover:translate-x-0.5 group-hover:text-gold" />
          </a>
        ))}
      </div>
    </section>
  );
}
