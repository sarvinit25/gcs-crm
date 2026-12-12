import { ApplicantTermsEditor, KeyFieldsEditor, type ApplicantTerm, type KeyValues } from "../components/policy-key-fields";
import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Check, ContactRound, FileText, Loader2, Plus, ScanText, Trash2, Upload, Users } from "lucide-react";
import clsx from "clsx";
import { api, tokenStore } from "../lib/api";
import { PolicyOnePager } from "../components/policy-one-pager";
import { formatDateTime } from "../lib/format";
import { PageHeader } from "../components/app-shell";
import { Modal } from "../components/modal";
import { OfferOriginal } from "../components/offer-original";
import { ask } from "../components/confirm";
import { ProgramTables, type ProgramTable } from "../components/program-tables";
import { ConditionsEditor, type Conditions } from "../components/policy-extras-editor";
import { PolicyEditor, type PolicyRow } from "../components/lender-policies";
import { useAuth } from "../lib/auth";
import { OcrCards, type Card, type Lender } from "../components/ocr-cards";
import { OcrPeople, type Original, type Person } from "../components/ocr-people";

type Kind = "LENDER_OFFER" | "SERVICE_PROVIDER" | "OTHER";
type Contact = { name: string | null; designation: string | null; phone: string | null; email: string | null };
type Terms = {
  scheme: string | null; productSlug: string | null; productLine?: string | null; mergeInto?: string | null; tables?: ProgramTable[];
  minAmount: number | null; maxAmount: number | null; minRate: number | null; maxRate: number | null;
  minTenureMonths: number | null; maxTenureMonths: number | null; rateType: "FLOATING" | "FIXED" | null;
  processingFee: string | null; employmentTypes: string[]; gstRequired: boolean | null; minCreditScore: number | null;
  allIndia: boolean | null; cities: string[]; ltv: string | null; documents: string[]; charges: string | null; turnaround: string | null; notes: string | null;
  evidence?: Record<string, string>;
  propertyTypes?: string[]; applicantTerms?: ApplicantTerm[]; keyFields?: KeyValues;
  foirPct?: number | null; loginFee?: string | null; minAge?: number | null; maxAge?: number | null; minTurnover?: number | null;
  minVintageMonths?: number | null; who?: string | null; conditions?: Conditions;
};
type Flag = { scheme: string; field: string; label: string; reason: string; readingA?: string | null; readingB?: string | null; evidence?: string | null };
type Checks = { readings: 1 | 2; input: "text" | "pdf" | "image"; flags: Flag[] };
const WHY: Record<string, string> = { "readings-differ": "The two readings disagreed", "out-of-range": "Looks wrong (outside a sensible range)", "proof-mismatch": "The quoted line on the flyer does not show this figure", "scheme-in-one-reading": "Only one reading found this scheme" };
type Extraction = { kind: Kind; summary: string; lenderName: string | null; lenderType: "BANK" | "NBFC" | null; website: string | null; contacts: Contact[]; offers: Terms[]; validTill?: string | null; checks?: Checks };
type Row = { id: string; source: string; fileName: string | null; kind: Kind | "LEADS" | "VISITING_CARD"; summary: string | null; status: string; createdAt: string; createdByName: string | null; lenderName: string | null; offerCount: number };
/** Lead lists and visiting cards are listed beside lender offers. */
const OTHER_UPLOAD: Record<string, { text: string; tone: string; icon: typeof Users }> = {
  LEADS: { text: "Leads", tone: "bg-sky-50 text-sky-700", icon: Users },
  VISITING_CARD: { text: "Visiting card", tone: "bg-violet-50 text-violet-700", icon: ContactRound },
};
type Detail = Row & {
  extracted: Extraction; hasFile: boolean; rawText: string | null; mimeType: string | null; lenderMatch: { id: string; name: string } | null;
  preview: { productSlug: string; productName: string; exists: boolean; schemes: number; changes: string[]; programs?: { name: string }[]; conditions?: Record<string, unknown>; conflicts?: Conflict[] }[]; skipped: number; sheetFound?: string[]; sheetPreview?: Record<string, string | number | string[] | null>;
  heldPrograms?: Record<string, string[]>; similar?: { id: string; name: string }[];
  lenders: { id: string; name: string }[]; products: { slug: string; name: string }[];
  appliedSummary: Applied | null; duplicate?: boolean;
};
type Conflict = { key: string; program: string; field: string; label: string; held: string; flyer: string };
type Applied = {
  kept?: { product: string; program: string; label: string; held: string; flyer: string }[];
  lender: { name: string; isNew: boolean }; created: string[]; updated: string[]; unchanged: string[];
  changes: { product: string; items: string[] }[]; contactsAdded: number; contactsUpdated: number; lenderFilled: string[]; skippedProducts: number;
  sheetFilled?: string[]; sheetDiffers?: { label: string; held: string; flyer: string }[];
};

const KIND_LABEL: Record<Kind, { text: string; tone: string }> = {
  LENDER_OFFER: { text: "Lender offer", tone: "bg-emerald-50 text-emerald-700" },
  SERVICE_PROVIDER: { text: "Service provider, not a lender", tone: "bg-amber-50 text-amber-800" },
  OTHER: { text: "Not relevant", tone: "bg-slate-100 text-slate-600" },
};
const BLANK_TERMS: Terms = {
  scheme: null, productSlug: null, minAmount: null, maxAmount: null, minRate: null, maxRate: null, minTenureMonths: null, maxTenureMonths: null,
  rateType: null, processingFee: null, employmentTypes: [], gstRequired: null, minCreditScore: null, allIndia: null, cities: [], ltv: null,
  documents: [], charges: null, turnaround: null, notes: null,
};
const FIELD = "field font-normal";
const LABEL = "grid gap-1 text-[12px] font-semibold text-navy";

