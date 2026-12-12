import { SelectWithOther } from "../components/select-with-other";
import { withNote } from "../lib/other-label";
import { useState } from "react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, FileText, Loader2, Mail, MessageCircle, MoreHorizontal, Pencil, Phone, Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { SmartMatchPanel } from "../components/smart-match-panel";
import { formatAmount, formatCompact, formatDate, formatDateTime, humanize, initials } from "../lib/format";
import {
  DOCUMENTS_STATUS_LABEL,
  EMPLOYMENT_TYPE_LABEL,
  LEAD_SEGMENTS,
  LEAD_SEGMENT_HINT,
  LEAD_SEGMENT_LABEL,
  LEAD_STATUSES,
  LEAD_STATUS_LABEL,
  LOST_REASONS,
  type DocumentsStatus,
  type EmploymentType,
  type LeadDetail,
    type LeadStatus,
} from "../lib/types";

import { PageHeader } from "../components/app-shell";
import { LeadStatusBadge, SegmentBadge } from "../components/status-badge";
import { NewApplicationWizard } from "../components/new-application-wizard";
import { ChannelInput, useChannels } from "../components/channel-field";
import { Modal } from "../components/modal";
import { LeadDeleteDialog } from "../components/lead-delete";
import { LeadQuestionnaire, useOtherAnswers } from "../components/lead-questionnaire";
import { LeadDocuments } from "../components/lead-documents";
import { LeadCamCard } from "../components/lead-cam-card";
import clsx from "clsx";
import { formatTimeIST, istFields, todayIST } from "../lib/date";
import { ChatInsightCard } from "../components/chat-insight-card";
import { noteIsStale } from "../lib/whatsapp";
import { formLink } from "../lib/customer-form";
import { DatePicker } from "../components/date-picker";
import { LeadRequirements } from "../components/lead-requirements";
import { ArchiveButton, ArchivedBadge } from "../components/archive-button";

type AssignablePartner = { id: string; name: string; firm: string | null; commissionRate: string };
type AssignableUser = { id: string; name: string; role: string };

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-bold tracking-wide text-muted uppercase">{label}</p>
      <p className="mt-0.5 text-[13px] break-words text-ink">{value ?? "—"}</p>
    </div>
  );
}

/** A titled group of facts inside the Enquiry card; renders nothing when none of its facts are known. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-2.5 text-[12px] font-bold text-navy">{title}</h3>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">{children}</div>
    </div>
  );
}

type ProductOption = { id: string; name: string };

const BLOCK = "grid content-start gap-1 text-[12px] font-semibold text-navy";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="sm:col-span-6">
      <p className="mb-2 border-t border-line pt-3 text-[11px] font-bold tracking-wide text-muted uppercase">{title}</p>
      <div className="grid gap-3 sm:grid-cols-6">{children}</div>
    </section>
  );
}

const EXPERIENCE_STEPS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, ...Array.from({ length: 35 }, (_, i) => i + 6)];
const experienceLabel = (v: number) => (v === 0.5 ? "Less than 1 year" : v === 1 ? "1 year" : `${v} years`);
const DESIGNATIONS = ["Manager", "Senior Manager", "Assistant Manager", "Executive", "Senior Executive", "Officer", "Clerk", "Accountant", "Engineer", "Software Engineer", "Teacher", "Doctor", "Sales Executive", "Director", "Partner", "Proprietor", "Owner", "Consultant", "Government Employee"];
const CITIES = ["Mumbai", "Thane", "Navi Mumbai", "Pune", "Kalyan", "Vasai-Virar", "Panvel", "Nashik", "Nagpur", "Delhi", "Bengaluru", "Hyderabad", "Chennai", "Kolkata", "Ahmedabad"];

/** Years of experience as a pick-list for quick entry. A value already held that is not on the list is kept as an option. */
function ExperienceSelect({ name, value }: { name: string; value: string | null | undefined }) {
  const held = value ? Number(value) : null;
  const steps = held !== null && !EXPERIENCE_STEPS.includes(held) ? [...EXPERIENCE_STEPS, held].sort((a, b) => a - b) : EXPERIENCE_STEPS;
  return (
    <select name={name} defaultValue={held === null ? "" : String(held)} className="field font-normal">
      <option value="">Not known</option>
      {steps.map((v) => <option key={v} value={v}>{experienceLabel(v)}</option>)}
    </select>
  );
}

