import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Check, FileCheck2, Gauge, Landmark, Loader2, Mail, MessageCircle, Phone, Scale, Send, ShieldCheck, Upload } from "lucide-react";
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

export function NextStep({ status }: { status: string }) {
  if (!NEXT[status]) return null;
  return (
    <p className="mt-4 rounded-lg border border-gold/40 bg-gold-pale/40 px-3.5 py-2.5 text-[13px] text-ink">
      <span className="font-semibold text-navy">What happens now: </span>
      {NEXT[status]}
    </p>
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
  const button = (key: string, label: string, onClick: () => void) => (
    <button type="button" className="btn-ghost shrink-0 text-[12px]" disabled={upload.isPending} onClick={onClick}>
      {upload.isPending && busyFor === key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} {label}
    </button>
  );

  return (
    <section className="card p-5" id="documents">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold text-navy">Your documents</h2>
        {d && d.checklist.length > 0 && <p className="text-[12px] font-semibold text-muted">{received} of {d.checklist.length} received</p>}
      </div>
      {query.isPending ? (
        <p className="mt-3 flex items-center gap-2 text-[13px] text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
      ) : query.isError || !d ? (
        <p className="mt-3 text-[13px] text-red-700">{(query.error as Error | null)?.message ?? "Could not load your documents"}</p>
      ) : (
        <>
          {d.checklist.length > 0 && (
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-gold" style={{ width: `${(received / d.checklist.length) * 100}%` }} />
            </div>
          )}
          <p className="mt-2 text-[12px] text-muted">
            {d.canUpload ? `PDF or a clear photo, up to ${d.maxFileMb} MB each. Never send a password, PIN or bank OTP.` : "This file is closed, so documents can no longer be added."}
          </p>
          {upload.isError && <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(upload.error as Error).message}</p>}
          <input ref={input} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,application/pdf,image/*" className="hidden" onChange={(e) => (e.target.files?.length ? upload.mutate([...e.target.files]) : setBusyFor(""))} />
          <ul className="mt-3 divide-y divide-line/70">
            {d.checklist.map((l) => (
              <li key={`${l.category}|${l.label}`} className="flex items-center gap-3 py-2.5">
                <span className={clsx("grid h-6 w-6 shrink-0 place-items-center rounded-full", l.received ? "bg-emerald-500 text-white" : "border border-line bg-bg-light text-muted")}>
                  {l.received ? <Check className="h-3.5 w-3.5" /> : <FileCheck2 className="h-3.5 w-3.5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold break-words text-navy">{l.label}</span>
                  <span className="block text-[11px] text-muted">{l.received ? "Received" : (l.description ?? l.category)}</span>
                </span>
                {d.canUpload && button(l.label, l.received ? "Add more" : "Upload", () => pick(l.category, l.label))}
              </li>
            ))}
          </ul>
          {d.canUpload && <div className="mt-3">{button("other", "Upload another document", () => pick("Other"))}</div>}
          {d.mine.length > 0 && (
            <div className="mt-4 rounded-lg bg-bg-light/70 p-3">
              <p className="text-[11px] font-bold tracking-wide text-muted uppercase">Sent by you ({d.mine.length})</p>
              <ul className="mt-1.5 space-y-1">
                {d.mine.map((m) => (
                  <li key={m.id} className="flex justify-between gap-3 text-[12px]">
                    <span className="min-w-0 truncate text-ink">{m.fileName}</span>
                    <span className="shrink-0 text-muted">{formatDate(m.createdAt)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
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
  return (
    <section className="card p-5">
      <h2 className="text-sm font-bold text-navy">Need help?</h2>
      <p className="mt-1 text-[13px] text-muted">{advisor ? `Your GCS expert is ${advisor}.` : "Our team is here to help."} Quote {gcsId} when you contact us.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {digits && (
          <>
            <a className="btn-primary" href={`tel:+91${digits}`}><Phone className="h-4 w-4" /> Call us</a>
            <a className="btn-ghost" target="_blank" rel="noreferrer" href={`https://wa.me/91${digits}?text=${encodeURIComponent(`Hello, my GCS ID is ${gcsId}.`)}`}><MessageCircle className="h-4 w-4" /> WhatsApp</a>
          </>
        )}
        {contact.email && <a className="btn-ghost" href={`mailto:${contact.email}?subject=${encodeURIComponent(gcsId)}`}><Mail className="h-4 w-4" /> Email</a>}
      </div>
      <form className="mt-4" onSubmit={(e) => { e.preventDefault(); if (text.trim().length >= 3) send.mutate(); }}>
        <label className="text-[13px] font-semibold text-navy" htmlFor="track-message">Send a message or ask for a call back</label>
        <textarea id="track-message" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} rows={3} className="field mt-1.5 w-full resize-none py-2 font-normal" placeholder="e.g. Please call me after 5 pm" />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button type="submit" className="btn-primary" disabled={send.isPending || text.trim().length < 3}>
            {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send
          </button>
          {send.isSuccess && <p className="text-[12px] font-semibold text-emerald-700">Sent. Our team has your message.</p>}
          {send.isError && <p className="text-[12px] font-medium text-red-700">{(send.error as Error).message}</p>}
        </div>
      </form>
    </section>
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
    <section>
      <h2 className="mb-3 text-sm font-bold text-navy">Other ways we can help</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {SERVICES.map(({ icon: Icon, title, text, path }) => (
          <a key={title} href={`${siteUrl}${path}`} target="_blank" rel="noreferrer" className="card group flex items-start gap-3 p-4 transition hover:-translate-y-0.5 hover:border-gold">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-navy text-gold"><Icon className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-bold text-navy">{title}</span>
              <span className="block text-[12px] text-muted">{text}</span>
            </span>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-muted group-hover:text-gold-dark" />
          </a>
        ))}
      </div>
    </section>
  );
}