/** Rupee figures read better in lakh and crore. */
const readable = (field: string, v: string) => {
  const n = Number(v);
  if (!/Amount$/.test(field) || !Number.isFinite(n)) return v;
  return `₹${n.toLocaleString("en-IN")}`;
};

const numOrNull = (v: string) => (v.trim() === "" ? null : Number(v));
const csv = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean);

function ChecksPanel({ x }: { x: Extraction }) {
  const c = x.checks;
  if (x.kind !== "LENDER_OFFER") return null;
  if (!c) return <p className="rounded-lg bg-amber-50 p-2 text-[12.5px] text-amber-900">This reading was made before the double-check existed. Compare it with the flyer before adding.</p>;
  const why = c.flags.length > 0 ? `${c.flags.length} figure${c.flags.length > 1 ? "s were" : " was"} left blank because the readings did not agree or looked wrong.` : c.readings < 2 ? "Only one reading could be made." : c.input === "image" ? "Picture flyers are always checked by a person." : null;
  return (
    <div className="space-y-2 text-[12.5px]">
      {why && <p className="rounded-lg bg-amber-50 p-2 text-amber-900"><b>Not added automatically.</b> {why} Look at the flyer, fill what is blank, then add it.</p>}
      {c.flags.length > 0 && (
        <div className="rounded-lg border border-amber-300 p-2">
          <p className="mb-1 font-bold text-amber-900">Check these against the flyer</p>
          <ul className="space-y-1">
            {c.flags.map((f, i) => (
              <li key={i}><b>{f.scheme}: {f.label}</b> — {WHY[f.reason] ?? f.reason}
                {f.readingA != null || f.readingB != null ? <> (first reading: {f.readingA ?? "blank"}; second reading: {f.readingB ?? "blank"})</> : null}
                {f.evidence ? <> — flyer line: “{f.evidence}”</> : null}</li>
            ))}
          </ul>
        </div>
      )}
      {c.flags.length === 0 && c.readings === 2 && <p className="text-muted">Read twice and both readings agree.</p>}
    </div>
  );
}

function ProofList({ t }: { t: Terms }) {
  const e = Object.entries(t.evidence ?? {});
  if (e.length === 0) return null;
  return (
    <details className="mt-2 text-[12px] text-muted">
      <summary className="cursor-pointer font-semibold">Where each figure came from on the flyer</summary>
      <ul className="mt-1 space-y-0.5">{e.map(([k, q]) => <li key={k}><b>{k}</b>: “{q}”</li>)}</ul>
    </details>
  );
}