/** Everything a lender asks before a meeting: the loan, the person, their work and where they live. */
function DetailsModal({ lead, told, onClose, onSaved }: { lead: LeadDetail; told: { key?: string; label: string; value: string }[]; onClose: () => void; onSaved: () => void }) {
  const channels = useChannels().data ?? [];
  const queryClient = useQueryClient();
  const products = useQuery({ queryKey: ["loan-products"], queryFn: () => api<ProductOption[]>("/loan-products") });
  const [amount, setAmount] = useState(lead.amount ? String(Number(lead.amount)) : "");
  const save = useMutation({
    mutationFn: async ({ body, changed }: { body: Record<string, unknown>; changed: { key: string; value: string }[] }) => {
      await api(`/leads/${lead.id}`, { method: "PATCH", body: JSON.stringify(body) });
      for (const c of changed) await api(`/leads/${lead.id}/told`, { method: "PATCH", body: JSON.stringify(c) });
    },
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["lead-questionnaire", lead.id] }); onSaved(); },
  });
  return (
    <Modal title="Lead details" subtitle="The more that is filled in, the higher this lead ranks" onClose={onClose} maxWidth="max-w-3xl">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const text = (k: string) => ((f.get(k) as string) ?? "").trim();
          const num = (k: string) => (text(k) ? Number(text(k)) : null);
          // An emptied box goes as null, which clears what was there.
          const changed = told.flatMap((a) => (a.key && text(`told:${a.key}`) !== a.value ? [{ key: a.key, value: text(`told:${a.key}`) }] : []));
          save.mutate({ changed, body: {
            channel: text("channel") || null,
            meetingMode: text("meetingMode"),
            meetingPlace: text("meetingPlace"),
            name: text("name"),
            phone: text("phone"),
            email: text("email"),
            secondaryPhone: text("secondaryPhone") || null,
            loanProductId: text("loanProductId") || undefined,
            amount: num("amount"),
            dateOfBirth: text("dateOfBirth") || null,
            pan: text("pan") || null,
            employmentType: text("employmentType") || null,
            employmentOther: text("employmentOther"),
            employerName: text("employerName") || null,
            designation: text("designation") || null,
            currentExperienceYears: num("currentExperienceYears"),
            experienceYears: num("experienceYears"),
            monthlyIncome: num("monthlyIncome"),
            workLocation: text("workLocation") || null,
            officialEmail: text("officialEmail") || null,
            address: text("address") || null,
            city: text("city"),
            pincode: text("pincode") || null,
            notes: text("notes"),
          } });
        }}
        className="grid gap-3 sm:grid-cols-6"
      >
        {save.isError && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700 sm:col-span-6">{(save.error as Error).message}</p>
        )}

        <Section title="Loan requirement">
          <label className={`${BLOCK} sm:col-span-3`}>
            Loan type
            <select name="loanProductId" defaultValue={lead.loanProduct?.id ?? ""} className="field font-normal">
              <option value="">-- Select loan type --</option>
              {products.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className={`${BLOCK} sm:col-span-3`}>
            Loan amount (₹)
            <input name="amount" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Enter loan amount" className="field font-normal" />
            {amount && Number(amount) > 0 && <span className="text-[11px] font-normal text-muted">{formatCompact(amount)}</span>}
          </label>
        </Section>

        <Section title="Contact details">
          <label className={`${BLOCK} sm:col-span-3`}>
            <span>
              Contact person name <span className="text-red-600">*</span>
            </span>
            <input name="name" required minLength={2} maxLength={120} defaultValue={lead.name} className="field font-normal" />
          </label>
          <label className={`${BLOCK} sm:col-span-3`}>
            Email
            <input name="email" type="email" defaultValue={lead.email ?? ""} placeholder="Enter email address" className="field font-normal" />
          </label>
          <label className={`${BLOCK} sm:col-span-3`}>
            <span>
              Phone <span className="text-red-600">*</span>
            </span>
            <input name="phone" required inputMode="numeric" pattern="[6-9][0-9]{9}" title="10-digit mobile number" defaultValue={lead.phone} className="field font-normal" />
          </label>
          <label className={`${BLOCK} sm:col-span-3`}>
            Secondary phone
            <input name="secondaryPhone" inputMode="numeric" pattern="[6-9][0-9]{9}" title="10-digit mobile number" defaultValue={lead.secondaryPhone ?? ""} placeholder="Optional" className="field font-normal" />
          </label>
        </Section>

        <Section title="Applicant details">
          <label className={`${BLOCK} sm:col-span-3`}>
            Date of birth
            <DatePicker name="dateOfBirth" defaultValue={lead.dateOfBirth?.slice(0, 10)} max={todayIST()} minYear={1930} maxYear={Number(todayIST().slice(0, 4))} placeholder="Pick a date" />
          </label>
          <label className={`${BLOCK} sm:col-span-3`}>
            PAN number
            <input name="pan" maxLength={10} pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]" title="Like ABCDE1234F" defaultValue={lead.pan ?? ""} placeholder="ABCDE1234F" className="field font-mono font-normal uppercase" />
          </label>
        </Section>

        <Section title="Employment details">
          <label className={`${BLOCK} sm:col-span-2`}>
            Employment type
            <SelectWithOther otherName="employmentOther" otherDefault={lead.employmentOther} name="employmentType" defaultValue={lead.employmentType ?? ""} className="field font-normal">
              <option value="">Not known</option>
              {(Object.keys(EMPLOYMENT_TYPE_LABEL) as EmploymentType[]).map((k) => (
                <option key={k} value={k}>
                  {EMPLOYMENT_TYPE_LABEL[k]}
                </option>
              ))}
            </SelectWithOther>
          </label>
          <label className={`${BLOCK} sm:col-span-2`}>
            Company / business name
            <input name="employerName" maxLength={160} defaultValue={lead.employerName ?? ""} placeholder="Current employer name" className="field font-normal" />
          </label>
          <label className={`${BLOCK} sm:col-span-2`}>
            Designation
            <input name="designation" list="designation-options" maxLength={120} defaultValue={lead.designation ?? ""} placeholder="Pick or type a job title" className="field font-normal" />
            <datalist id="designation-options">{DESIGNATIONS.map((d) => <option key={d} value={d} />)}</datalist>
          </label>
          <label className={`${BLOCK} sm:col-span-2`}>
            Experience in current job / business
            <ExperienceSelect name="currentExperienceYears" value={lead.currentExperienceYears} />
          </label>
          <label className={`${BLOCK} sm:col-span-2`}>
            Total work experience
            <ExperienceSelect name="experienceYears" value={lead.experienceYears} />
          </label>
          <label className={`${BLOCK} sm:col-span-2`}>
            Monthly income (₹)
            <input name="monthlyIncome" type="number" min={0} defaultValue={lead.monthlyIncome ? Number(lead.monthlyIncome) : ""} placeholder="Net monthly income" className="field font-normal" />
          </label>
          <label className={`${BLOCK} sm:col-span-2`}>
            Work location
            <input name="workLocation" list="city-options" maxLength={120} defaultValue={lead.workLocation ?? ""} placeholder="Pick or type the office city" className="field font-normal" />
          </label>
          <label className={`${BLOCK} sm:col-span-6`}>
            Official email
            <input name="officialEmail" type="email" defaultValue={lead.officialEmail ?? ""} placeholder="work@company.com" className="field font-normal" />
          </label>
        </Section>

        <Section title="Address">
          <label className={`${BLOCK} sm:col-span-6`}>
            Area / full address
            <input name="address" maxLength={300} defaultValue={lead.address ?? ""} placeholder="House / building, street, area" className="field font-normal" />
          </label>
          <label className={`${BLOCK} sm:col-span-3`}>
            City
            <input name="city" list="city-options" maxLength={80} defaultValue={lead.city ?? ""} placeholder="Pick or type a city" className="field font-normal" />
            <datalist id="city-options">{CITIES.map((c) => <option key={c} value={c} />)}</datalist>
          </label>
          <label className={`${BLOCK} sm:col-span-3`}>
            Pincode
            <input name="pincode" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} title="6 digits" defaultValue={lead.pincode ?? ""} className="field font-normal" />
          </label>
        </Section>

        <Section title="Source and meeting">
          <label className={`${BLOCK} sm:col-span-6`}>
            Lead source
            <input name="channel" list="edit-lead-sources" maxLength={60} autoComplete="off" defaultValue={lead.channel ?? ""} placeholder="Where did this lead come from?" className="field font-normal" />
            <datalist id="edit-lead-sources">{channels.map((c) => <option key={c} value={c} />)}</datalist>
          </label>
          <label className={`${BLOCK} sm:col-span-3`}>
            Meeting
            <select name="meetingMode" defaultValue={lead.meetingMode ?? ""} className="field font-normal">{[...new Set(["", "In-person", "Phone", "Video", lead.meetingMode ?? ""])].map((m) => <option key={m} value={m}>{m || "Not set"}</option>)}</select>
          </label>
          <label className={`${BLOCK} sm:col-span-3`}>
            Meeting place
            <input name="meetingPlace" maxLength={200} defaultValue={lead.meetingPlace ?? ""} className="field font-normal" />
          </label>
        </Section>

        {told.some((a) => a.key) && (
          <Section title="More the customer told us">
            {told.filter((a) => a.key).map((a) => (
              <label key={a.key} className={`${BLOCK} sm:col-span-3`}>
                {a.label}
                <input name={`told:${a.key}`} maxLength={500} defaultValue={a.value} className="field font-normal" />
              </label>
            ))}
          </Section>
        )}

        <Section title="Notes">
          <label className={`${BLOCK} sm:col-span-6`}>
            Notes
            <textarea name="notes" rows={3} maxLength={12000} defaultValue={lead.notes ?? ""} placeholder="Add any additional notes…" className="field font-normal" />
          </label>
        </Section>

        <div className="flex justify-end gap-2 sm:col-span-6">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" disabled={save.isPending} className="btn-primary">
            {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Update lead
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** True when a follow-up was given a time of day (India time); midnight means it is just a day. */
function hasTime(iso: string) {
  const f = istFields(new Date(iso));
  return f.hour !== 0 || f.minute !== 0;
}

export function LeadDetailPage() {
  // Non-strict: the route sits under an id-based layout route, so its full id isn't "/leads/$leadId".
  const { leadId } = useParams({ strict: false }) as { leadId: string };
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [note, setNote] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [showWizard, setShowWizard] = useState(false);
  const [editing, setEditing] = useState(false);

  const query = useQuery({
    queryKey: ["lead", leadId],
    queryFn: () => api<LeadDetail>(`/leads/${leadId}`),
  });

  const partners = useQuery({
    queryKey: ["partners-assignable"],
    queryFn: () => api<AssignablePartner[]>("/partners/assignable"),
  });

  const staff = useQuery({
    queryKey: ["team-assignable"],
    queryFn: () => api<AssignableUser[]>("/team/assignable"),
  });

  const otherAnswers = useOtherAnswers(leadId);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["lead", leadId] });
    void queryClient.invalidateQueries({ queryKey: ["leads"] });
  };

  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const [askingReason, setAskingReason] = useState(false);
  // One click: start the application from what the lead already holds, make the customer's form link, and email it to them.
  const raise = useMutation({
    mutationFn: async () => {
      const lead = query.data;
      if (!lead) throw new Error("The lead has not loaded yet");
      const phone = (lead.phone ?? "").replace(/\D/g, "").slice(-10);
      const app = await api<{ id: string }>("/applications", {
        method: "POST",
        body: JSON.stringify({
          leadId,
          loanProductId: lead.loanProduct?.id,
          requestedAmount: Number(lead.amount),
          applicants: [{ isPrimary: true, name: lead.name, phone, email: lead.email ?? undefined, city: lead.city ?? undefined }],
        }),
      });
      try {
        const link = await api<{ token?: string | null }>(`/applications/${app.id}/customer-form`, { method: "POST" });
        if (!link.token) throw new Error("The link could not be made");
        await api(`/applications/${app.id}/customer-form/email`, { method: "POST", body: JSON.stringify({ url: formLink(window.location.origin, link.token) }) });
      } catch (err) {
        // The application exists; open it so the link can be sent again from there.
        invalidate();
        void navigate({ to: "/applications/$applicationId", params: { applicationId: app.id } });
        throw new Error(`The application was raised, but the email did not go: ${(err as Error).message} Send it again from the application.`);
      }
      return app;
    },
    onSuccess: (app) => {
      invalidate();
      void navigate({ to: "/applications/$applicationId", params: { applicationId: app.id } });
    },
  });
  const setStatus = useMutation({
    mutationFn: (body: { status: LeadStatus; lostReason?: string }) =>
      api(`/leads/${leadId}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: () => {
      setAskingReason(false);
      invalidate();
    },
  });

  const assign = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api(`/leads/${leadId}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: invalidate,
  });

  const addFollowUp = useMutation({
    mutationFn: () =>
      api(`/leads/${leadId}/follow-ups`, {
        method: "POST",
        body: JSON.stringify({
          note,
          // a day, and the time of day if one was chosen (India time); without a time it is the whole day
          ...(dueAt && { dueAt: new Date(`${dueAt}T${dueTime || "00:00"}:00+05:30`).toISOString() }),
        }),
      }),
    onSuccess: () => {
      setNote("");
      setDueAt("");
      setDueTime("");
      invalidate();
    },
  });

  if (query.isPending) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    );
  }

  if (query.isError) {
    return <p className="py-24 text-center text-sm text-red-600">{(query.error as Error).message}</p>;
  }

  const lead = query.data;
  const raiseMissing = lead ? [!lead.loanProduct?.id && "the loan type", !lead.amount && "the loan amount", !lead.email && "an email address", !/[6-9]\d{9}$/.test((lead.phone ?? "").replace(/\D/g, "")) && "a valid mobile number"].filter(Boolean) as string[] : [];

  return (
    <>
      <PageHeader
        title={lead.name}
        subtitle={`Lead #${lead.leadNo} · added ${formatDate(lead.createdAt)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/leads" className="btn-ghost">
              <ArrowLeft className="h-4 w-4" /> All leads
            </Link>
            {lead.phone && (
              <a className="btn-ghost" href={`/crm/whatsapp?search=${encodeURIComponent(lead.phone)}`} title="Open this customer's WhatsApp chat">
                <MessageCircle className="h-4 w-4" /> WhatsApp chat
              </a>
            )}
            <select
              value={lead.status}
              disabled={setStatus.isPending}
              onChange={(e) => {
                const next = e.target.value as LeadStatus;
                // Closing a lead out needs a reason, so ask before sending anything.
                if (next === "LOST") setAskingReason(true);
                else setStatus.mutate({ status: next });
              }}
              className="field w-44 font-semibold"
              aria-label="Lead status"
            >
              {LEAD_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {LEAD_STATUS_LABEL[st]}
                </option>
              ))}
            </select>
            <details className="relative">
              <summary className="btn-ghost cursor-pointer list-none" aria-label="More actions" title="More actions">
                <MoreHorizontal className="h-4 w-4" />
              </summary>
              <div className="absolute right-0 z-30 mt-2 w-56 space-y-1 rounded-xl border border-line bg-white p-2 shadow-lg">
                <ArchiveButton
                  kind="leads"
                  id={lead.id}
                  archived={lead.archivedAt !== null}
                  closed={lead.status === "CONVERTED" || lead.status === "LOST"}
                  refresh={[["lead", leadId], ["leads"]]}
                />
                {user?.role === "ADMIN" && (
                  <button className="btn-ghost w-full justify-start text-red-700" title="Delete this lead for good" onClick={() => setConfirmingDelete(true)}>
                    <Trash2 className="h-4 w-4" /> Delete lead
                  </button>
                )}
              </div>
            </details>
          </div>
        }
      />

      {editing && (
        <DetailsModal told={otherAnswers.data ?? []}
          lead={lead}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            invalidate();
          }}
        />
      )}

      {askingReason && (
        <Modal title="Why was this lead lost?" subtitle="This is kept on the lead and shows in reports" onClose={() => setAskingReason(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const other = (f.get("other") as string).trim();
              const choice = f.get("reason") as string;
              if (choice === "Other" && !other) {
                const box = e.currentTarget.elements.namedItem("other") as HTMLInputElement;
                box.setCustomValidity("Please say why the lead was lost");
                box.reportValidity();
                return;
              }
              setStatus.mutate({ status: "LOST", lostReason: choice === "Other" && other ? other : choice });
            }}
            className="space-y-3"
          >
            <select name="reason" required defaultValue="" className="field w-full">
              <option value="" disabled>
                Select a reason
              </option>
              {LOST_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <input name="other" placeholder="Details (required when reason is Other)" className="field w-full" onInput={(e) => e.currentTarget.setCustomValidity("")} />
            {setStatus.isError && <p className="text-[13px] text-red-600">{(setStatus.error as Error).message}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={setStatus.isPending} className="btn-primary">
                {setStatus.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Mark as lost
              </button>
              <button type="button" onClick={() => setAskingReason(false)} className="btn-ghost">
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}

      <div className="mx-6 mt-5 card flex flex-wrap items-center gap-x-8 gap-y-4 p-5">
        <div className="flex items-center gap-3">
          <span aria-hidden className="grid h-12 w-12 place-items-center rounded-full bg-navy text-[15px] font-bold text-white">
            {initials(lead.name)}
          </span>
          <div>
            <p className="text-[11px] font-semibold text-muted">Loan wanted</p>
            <p className="text-xl leading-tight font-bold text-navy">{lead.amount ? formatAmount(lead.amount) : "Amount not given"}</p>
            {(lead.requirements?.length ?? 0) > 1 ? (
              <ul className="mt-0.5">
                {lead.requirements!.map((r) => (
                  <li key={r.id} className="text-[12px] text-muted">
                    {r.productName} · <span className="font-semibold text-navy">{r.amount ? formatAmount(r.amount) : "amount not given"}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[12px] text-muted">{lead.loanProduct?.name ?? "Loan type not chosen"}</p>
            )}
          </div>
        </div>
        <div>
          <p className="text-[11px] font-semibold text-muted">Contact</p>
          <p className="text-[13px] font-semibold text-navy">{lead.phone}</p>
          <p className="text-[12px] text-muted">{[lead.city, lead.email].filter(Boolean).join(" · ") || "No city or email yet"}</p>
        </div>
        <div>
          <p className="text-[11px] font-semibold text-muted">Owner</p>
          <p className="text-[13px] font-semibold text-navy">{lead.assignedOfficer?.name ?? <span className="text-amber-600">Unassigned</span>}</p>
          <p className="text-[12px] text-muted">{lead.sourcingPartner ? `via ${lead.sourcingPartner.name}` : "Direct"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {lead.segment !== null && <SegmentBadge segment={lead.segment} note={lead.segmentNote} />}
          <LeadStatusBadge status={lead.status} />
          {lead.archivedAt && <ArchivedBadge />}
          {lead.phone && (
            <a href={`tel:${lead.phone}`} className="btn-primary" title="Call this customer">
              <Phone className="h-4 w-4" /> Call
            </a>
          )}
        </div>
      </div>

      <div className="grid gap-5 px-6 py-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="space-y-5">
          {lead.segment !== null && (
            <section className="card p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <h2 className="text-sm font-bold text-navy">Priority</h2>
                  <SegmentBadge segment={lead.segment} note={lead.segmentNote} />
                  {lead.segmentLocked && <span className="text-[11px] font-semibold text-muted">Set by hand</span>}
                </div>
                <label className="flex items-center gap-2 text-[11px] font-bold tracking-wide text-muted uppercase">
                  Move to
                  <select
                    value={lead.segmentLocked ? lead.segment : "AUTO"}
                    onChange={(e) => assign.mutate({ segment: e.target.value })}
                    className="field w-36 font-normal tracking-normal normal-case"
                  >
                    <option value="AUTO">Automatic</option>
                    {LEAD_SEGMENTS.map((k) => (
                      <option key={k} value={k}>
                        {LEAD_SEGMENT_LABEL[k]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="mt-2 text-[13px] text-muted">{lead.segmentNote ?? LEAD_SEGMENT_HINT[lead.segment]}</p>
              {lead.segment !== "HOT" && lead.missingForMeeting.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold tracking-wide text-muted uppercase">To be meeting-ready</span>
                  {lead.missingForMeeting.map((m) => (
                    <span key={m} className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                      {m}
                    </span>
                  ))}
                  <button onClick={() => setEditing(true)} className="text-[12px] font-semibold text-navy underline hover:text-gold-dark">
                    Fill in
                  </button>
                </div>
              )}
              <label className="mt-4 block text-[11px] font-bold tracking-wide text-muted uppercase sm:w-64">
                Documents from the customer
                <select
                  value={lead.documentsStatus}
                  onChange={(e) => assign.mutate({ documentsStatus: e.target.value as DocumentsStatus })}
                  className="field mt-1.5 font-normal tracking-normal normal-case"
                >
                  {(Object.keys(DOCUMENTS_STATUS_LABEL) as DocumentsStatus[]).map((k) => (
                    <option key={k} value={k}>
                      {DOCUMENTS_STATUS_LABEL[k]}
                    </option>
                  ))}
                </select>
              </label>
            </section>
          )}

          <section className="card p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-bold text-navy">Enquiry</h2>
              <span className="flex items-center gap-2">
                <button onClick={() => setEditing(true)} className="btn-ghost !px-2 !py-1 text-[12px]">
                  <Pencil className="h-3.5 w-3.5" /> Edit details
                </button>
                <LeadStatusBadge status={lead.status} />
                {lead.archivedAt && <ArchivedBadge />}
              </span>
            </div>
            <div className="space-y-5">
              <Group title="Contact">
                <Field label="Phone" value={lead.phone} />
                <Field label="Email" value={lead.email} />
                <Field label="City" value={lead.city} />
                {lead.secondaryPhone && <Field label="Secondary phone" value={lead.secondaryPhone} />}
                {(lead.address || lead.pincode) && <Field label="Area / full address" value={[lead.address, lead.pincode].filter(Boolean).join(" · ")} />}
              </Group>
              <Group title="The loan">
                <Field label="Product" value={lead.loanProduct?.name} />
                <Field label="Amount" value={formatAmount(lead.amount)} />
                <div className="sm:col-span-2">
                  <LeadRequirements leadId={leadId} requirements={lead.requirements ?? []} onChanged={invalidate} />
                </div>
                <Field label="Lead source" value={lead.channel} />
                <Field label="Came in by" value={humanize(lead.source)} />
                <Field label="Meeting" value={[lead.meetingMode, lead.meetingPlace].filter(Boolean).join(" · ") || null} />
                {lead.status === "LOST" && <Field label="Lost because" value={lead.lostReason} />}
              </Group>
              <Group title="Consent">
                <div className="sm:col-span-2">
                  <Field
                    label="To share details and check the credit report"
                    value={lead.consent ? [lead.consent.given === "Yes" ? "Given" : "Not given", lead.consent.date && formatDate(lead.consent.date), lead.consent.how].filter(Boolean).join(" · ") : "Not recorded yet"}
                  />
                </div>
              </Group>
              <Group title="Work and income">
                <Field label="Employment" value={lead.employmentType ? withNote(EMPLOYMENT_TYPE_LABEL[lead.employmentType], lead.employmentOther) : null} />
                <Field label="Monthly income" value={lead.monthlyIncome ? formatAmount(lead.monthlyIncome) : null} />
                {/* The details a lender asks for show once they are known, so the card stays short until then. */}
                {lead.dateOfBirth && <Field label="Date of birth" value={formatDate(lead.dateOfBirth)} />}
                {lead.pan && <Field label="PAN" value={<span className="font-mono">{lead.pan}</span>} />}
                {lead.employerName && <Field label="Company" value={lead.employerName} />}
                {lead.designation && <Field label="Designation" value={lead.designation} />}
                {lead.currentExperienceYears && <Field label="Current experience" value={`${Number(lead.currentExperienceYears)} years`} />}
                {lead.experienceYears && <Field label="Total experience" value={`${Number(lead.experienceYears)} years`} />}
                {lead.workLocation && <Field label="Work location" value={lead.workLocation} />}
                {lead.officialEmail && <Field label="Official email" value={lead.officialEmail} />}
              </Group>
              {(otherAnswers.data?.length ?? 0) > 0 && (
                <Group title="More the customer told us">
                  {otherAnswers.data!.map((a) => <Field key={a.label} label={a.label} value={a.value} />)}
                </Group>
              )}
            </div>

            <h3 className="mt-6 border-t border-line pt-4 text-[12px] font-bold text-navy">Who is handling it</h3>
            <div className="mt-2.5 grid gap-3 sm:grid-cols-3">
              <label className="text-[11px] font-bold tracking-wide text-muted uppercase">
                Relationship Officer
                <select
                  value={lead.assignedOfficer?.id ?? ""}
                  disabled={setStatus.isPending}
                  onChange={(e) => assign.mutate({ assignedOfficerId: e.target.value || null })}
                  className="field mt-1.5 font-normal tracking-normal normal-case"
                >
                  <option value="">Unassigned</option>
                  {staff.data?.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-[11px] font-bold tracking-wide text-muted uppercase">
                Sales Manager
                <select
                  value={lead.assignedManager?.id ?? ""}
                  onChange={(e) => assign.mutate({ assignedManagerId: e.target.value || null })}
                  className="field mt-1.5 font-normal tracking-normal normal-case"
                >
                  <option value="">Unassigned</option>
                  {staff.data
                    ?.filter((u) => u.role !== "ADVISOR")
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                </select>
              </label>

              <label className="text-[11px] font-bold tracking-wide text-muted uppercase">
                Sourcing Partner
                <select
                  value={lead.sourcingPartner?.id ?? ""}
                  onChange={(e) => assign.mutate({ sourcingPartnerId: e.target.value || null })}
                  className="field mt-1.5 font-normal tracking-normal normal-case"
                >
                  <option value="">Direct — no referrer</option>
                  {partners.data?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.firm ? ` (${p.firm})` : ""} — {p.commissionRate}%
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <h3 className="mt-6 text-[12px] font-bold text-navy">Where it came from</h3>
            <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
              <label className="text-[11px] font-bold tracking-wide text-muted uppercase">
                Channel
                <ChannelInput
                  id="lead-channels"
                  defaultValue={lead.channel}
                  onCommit={(v) => v !== (lead.channel ?? "") && assign.mutate({ channel: v })}
                  className="field mt-1.5 font-normal tracking-normal normal-case"
                />
              </label>
              <label className="text-[11px] font-bold tracking-wide text-muted uppercase">
                Campaign
                <input
                  defaultValue={lead.campaign ?? ""}
                  maxLength={120}
                  onBlur={(e) => e.target.value.trim() !== (lead.campaign ?? "") && assign.mutate({ campaign: e.target.value.trim() })}
                  className="field mt-1.5 font-normal tracking-normal normal-case"
                />
              </label>
            </div>
            {(lead.utmSource || lead.utmMedium || lead.utmContent || lead.utmTerm || lead.landingPage) && (
              <p className="mt-2 text-[12px] text-muted">
                Arrived via{" "}
                {[
                  lead.utmSource && `source ${lead.utmSource}`,
                  lead.utmMedium && `medium ${lead.utmMedium}`,
                  lead.utmContent && `ad ${lead.utmContent}`,
                  lead.utmTerm && `search “${lead.utmTerm}”`,
                  lead.landingPage && `page ${lead.landingPage}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            {lead.notes && (
              <p className="mt-5 rounded-md bg-bg-light px-3 py-2.5 text-[13px] break-words whitespace-pre-wrap text-muted">
                {lead.notes}
              </p>
            )}
          </section>

          {lead.whatsappChat && (
            <section className="card p-5">
              <ChatInsightCard
                conversationId={lead.whatsappChat.id}
                insight={lead.whatsappChat.insight}
                at={lead.whatsappChat.insightAt}
                stale={noteIsStale(lead.whatsappChat)}
                onDone={() => void queryClient.invalidateQueries({ queryKey: ["lead", leadId] })}
              />
            </section>
          )}

          {lead.teamSummary && (
            <section className="card p-5">
              <h2 className="text-sm font-bold text-navy">Initial loan assessment</h2>
              <p className="mt-1 text-[12px] text-muted">From the WhatsApp enquiry, as the customer said it. Check it before using it.</p>
              <dl className="mt-3 divide-y divide-line/70">
                {lead.teamSummary.rows.map(([label, value]) => (
                  <div key={label} className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)] gap-3 py-1.5">
                    <dt className="text-[12px] text-muted">{label}</dt>
                    <dd className="text-[13px] font-semibold break-words text-navy">{value}</dd>
                  </div>
                ))}
              </dl>
              {lead.teamSummary.confirm.length > 0 && (
                <div className="mt-3 rounded-md bg-amber-50 px-3 py-2.5 text-amber-900">
                  <p className="text-[12px] font-bold">To confirm on the call</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12px]">
                    {lead.teamSummary.confirm.map((c) => <li key={c}>{c}</li>)}
                  </ul>
                </div>
              )}
            </section>
          )}

          <LeadDocuments leadId={lead.id} files={lead.files ?? []} />

          <LeadCamCard leadId={lead.id} />

          <section className="card p-5">
            <h2 className="text-sm font-bold text-navy">Application</h2>
            {lead.application ? (
              <p className="mt-2 text-[13px]">
                <Link
                  to="/applications/$applicationId"
                  params={{ applicationId: lead.application.id }}
                  className="font-semibold text-navy hover:text-gold-dark"
                >
                  {lead.application.applicationNo}
                </Link>
                <span className="text-muted"> · {humanize(lead.application.status)}</span>
              </p>
            ) : (
              <>
                <p className="mt-2 text-[13px] text-muted">
                  No application raised from this lead yet. Raising one carries the enquiry over as
                  the primary applicant.
                </p>
                {raiseMissing.length > 0 && (
                  <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
                    To email the form, this lead first needs: {raiseMissing.join(", ")}. Add it above, or fill the application in yourself.
                  </p>
                )}
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button onClick={() => raise.mutate()} disabled={raise.isPending || raiseMissing.length > 0} className="btn-primary">
                    {raise.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} Raise Application and email the form
                  </button>
                  <button onClick={() => setShowWizard(true)} className="text-[12.5px] font-semibold text-muted underline hover:text-navy">
                    Fill it in myself instead
                  </button>
                </div>
                {raise.isError && <p className="mt-2 text-[12.5px] font-medium text-red-700">{(raise.error as Error).message}</p>}
                <p className="mt-2 text-[12px] text-muted">The customer gets an email with a link to fill in their own details. Nothing is typed here first.</p>
              </>
            )}

            {showWizard && (
              <NewApplicationWizard
                leadId={leadId}
                prefill={{
                  name: lead.name,
                  phone: lead.phone,
                  email: lead.email ?? undefined,
                  city: lead.city ?? undefined,
                  loanProductId: lead.loanProduct?.id,
                  requestedAmount: lead.amount ?? undefined,
                  pan: lead.pan ?? undefined,
                  dateOfBirth: lead.dateOfBirth?.slice(0, 10),
                  address: lead.address ?? undefined,
                  pincode: lead.pincode ?? undefined,
                  employmentType: lead.employmentType ?? undefined,
                  employmentOther: lead.employmentOther ?? undefined,
                  employerName: lead.employerName ?? undefined,
                  monthlyIncome: lead.monthlyIncome ? Number(lead.monthlyIncome) : undefined,
                }}
                onClose={() => setShowWizard(false)}
                onCreated={(applicationId) => {
                  setShowWizard(false);
                  invalidate();
                  void navigate({ to: "/applications/$applicationId", params: { applicationId } });
                }}
              />
            )}
          </section>
        </div>

        <div className="space-y-5">
        <div id="answers" className="space-y-5">
          <LeadQuestionnaire leadId={lead.id} />
        </div>
        <section id="followups" className="card p-5">
          <h2 className="text-sm font-bold text-navy">Follow-ups</h2>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              addFollowUp.mutate();
            }}
            className="mt-3"
          >
            <textarea
              required
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What happened on this call?"
              className="field resize-none"
            />
            <div className="mt-2 flex items-center gap-2">
              <DatePicker
                value={dueAt}
                onChange={setDueAt}
                min={todayIST()}
                className="flex-1"
                title="Next follow-up"
                placeholder="Next follow-up date"
              />
              <label className="sr-only" htmlFor="follow-up-time">Time of the next follow-up</label>
              <input
                id="follow-up-time"
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                disabled={!dueAt}
                title="Time of the next follow-up (optional)"
                className="field w-[7.5rem] disabled:opacity-50"
              />
              <button type="submit" disabled={addFollowUp.isPending} className="btn-primary">
                {addFollowUp.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                Log
              </button>
            </div>
            {dueAt && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                <span>Time:</span>
                {[["10:00", "10 am"], ["12:00", "12 pm"], ["15:00", "3 pm"], ["17:00", "5 pm"], ["19:00", "7 pm"]].map(([v, l]) => (
                  <button key={v} type="button" onClick={() => setDueTime(v!)} className={clsx("rounded-full border px-2 py-0.5 font-semibold", dueTime === v ? "border-navy bg-navy text-white" : "border-line text-navy hover:bg-bg-light")}>
                    {l}
                  </button>
                ))}
                {dueTime && (
                  <button type="button" onClick={() => setDueTime("")} className="underline">no set time</button>
                )}
              </div>
            )}
          </form>

          <ul className="mt-5 space-y-3">
            {lead.followUps.length === 0 && (
              <li className="text-[13px] text-muted">Nothing logged yet.</li>
            )}
            {lead.followUps.map((f) => (
              <li key={f.id} className="border-l-2 border-gold/40 pl-3">
                <p className="text-[13px] whitespace-pre-wrap text-ink">{f.note}</p>
                <p className="mt-0.5 text-[11px] text-muted">
                  {f.user.name} · {formatDateTime(f.createdAt)}
                  {f.dueAt && ` · next ${formatDate(f.dueAt)}${hasTime(f.dueAt) ? `, ${formatTimeIST(new Date(f.dueAt))}` : ""}`}
                </p>
              </li>
            ))}
          </ul>
        </section>
        <SmartMatchPanel lead={lead} />
        </div>
      </div>
      {confirmingDelete && (
        <LeadDeleteDialog
          lead={lead}
          onDone={() => {
            void queryClient.invalidateQueries({ queryKey: ["leads"] });
            void navigate({ to: "/leads" });
          }}
          onClose={() => setConfirmingDelete(false)}
        />
      )}
    </>
  );
}