function TermsEditor({ t, products, held, onChange, onRemove }: { t: Terms; products: Detail["products"]; held: string[]; onChange: (t: Terms) => void; onRemove: () => void }) {
  const set = <K extends keyof Terms>(k: K, v: Terms[K]) => onChange({ ...t, [k]: v });
  return (
    <div className="rounded-lg border border-line p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-[13px] font-bold text-navy">{t.scheme || "Product"}</p>
        <button type="button" onClick={onRemove} className="btn-ghost text-red-600" aria-label="Remove this product"><Trash2 size={14} /></button>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-3">
        <div className="grid gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-2.5 sm:col-span-3 sm:grid-cols-3">
          <p className="text-[13px] font-bold text-navy sm:col-span-3">Priority fields</p>
        <label className={LABEL}>Product (our loan type)
          <select className={FIELD} value={t.productSlug ?? ""} onChange={(e) => set("productSlug", e.target.value || null)}>
            <option value="">Not one of ours (will be skipped)</option>
            {products.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
          </select>
        </label>
        <label className={LABEL}>Applicant Type<input className={FIELD} placeholder="Salaried, Self-employed" value={t.employmentTypes.join(", ")} onChange={(e) => set("employmentTypes", csv(e.target.value))} /></label>
          <label className={LABEL}>Property Type<input key={(t.propertyTypes ?? []).join()} className={FIELD} placeholder="Residential, Commercial, Industrial" defaultValue={(t.propertyTypes ?? []).join(", ")} onBlur={(e) => set("propertyTypes", csv(e.target.value))} /></label>
        <label className={LABEL}>Loan amount from (₹)<input className={FIELD} type="number" min={0} value={t.minAmount ?? ""} onChange={(e) => set("minAmount", numOrNull(e.target.value))} /></label>
        <label className={LABEL}>Loan amount up to (₹)<input className={FIELD} type="number" min={0} value={t.maxAmount ?? ""} onChange={(e) => set("maxAmount", numOrNull(e.target.value))} /></label>
          <label className={LABEL}>Applicant Age from<input className={FIELD} type="number" min={0} value={t.minAge ?? ""} onChange={(e) => set("minAge", numOrNull(e.target.value))} /></label>
          <label className={LABEL}>Applicant Age up to<input className={FIELD} type="number" min={0} value={t.maxAge ?? ""} onChange={(e) => set("maxAge", numOrNull(e.target.value))} /></label>
          <label className={LABEL}>CIBIL Score<input className={FIELD} type="number" min={0} value={t.minCreditScore ?? ""} onChange={(e) => set("minCreditScore", numOrNull(e.target.value))} /></label>
        <label className={LABEL}>Rate from (% a year)<input className={FIELD} type="number" step="0.01" min={0} max={100} value={t.minRate ?? ""} onChange={(e) => set("minRate", numOrNull(e.target.value))} /></label>
        <label className={LABEL}>Rate up to (% a year)<input className={FIELD} type="number" step="0.01" min={0} max={100} value={t.maxRate ?? ""} onChange={(e) => set("maxRate", numOrNull(e.target.value))} /></label>
          <label className={LABEL}>FOIR (%)<input className={FIELD} type="number" min={0} max={100} value={t.foirPct ?? ""} onChange={(e) => set("foirPct", numOrNull(e.target.value))} /></label>
          <label className={LABEL}>LTV<input className={FIELD} value={t.ltv ?? ""} onChange={(e) => set("ltv", e.target.value || null)} /></label>
          <div className="sm:col-span-3"><ApplicantTermsEditor value={t.applicantTerms ?? []} onChange={(v) => set("applicantTerms", v)} /></div>
          <KeyFieldsEditor className="sm:col-span-3" priority value={t.keyFields ?? {}} onChange={(v) => set("keyFields", v)} />
        </div>
        <p className="text-[13px] font-bold text-navy sm:col-span-3">Other fields</p>
        <ProofList t={t} />
        <label className={LABEL}>Name on the flyer<input className={FIELD} value={t.scheme ?? ""} onChange={(e) => set("scheme", e.target.value || null)} /></label>
        <label className={LABEL}>Product version on the page<input className={FIELD} placeholder="For example HL Prime" maxLength={40} value={t.productLine ?? ""} onChange={(e) => set("productLine", e.target.value || null)} /></label>
        <label className={LABEL}>Rate type
          <select className={FIELD} value={t.rateType ?? ""} onChange={(e) => set("rateType", (e.target.value || null) as Terms["rateType"])}>
            <option value="">Not stated</option><option value="FIXED">Fixed</option><option value="FLOATING">Floating</option>
          </select>
        </label>
        <label className={LABEL}>Processing fee<input className={FIELD} value={t.processingFee ?? ""} onChange={(e) => set("processingFee", e.target.value || null)} /></label>
        <label className={LABEL}>Tenure from (months)<input className={FIELD} type="number" min={1} value={t.minTenureMonths ?? ""} onChange={(e) => set("minTenureMonths", numOrNull(e.target.value))} /></label>
        <label className={LABEL}>Tenure up to (months)<input className={FIELD} type="number" min={1} value={t.maxTenureMonths ?? ""} onChange={(e) => set("maxTenureMonths", numOrNull(e.target.value))} /></label>
        <label className={LABEL}>GST needed
          <select className={FIELD} value={t.gstRequired === null ? "" : String(t.gstRequired)} onChange={(e) => set("gstRequired", e.target.value === "" ? null : e.target.value === "true")}>
            <option value="">Not stated</option><option value="true">Yes</option><option value="false">No</option>
          </select>
        </label>
        <label className={LABEL}>Cities<input className={FIELD} placeholder="Mumbai, Pune" value={t.cities.join(", ")} onChange={(e) => set("cities", csv(e.target.value))} /></label>
        <label className={LABEL}>All India
          <select className={FIELD} value={t.allIndia === null ? "" : String(t.allIndia)} onChange={(e) => set("allIndia", e.target.value === "" ? null : e.target.value === "true")}>
            <option value="">Not stated</option><option value="true">Yes</option><option value="false">No</option>
          </select>
        </label>
        <label className={LABEL}>Login fee<input className={FIELD} value={t.loginFee ?? ""} onChange={(e) => set("loginFee", e.target.value || null)} /></label>
        <label className={LABEL}>Smallest yearly turnover (₹)<input className={FIELD} type="number" min={0} value={t.minTurnover ?? ""} onChange={(e) => set("minTurnover", numOrNull(e.target.value))} /></label>
        <label className={LABEL}>Business vintage (months)<input className={FIELD} type="number" min={0} value={t.minVintageMonths ?? ""} onChange={(e) => set("minVintageMonths", numOrNull(e.target.value))} /></label>
        <label className={clsx(LABEL, "sm:col-span-3")}>Who it is for<input className={FIELD} value={t.who ?? ""} onChange={(e) => set("who", e.target.value || null)} /></label>
        <details className="sm:col-span-3">
          <summary className="cursor-pointer text-[12px] font-semibold text-navy">More policy fields and conditions</summary>
          <KeyFieldsEditor className="mt-2" priority={false} value={t.keyFields ?? {}} onChange={(v) => set("keyFields", v)} />
          <div className="mt-3 grid gap-3 sm:grid-cols-2"><ConditionsEditor value={t.conditions ?? {}} onChange={(v) => set("conditions", v)} /></div>
        </details>
        <label className={LABEL}>Charges<input className={FIELD} value={t.charges ?? ""} onChange={(e) => set("charges", e.target.value || null)} /></label>
        <label className={LABEL}>Turnaround<input className={FIELD} value={t.turnaround ?? ""} onChange={(e) => set("turnaround", e.target.value || null)} /></label>
        {held.length > 0 && (
          <label className={clsx(LABEL, "sm:col-span-3")}>Add to which program
            <select className={FIELD} value={t.mergeInto ?? ""} onChange={(e) => set("mergeInto", e.target.value || null)}>
              <option value="">Match by name (a new one is added only if none matches)</option>
              {held.map((n) => <option key={n} value={n}>Update: {n}</option>)}
            </select>
          </label>
        )}
        {(t.tables?.length ?? 0) > 0 && <div className="sm:col-span-3"><ProgramTables value={t.tables!} onChange={(v) => set("tables", v)} /></div>}
        <label className={clsx(LABEL, "sm:col-span-3")}>Documents asked for<input className={FIELD} placeholder="Separate with commas" value={t.documents.join(", ")} onChange={(e) => set("documents", csv(e.target.value))} /></label>
        <label className={clsx(LABEL, "sm:col-span-3")}>Notes<textarea className={clsx(FIELD, "min-h-[56px] resize-none")} value={t.notes ?? ""} onChange={(e) => set("notes", e.target.value || null)} /></label>
      </div>
    </div>
  );
}

export function ReviewModal({ id, onClose }: { id: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Extraction | null>(null);
  const [lenderId, setLenderId] = useState<string | null>(null); // null = follow the suggested match / new name
  // The comparison is made against whichever lender is chosen.
  const q = useQuery({
    queryKey: ["lender-offer", id, lenderId],
    queryFn: () => api<Detail>(`/lender-offers/${id}${lenderId === null ? "" : `?lenderId=${encodeURIComponent(lenderId || "new")}`}`),
    placeholderData: (previous) => previous,
  });
  const [differentLender, setDifferentLender] = useState(false);
  const [done, setDone] = useState<Applied | null>(null);
  // Held figures the person chose to replace with the flyer's; everything else held stays.
  const [replace, setReplace] = useState<Set<string>>(new Set());

  const { user } = useAuth();
  // After a flyer is added, its policies can be corrected from here.
  const [editing, setEditing] = useState<PolicyRow | null>(null);
  const policies = useQuery({ queryKey: ["lender-policies", "all"], queryFn: () => api<PolicyRow[]>("/lender-policies"), enabled: Boolean(done) || q.data?.status === "APPLIED" });
  const data = q.data;
  // A reading that was added already (by you earlier, or automatically on upload) shows what it changed.
  const result = done ?? (data?.status === "APPLIED" ? data.appliedSummary : null);
  const x = draft ?? data?.extracted;
  const matchId = lenderId ?? data?.lenderMatch?.id ?? "";
  const editable = data?.status === "DRAFT";
  const touch = (patch: Partial<Extraction>) => x && setDraft({ ...x, ...patch });
  const refresh = () => { void queryClient.invalidateQueries({ queryKey: ["lender-offers"] }); void queryClient.invalidateQueries({ queryKey: ["lender-offer", id] }); };

  const save = useMutation({
    mutationFn: () => api<Detail>(`/lender-offers/${id}`, { method: "PATCH", body: JSON.stringify(draft) }),
    onSuccess: () => { setDraft(null); refresh(); },
  });
  const apply = useMutation({
    mutationFn: async () => {
      if (draft) await api(`/lender-offers/${id}`, { method: "PATCH", body: JSON.stringify(draft) });
      return api<Applied>(`/lender-offers/${id}/apply`, { method: "POST", body: JSON.stringify({ ...(matchId ? { lenderId: matchId } : { newLenderName: x?.lenderName ?? "" }), replace: [...replace], ...(differentLender && { confirmNew: true }) }) });
    },
    onSuccess: (r) => { setDone(r); setDraft(null); refresh(); void queryClient.invalidateQueries({ queryKey: ["lender-policies"] }); },
  });
  const discard = useMutation({ mutationFn: () => api(`/lender-offers/${id}/discard`, { method: "POST" }), onSuccess: () => { refresh(); onClose(); } });
  // the original flyer sits beside the reading so every figure can be checked against it
  const showOriginal = Boolean(data && (data.hasFile || data.rawText));

  const touched = result ? new Set([...result.created, ...result.unchanged, ...result.changes.map((c) => c.product)]) : null;
  const toEdit = touched && (user?.role === "ADMIN" || user?.role === "MANAGER") ? (policies.data ?? []).filter((p) => p.lender.name === result!.lender.name && touched.has(p.loanProduct.name)) : [];
  if (editing) return <PolicyEditor policy={editing} onClose={() => setEditing(null)} />;

  return (
    <Modal title={result ? "What was added" : "Review what was read"} subtitle={result ? "This is what this reading added to the lender. Nothing was copied twice." : "Check every figure against the flyer. This one waits: nothing is added to Lender match until you press the button."} onClose={onClose} maxWidth={showOriginal ? "max-w-7xl" : "max-w-3xl"}>
      {!data || !x ? (
        <div className="py-10 text-center text-muted"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></div>
      ) : (
        <div className={clsx("grid gap-5", showOriginal && "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]")}>
          {showOriginal && (
            <div className="min-w-0 lg:sticky lg:top-0 lg:self-start">
              <p className="mb-1.5 text-[12px] font-bold tracking-wide text-muted uppercase">The original it was read from</p>
              <OfferOriginal id={id} fileName={data.fileName} mimeType={data.mimeType} hasFile={data.hasFile} rawText={data.rawText} />
            </div>
          )}
          <div className="min-w-0">
      {result ? (
        <div className="grid gap-3 text-[13px]">
          <p className="flex items-center gap-2 text-base font-bold text-emerald-700"><Check className="h-5 w-5" /> Added to {result.lender.name}{result.lender.isNew ? " (new lender)" : ""}</p>
          {result.created.length > 0 && <p>New policies: <strong>{result.created.join(", ")}</strong></p>}
          {result.changes.map((c) => (
            <div key={c.product} className="rounded-md bg-bg-light px-3 py-2">
              <p><strong>{c.product}</strong> already existed, so this was added to it:</p>
              <ul className="mt-1 list-disc pl-5 text-muted">{c.items.map((i) => <li key={i}>{i}</li>)}</ul>
            </div>
          ))}
          {(result.kept?.length ?? 0) > 0 && <p className="text-amber-800">Kept as it was, although the flyer differs: {result.kept!.map((k) => `${k.program}, ${k.label}`).join("; ")}.</p>}
          {result.unchanged.length > 0 && <p className="text-muted">Nothing new for <strong>{result.unchanged.join(", ")}</strong>: the lender already had all of this.</p>}
          {(result.contactsAdded > 0 || result.contactsUpdated > 0) && (
            <p>
              {result.contactsAdded > 0 && <>{result.contactsAdded} new contact{result.contactsAdded === 1 ? "" : "s"} added. </>}
              {result.contactsUpdated > 0 && <>{result.contactsUpdated} existing contact{result.contactsUpdated === 1 ? "" : "s"} filled in, not copied.</>}
            </p>
          )}
          {result.lenderFilled.length > 0 && <p>Added to the lender's details: <strong>{result.lenderFilled.join(", ")}</strong>.</p>}
          {(result.sheetFilled?.length ?? 0) > 0 && <p>Policy one-pager: <strong>{result.sheetFilled!.length} detail{result.sheetFilled!.length === 1 ? "" : "s"} filled</strong> ({result.sheetFilled!.slice(0, 8).join(", ")}{result.sheetFilled!.length > 8 ? " and more" : ""}).</p>}
          {(result.sheetDiffers?.length ?? 0) > 0 && <p className="text-amber-800">The flyer says something different for {result.sheetDiffers!.map((d) => `${d.label} (held: ${d.held}, flyer: ${d.flyer})`).join("; ")}. Nothing already held was changed.</p>}
          {(result.created.length > 0 || result.changes.length > 0) && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">These are marked <strong>not yet verified</strong>. Lender match sends them to a person until you check them against the lender and press Verify on the policy.</p>
          )}
          {toEdit.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-navy">Check or change the fields:</span>
              {toEdit.map((p) => <button key={p.id} type="button" className="btn-ghost" onClick={() => setEditing(p)}>Edit {p.loanProduct.name}</button>)}
            </div>
          )}
          <div className="flex justify-end"><button className="btn-primary" onClick={onClose}>Done</button></div>
        </div>
      ) : (
        <div className="grid gap-4 text-[13px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className={clsx("rounded-full px-2.5 py-1 text-[11px] font-bold", KIND_LABEL[x.kind].tone)}>{KIND_LABEL[x.kind].text}</span>
            {editable && (
              <select className={clsx(FIELD, "ml-auto w-auto")} value={x.kind} onChange={(e) => touch({ kind: e.target.value as Kind })} aria-label="What kind of page is this">
                <option value="LENDER_OFFER">Lender offer</option><option value="SERVICE_PROVIDER">Service provider</option><option value="OTHER">Not relevant</option>
              </select>
            )}
          </div>
          <p className="text-muted">{x.summary || "No summary."}</p>
          <ChecksPanel x={x} />
          {x.validTill && (
            <p className={x.validTill < new Date().toISOString().slice(0, 10) ? "font-semibold text-amber-700" : "text-muted"}>
              {x.validTill < new Date().toISOString().slice(0, 10) ? `This offer ended on ${x.validTill}, so it was not added automatically. Check with the lender before using it.` : `Valid till ${x.validTill}.`}
            </p>
          )}

          {x.kind !== "LENDER_OFFER" ? (
            <p className="rounded-md bg-bg-light px-3 py-2.5 text-muted">
              This is not a lender's loan offer, so there is nothing to add to Lender match. {x.contacts.length > 0 ? "The contact details it shows are listed below." : ""} If it really is a lender, change the kind above.
            </p>
          ) : (
            <>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className={LABEL}>Lender in the CRM
                  <select className={FIELD} disabled={!editable} value={matchId} onChange={(e) => setLenderId(e.target.value)}>
                    <option value="">New lender (named below)</option>
                    {data.lenders.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </label>
                <label className={LABEL}>Name on the flyer<input className={FIELD} disabled={!editable} value={x.lenderName ?? ""} placeholder="Lender's name" onChange={(e) => touch({ lenderName: e.target.value || null })} /></label>
              </div>
              {!matchId && <p className="-mt-2 text-[12px] text-muted">A new lender is created for our own use only. It will not appear on the website.</p>}
              {editable && !matchId && (data.similar?.length ?? 0) > 0 && (
                <div className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
                  <p className="font-semibold">This may already be in the CRM:</p>
                  <div className="mt-1 flex flex-wrap gap-2">{data.similar!.map((l) => <button key={l.id} type="button" className="btn-ghost" onClick={() => setLenderId(l.id)}>Add to {l.name}</button>)}</div>
                  <label className="mt-2 flex items-center gap-2"><input type="checkbox" checked={differentLender} onChange={(e) => setDifferentLender(e.target.checked)} /> It is a different lender: create it</label>
                </div>
              )}

              <div className="grid gap-3">
                {x.offers.map((t, i) => (
                  <TermsEditor key={i} t={t} products={data.products} held={(t.productSlug && data.heldPrograms?.[t.productSlug]) || []}
                    onChange={(n) => touch({ offers: x.offers.map((o, j) => (j === i ? n : o)) })}
                    onRemove={() => touch({ offers: x.offers.filter((_, j) => j !== i) })} />
                ))}
                {editable && <button type="button" className="btn-ghost justify-self-start" onClick={() => touch({ offers: [...x.offers, { ...BLANK_TERMS }] })}><Plus size={14} /> Add a product</button>}
              </div>
            </>
          )}

          {x.contacts.length > 0 && (
            <div>
              <p className="mb-1.5 text-[12px] font-bold tracking-wide text-muted uppercase">People to call</p>
              <ul className="divide-y divide-line rounded-md border border-line">
                {x.contacts.map((c, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span><strong className="text-navy">{c.name ?? "Contact"}</strong>{c.designation ? ` · ${c.designation}` : ""}<br /><span className="text-muted">{[c.phone, c.email].filter(Boolean).join(" · ")}</span></span>
                    {editable && <button type="button" className="btn-ghost text-red-600" aria-label="Remove contact" onClick={() => touch({ contacts: x.contacts.filter((_, j) => j !== i) })}><Trash2 size={14} /></button>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {x.kind === "LENDER_OFFER" && data.preview.length > 0 && !draft && (
            <div className="grid gap-2 text-muted">
              <div className="overflow-x-auto rounded-lg border border-line">
                <table className="data-table">
                  <thead>
                    <tr><th>Loan type</th><th>What happens</th><th>What changes</th></tr>
                  </thead>
                  <tbody>
                    {data.preview.map((p) => (
                      <tr key={p.productSlug}>
                        <td className="font-semibold whitespace-nowrap text-navy">{p.productName}</td>
                        <td className="whitespace-nowrap">{p.exists ? "Added to the existing policy" : "A new policy"}{p.schemes > 1 ? ` (${p.schemes} schemes combined)` : ""}</td>
                        <td className="wrap">{p.exists ? (p.changes.length ? p.changes.join("; ") : "Nothing new: the lender already has all of this.") : `The figures from the flyer${(p.programs?.length ?? 0) > 0 ? `, with ${p.programs!.length} programs: ${p.programs!.map((x) => x.name).join(", ")}` : ""}${Object.keys(p.conditions ?? {}).length > 0 ? `, and ${Object.keys(p.conditions ?? {}).length} conditions (rating, DSCR, guarantee and so on)` : ""}`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data.sheetPreview && Object.keys(data.sheetPreview).length > 0 && (
                <details className="rounded-lg border border-line p-3" open>
                  <summary className="cursor-pointer text-[13px] font-semibold text-navy">What this page puts on the lender's one-pager</summary>
                  <div className="mt-3"><PolicyOnePager lenderName={data.extracted.lenderName ?? data.lenderMatch?.name} data={data.sheetPreview} compact /></div>
                </details>
              )}
              {(data.sheetFound?.length ?? 0) > 0 ? <p>Policy one-pager details found: <strong>{data.sheetFound!.length}</strong> ({data.sheetFound!.slice(0, 8).join(", ")}{data.sheetFound!.length > 8 ? " and more" : ""}). They fill the lender's one-pager; anything already there is kept.</p> : null}
              {data.skipped > 0 ? <p>{data.skipped} product{data.skipped === 1 ? "" : "s"} without a loan type will be skipped.</p> : null}
            </div>
          )}
          {editable && !draft && matchId === data.lenderMatch?.id && data.preview.some((p) => p.conflicts?.length) && (
            <div className="rounded-lg border border-amber-300">
              <p className="border-b border-amber-300 bg-amber-50 px-3 py-2 font-bold text-amber-900">The flyer differs from what is held. Tick the ones to replace with the flyer; the rest stay.</p>
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead><tr><th>Use flyer</th><th>Program</th><th>Detail</th><th>Held now</th><th>On this flyer</th></tr></thead>
                  <tbody>
                    {data.preview.flatMap((p) => (p.conflicts ?? []).map((c) => {
                      const key = `${p.productSlug}|${c.key}`;
                      return (
                        <tr key={key}>
                          <td><input type="checkbox" aria-label={`Use the flyer's ${c.label} for ${c.program}`} checked={replace.has(key)} onChange={() => { const next = new Set(replace); if (!next.delete(key)) next.add(key); setReplace(next); }} /></td>
                          <td className="wrap font-semibold text-navy">{c.program}</td>
                          <td>{c.label}</td>
                          <td className="wrap text-muted">{readable(c.field, c.held)}</td>
                          <td className="wrap">{readable(c.field, c.flyer)}</td>
                        </tr>
                      );
                    }))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {(save.isError || apply.isError || discard.isError) && <p className="rounded-md bg-red-50 px-3 py-2 text-red-700">{((save.error ?? apply.error ?? discard.error) as Error).message}</p>}

          {editable ? (
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="btn-ghost text-red-600" disabled={discard.isPending} onClick={async () => (await ask("Throw this reading away?")) && discard.mutate()}>Discard</button>
              {draft && <button type="button" className="btn-ghost" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Save changes</button>}
              {x.kind === "LENDER_OFFER" && (
                <button type="button" className="btn-primary" disabled={apply.isPending || (!matchId && !(x.lenderName ?? "").trim())} onClick={() => apply.mutate()}>
                  {apply.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Add to Lender match
                </button>
              )}
            </div>
          ) : (
            <p className="text-muted">This reading was {data.status === "APPLIED" ? "added to Lender match" : "discarded"}.</p>
          )}
        </div>
      )}
          </div>
        </div>
      )}
    </Modal>
  );
}

type Imported =
  | { mode: "leads"; found: number; people: Person[]; readings?: string[] }
  | { mode: "cards"; found: number; cards: Card[]; lenders: Lender[]; readings?: string[] };

export function LenderOffersPage() {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [text, setText] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const list = useQuery({ queryKey: ["lender-offers"], queryFn: () => api<Row[]>("/lender-offers") });
  const [notice, setNotice] = useState("");
  const [choosing, setChoosing] = useState(false);
  const [cards, setCards] = useState<{ cards: Card[]; lenders: Lender[] } | null>(null);
  const [offerDone, setOfferDone] = useState(false);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [readings, setReadings] = useState<string[]>([]);
  const [upload, setUpload] = useState<Row | null>(null);
  const [original, setOriginal] = useState<Original>({ files: [], text: "" });

  const other = useMutation({
    mutationFn: async (mode: "leads" | "cards") => {
      const body = new FormData();
      files.forEach((f) => body.append("files", f));
      if (text.trim()) body.append("text", text.trim());
      body.append("mode", mode);
      const res = await fetch("/crm/api/lender-offers/import", { method: "POST", headers: { Authorization: `Bearer ${tokenStore.get()}` }, body });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(Array.isArray(json?.message) ? json.message.join(", ") : (json?.message ?? "Could not read that"));
      return json as Imported;
    },
    onError: () => setChoosing(false),
    onSuccess: (r) => {
      setChoosing(false); setFiles([]); setText(""); setNotice(""); setOfferDone(false);
      if (fileInput.current) fileInput.current.value = "";
      setOriginal({ files: files.map((f) => ({ name: f.name, type: f.type, url: URL.createObjectURL(f) })), text: text.trim() });
      setReadings(r.readings ?? []);
      if (r.mode === "leads") setPeople(r.people); else setCards(r);
      void queryClient.invalidateQueries({ queryKey: ["lender-offers"] });
      void queryClient.invalidateQueries({ queryKey: ["leads"] });
      void queryClient.invalidateQueries({ queryKey: ["lenders"] });
    },
  });

  const read = useMutation({
    mutationFn: async () => {
      const body = new FormData();
      files.forEach((f) => body.append("files", f));
      if (text.trim()) body.append("text", text.trim());
      // a plain fetch: api() always sends JSON, and files need the browser's own multipart header
      const res = await fetch("/crm/api/lender-offers", { method: "POST", headers: { Authorization: `Bearer ${tokenStore.get()}` }, body });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(Array.isArray(json?.message) ? json.message.join(", ") : (json?.message ?? "Could not read that"));
      return json as Detail[];
    },
    onError: () => setChoosing(false),
    onSuccess: (made) => {
      setFiles([]); setText("");
      if (fileInput.current) fileInput.current.value = "";
      void queryClient.invalidateQueries({ queryKey: ["lender-offers"] });
      void queryClient.invalidateQueries({ queryKey: ["lender-policies"] });
      const repeats = made.filter((m) => m.duplicate);
      setChoosing(false); setOfferDone(true);
      setNotice(repeats.length ? `${repeats.length === 1 ? "That was" : `${repeats.length} of those were`} already read before, so nothing was added twice.` : "");
      if (made.length === 1) setOpen(made[0]!.id);
    },
  });

  return (
    <>
      <PageHeader title="OCR" subtitle="Drop in a picture, file or message, then say whether it is a lender offer, leads or a visiting card. For a lender offer: It is read for you and added to the lender: a lender already in the CRM is updated straight away, a new one waits for you to check it. The same thing put in twice is never added twice." />
      <div className="grid gap-4 px-4 py-4 lg:px-6">
        <section className="card p-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <p className="text-sm font-bold text-navy">Pictures, PDF, Word or Excel files</p>
              <input ref={fileInput} type="file" multiple className="hidden" accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,image/jpeg,image/png,image/webp" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
              <button type="button" onClick={() => fileInput.current?.click()} onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); setFiles([...e.dataTransfer.files]); }}
                className="mt-2 grid w-full place-items-center rounded-lg border-2 border-dashed border-line px-4 py-8 text-center text-[13px] text-muted transition hover:border-navy/40">
                <Upload className="mb-1.5 h-5 w-5 text-navy" />
                {files.length ? <span className="font-semibold text-navy">{files.map((f) => f.name).join(", ")}</span> : <span>Click to choose, or drop files here.<br />PDF, Word (.docx), Excel (.xlsx), JPG, PNG or WebP. Up to 20 files.</span>}
              </button>
            </div>
            <label className="grid text-sm font-bold text-navy">Or paste the message
              <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={20000} placeholder="Paste a message here: a lender offer, or people wanting a loan" className="field mt-2 min-h-[8.5rem] resize-none font-normal" />
            </label>
          </div>
          {other.isError && <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(other.error as Error).message}</p>}
          {offerDone && !read.isPending && (
            <p className="mt-3 rounded-md bg-emerald-50 px-3 py-2 text-[13px] text-emerald-900">
              Offer read. <Link to="/lender-policies" className="font-bold underline">Open Smart lender match</Link> to see which lenders suit a case.
            </p>
          )}
          {read.isError && <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(read.error as Error).message}</p>}
          {notice && !read.isPending && <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-[13px] text-amber-900">{notice}</p>}
          <div className="mt-4 flex items-center justify-end gap-3">
            {read.isPending && <span className="text-[12px] text-muted">Reading. This takes about 10 seconds for each file.</span>}
            <button type="button" className="btn-primary" disabled={read.isPending || other.isPending || (!files.length && !text.trim())} onClick={() => setChoosing(true)}>
              {read.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanText className="h-4 w-4" />} Read it
            </button>
          </div>
        </section>

        <section className="card overflow-hidden">
          <div className="border-b border-line px-5 py-3 text-sm font-bold text-navy">Recent readings</div>
          {!list.data?.length ? (
            <p className="px-5 py-8 text-center text-[13px] text-muted">Nothing read yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table clickable">
                <thead>
                  <tr><th>From / file</th><th>What it says</th><th>Products</th><th>Kind</th><th>Status</th><th>Read</th><th>By</th></tr>
                </thead>
                <tbody>
                  {list.data.map((r) => (
                    <tr key={r.id} tabIndex={0} onClick={() => (OTHER_UPLOAD[r.kind] ? setUpload(r) : setOpen(r.id))} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), OTHER_UPLOAD[r.kind] ? setUpload(r) : setOpen(r.id))}>
                      <td className="min-w-48">
                        <span className="flex items-center gap-2">{(() => { const Icon = OTHER_UPLOAD[r.kind]?.icon ?? FileText; return <Icon className="h-4 w-4 shrink-0 text-muted" />; })()}<span className="font-semibold text-navy">{OTHER_UPLOAD[r.kind]?.text ?? r.lenderName ?? "Lender not named"}</span></span>
                        <span className="block max-w-64 truncate pl-6 text-[11px] text-muted" title={r.fileName ?? undefined}>{r.fileName ?? "Pasted message"}</span>
                      </td>
                      <td className="wrap max-w-md text-muted"><span className="line-clamp-2">{r.summary ?? "—"}</span></td>
                      <td className="num whitespace-nowrap">{r.offerCount || "—"}</td>
                      <td className="whitespace-nowrap"><span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-bold", (OTHER_UPLOAD[r.kind] ?? KIND_LABEL[r.kind as Kind]).tone)}>{(OTHER_UPLOAD[r.kind] ?? KIND_LABEL[r.kind as Kind]).text}</span></td>
                      <td className="whitespace-nowrap"><span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-bold", r.status === "APPLIED" ? "bg-navy/10 text-navy" : "bg-gold-pale text-gold-dark")}>{r.status === "APPLIED" ? "Added" : r.status === "READ" ? "Read" : "To review"}</span></td>
                      <td className="whitespace-nowrap text-muted">{formatDateTime(r.createdAt)}</td>
                      <td className="whitespace-nowrap text-muted">{r.createdByName ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
      {choosing && (
        <Modal title="What is this?" subtitle="Tell the reader what you are sending so it goes to the right place." onClose={() => !other.isPending && !read.isPending && setChoosing(false)}>
          <div className="grid gap-2">
            {[
              { icon: Building2, label: "Lender offer", hint: "A flyer or policy. Read into the lender's terms, then check it in Smart lender match.", run: () => read.mutate() },
              { icon: Users, label: "Leads", hint: "People wanting a loan. You see who was found, tick who to add or merge, then they go to Leads.", run: () => other.mutate("leads") },
              { icon: ContactRound, label: "Visiting card", hint: "A card from a lender's person. Saved as a relationship manager under that lender.", run: () => other.mutate("cards") },
            ].map((o) => (
              <button key={o.label} type="button" disabled={read.isPending || other.isPending} onClick={o.run} className="flex items-start gap-3 rounded-lg border border-line p-3 text-left transition hover:border-navy/40 disabled:opacity-60">
                <o.icon className="mt-0.5 h-5 w-5 shrink-0 text-navy" />
                <span><span className="block text-sm font-bold text-navy">{o.label}</span><span className="text-[12px] text-muted">{o.hint}</span></span>
              </button>
            ))}
          </div>
          {(read.isPending || other.isPending) && <p className="mt-3 flex items-center gap-2 text-[12px] text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Reading. This takes about 10 seconds for each file.</p>}
          <p className="mt-3 text-[11px] text-muted">Leads and cards are read by the AI reader, so the names and numbers on them are sent to it. PAN, Aadhaar and account numbers are not copied into leads or contacts; the upload itself is kept so you can open it again.</p>
        </Modal>
      )}
      {people && <OcrPeople readings={readings} people={people} original={original} onClose={() => { original.files.forEach((f) => URL.revokeObjectURL(f.url)); setPeople(null); }} />}
      {cards && <OcrCards readings={readings} cards={cards.cards} lenders={cards.lenders} original={original} onClose={() => { original.files.forEach((f) => URL.revokeObjectURL(f.url)); setCards(null); }} />}
      {open && <ReviewModal id={open} onClose={() => setOpen(null)} />}
      {upload && <UploadModal row={upload} onClose={() => setUpload(null)} />}
    </>
  );
}

/** The picture, file or message a lead list or visiting card was read from. */
function UploadModal({ row, onClose }: { row: Row; onClose: () => void }) {
  const original = useQuery({ queryKey: ["lender-offer-original", row.id], queryFn: () => api<{ fileName: string | null; mimeType: string | null; hasFile: boolean; rawText: string | null; text: string | null; images: string[] }>(`/lender-offers/${row.id}/original`) });
  return (
    <Modal title={OTHER_UPLOAD[row.kind]?.text ?? "Upload"} subtitle={row.summary ?? undefined} onClose={onClose}>
      {original.data ? <OfferOriginal id={row.id} {...original.data} /> : <p className="text-[13px] text-muted">{original.isError ? "The original could not be opened." : "Opening…"}</p>}
    </Modal>
  );
}
