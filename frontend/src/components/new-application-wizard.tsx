import { missingSpecify } from "../lib/specify";
import { RelationField } from "./relation-field";
import { SelectWithOther } from "./select-with-other";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import clsx from "clsx";
import { api } from "../lib/api";
import { formatCompact } from "../lib/format";
import { Modal } from "./modal";
import { DatePicker } from "./date-picker";
import { SheetInputs } from "./sheet-inputs";
import type { SheetDefinitions, SheetValues } from "../lib/customer-sheet";
import { todayIST } from "../lib/date";
import {
  CONSTITUTION_LABEL,
  EMPLOYMENT_TYPE_LABEL,
  type ApplicantConstitution,
  type EmploymentType,
  type Lender,
} from "../lib/types";

type Product = {
  id: string;
  name: string;
  slug: string;
  secured?: boolean;
  minAmount?: string | null;
  maxAmount?: string | null;
};
type Assignable = { id: string; name: string };

const EMPLOYMENT_TYPES = Object.keys(EMPLOYMENT_TYPE_LABEL) as EmploymentType[];
const CONSTITUTIONS = Object.keys(CONSTITUTION_LABEL) as ApplicantConstitution[];

const STEPS = ["Applicant Details", "Co-Applicant", "Loan & Property", "References"];

/** One applicant's fields, reused for both primary and co-applicant with a field-name prefix. */
function ApplicantFields({
  prefix,
  defaults,
}: {
  prefix: string;
  defaults?: {
    name?: string;
    phone?: string;
    email?: string;
    city?: string;
    pan?: string;
    dateOfBirth?: string;
    address?: string;
    pincode?: string;
    employmentType?: string;
    employmentOther?: string;
    employerName?: string;
    monthlyIncome?: number;
  };
}) {
  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      <input
        name={`${prefix}Name`}
        required={prefix === ""}
        defaultValue={defaults?.name}
        placeholder="Full name"
        className="field sm:col-span-2"
      />
      <input name={`${prefix}Phone`} defaultValue={defaults?.phone} placeholder="10-digit phone" className="field" />
      <input name={`${prefix}Email`} type="email" defaultValue={defaults?.email} placeholder="Email" className="field" />
      <input name={`${prefix}Pan`} defaultValue={defaults?.pan} placeholder="PAN" className="field uppercase" />
      <DatePicker name={`${prefix}DateOfBirth`} defaultValue={defaults?.dateOfBirth} max={todayIST()} minYear={1930} maxYear={Number(todayIST().slice(0, 4))} placeholder="Date of birth" />
      <input name={`${prefix}AadhaarLast4`} placeholder="Aadhaar (last 4)" maxLength={4} className="field" />
      <input name={`${prefix}Address`} defaultValue={defaults?.address} placeholder="Address" className="field sm:col-span-2" />
      <input name={`${prefix}City`} defaultValue={defaults?.city} placeholder="City" className="field" />
      <input name={`${prefix}Pincode`} defaultValue={defaults?.pincode} placeholder="Pincode" className="field" />
      <SelectWithOther otherName={`${prefix}EmploymentOther`} otherDefault={defaults?.employmentOther} name={`${prefix}EmploymentType`} defaultValue={defaults?.employmentType ?? ""} className="field">
        <option value="">Employment type</option>
        {EMPLOYMENT_TYPES.map((t) => (
          <option key={t} value={t}>
            {EMPLOYMENT_TYPE_LABEL[t]}
          </option>
        ))}
      </SelectWithOther>
      <SelectWithOther otherName={`${prefix}ConstitutionOther`} name={`${prefix}Constitution`} defaultValue="" className="field">
        <option value="">Business constitution (if self-employed)</option>
        {CONSTITUTIONS.map((c) => (
          <option key={c} value={c}>
            {CONSTITUTION_LABEL[c]}
          </option>
        ))}
      </SelectWithOther>
      <input name={`${prefix}EmployerName`} defaultValue={defaults?.employerName} placeholder="Employer or business name" className="field" />
      <input name={`${prefix}MonthlyIncome`} type="number" defaultValue={defaults?.monthlyIncome} placeholder="Monthly income" className="field" />
      <input name={`${prefix}CibilScore`} type="number" placeholder="CIBIL score" className="field" />
      <label className="flex items-center gap-2 text-[13px] text-muted">
        <input name={`${prefix}IsNRI`} type="checkbox" className="h-4 w-4" />
        NRI
      </label>
    </div>
  );
}

function num(f: FormData, name: string) {
  const v = f.get(name);
  return v ? Number(v) : undefined;
}
function str(f: FormData, name: string) {
  return (f.get(name) as string) || undefined;
}

function applicantFromForm(f: FormData, prefix: string, isPrimary: boolean) {
  const name = str(f, `${prefix}Name`);
  if (!isPrimary && !name) return null; // co-applicant is optional — skip if left blank
  return {
    isPrimary,
    name: name ?? "",
    phone: str(f, `${prefix}Phone`),
    email: str(f, `${prefix}Email`),
    pan: str(f, `${prefix}Pan`)?.toUpperCase(),
    dateOfBirth: str(f, `${prefix}DateOfBirth`),
    aadhaarLast4: str(f, `${prefix}AadhaarLast4`),
    address: str(f, `${prefix}Address`),
    city: str(f, `${prefix}City`),
    pincode: str(f, `${prefix}Pincode`),
    employmentType: str(f, `${prefix}EmploymentType`),
    employmentOther: str(f, `${prefix}EmploymentOther`),
    constitutionOther: str(f, `${prefix}ConstitutionOther`),
    constitution: str(f, `${prefix}Constitution`),
    employerName: str(f, `${prefix}EmployerName`),
    monthlyIncome: num(f, `${prefix}MonthlyIncome`),
    cibilScore: num(f, `${prefix}CibilScore`),
    isNRI: f.get(`${prefix}IsNRI`) === "on",
    ...(prefix !== "" && { relation: str(f, `${prefix}Relation`) }),
  };
}

function referenceFromForm(f: FormData, prefix: string) {
  const name = str(f, `${prefix}Name`);
  if (!name) return null;
  return {
    name,
    phone: str(f, `${prefix}Phone`) ?? "",
    relation: str(f, `${prefix}Relation`),
    address: str(f, `${prefix}Address`),
    kind: prefix.startsWith("trade") ? "TRADE" : "PERSONAL",
  };
}

/** The optional boxes the banker's sheet needs, folded so the quick path stays quick. */
function BankerBoxes({ title, fields, values, onChange }: { title: string; fields: SheetDefinitions["personal"]; values: SheetValues; onChange: (v: SheetValues) => void }) {
  return (
    <details className="mt-3 rounded-lg border border-line p-3">
      <summary className="cursor-pointer text-[13px] font-semibold text-navy">{title}</summary>
      <div className="mt-3">
        <SheetInputs fields={fields} values={values} onChange={onChange} />
      </div>
    </details>
  );
}

export function NewApplicationWizard({
  leadId,
  prefill,
  onClose,
  onCreated,
}: {
  leadId?: string;
  prefill?: {
    name?: string;
    phone?: string;
    email?: string;
    city?: string;
    loanProductId?: string;
    requestedAmount?: string | number;
    pan?: string;
    dateOfBirth?: string;
    address?: string;
    pincode?: string;
    employmentType?: string;
    employmentOther?: string;
    employerName?: string;
    monthlyIncome?: number;
  };
  onClose: () => void;
  onCreated: (applicationId: string) => void;
}) {
  const [step, setStep] = useState(0);
  const [productId, setProductId] = useState(prefill?.loanProductId ?? "");

  const products = useQuery({
    queryKey: ["loan-products"],
    queryFn: () => api<Product[]>("/loan-products"),
  });
  const sheet = useQuery({ queryKey: ["sheet-fields"], queryFn: () => api<SheetDefinitions>("/sheet-fields") });
  const [primaryDetails, setPrimaryDetails] = useState<SheetValues>({});
  const [coDetails, setCoDetails] = useState<SheetValues>({});
  const [property, setProperty] = useState<SheetValues>({});
  const lenders = useQuery({ queryKey: ["lenders"], queryFn: () => api<Lender[]>("/lenders") });
  const staff = useQuery({
    queryKey: ["team-assignable"],
    queryFn: () => api<Assignable[]>("/team/assignable"),
  });

  // What the loan type page says about the chosen loan: usual ticket size, and whether it needs collateral.
  const chosen = products.data?.find((p) => p.id === productId);
  const hint = chosen
    ? [
        chosen.minAmount || chosen.maxAmount
          ? `Usual amount for ${chosen.name}: ${chosen.minAmount ? formatCompact(chosen.minAmount) : "any"} – ${chosen.maxAmount ? formatCompact(chosen.maxAmount) : "any"}.`
          : "",
        chosen.secured ? "Secured loan — collateral papers will be needed." : "",
      ]
        .filter(Boolean)
        .join(" ")
    : "";

  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{ id: string }>("/applications", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (app) => onCreated(app.id),
  });

  const isLast = step === STEPS.length - 1;

  return (
    <Modal
      title="New Application"
      subtitle="Walk through applicant, loan and reference details"
      onClose={onClose}
      maxWidth="max-w-2xl"
    >
      {/* One step indicator, clickable to jump back to an already-visited step. */}
      <div className="relative mb-6 flex items-center justify-between">
        <span aria-hidden className="absolute top-4 right-4 left-4 h-0.5 -translate-y-1/2 bg-line" />
        {STEPS.map((label, i) => (
          <button
            key={label}
            type="button"
            onClick={() => i <= step && setStep(i)}
            className="group relative z-10 flex flex-col items-center gap-1.5"
          >
            <span
              className={clsx(
                "grid h-8 w-8 place-items-center rounded-full border-2 text-[12px] font-bold transition",
                i === step
                  ? "border-gold bg-gold text-navy"
                  : i < step
                    ? "border-gold/60 bg-white text-gold-dark"
                    : "border-line bg-white text-muted",
              )}
            >
              {i + 1}
            </span>
            <span
              className={clsx(
                "hidden text-[11px] font-semibold sm:block",
                i === step ? "text-navy" : "text-muted",
              )}
            >
              {label}
            </span>
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const primary = applicantFromForm(f, "", true);
          const coApplicant = applicantFromForm(f, "coApplicant", false);
          const reference1 = referenceFromForm(f, "reference1");
          const reference2 = referenceFromForm(f, "reference2");
          const trade = [referenceFromForm(f, "trade1"), referenceFromForm(f, "trade2")];

          create.mutate({
            leadId,
            loanProductId: f.get("loanProductId"),
            requestedAmount: Number(f.get("requestedAmount")),
            tenureMonths: num(f, "tenureMonths"),
            purpose: str(f, "purpose"),
            lenderId: str(f, "lenderId"),
            ownerId: str(f, "ownerId"),
            applicants: [primary && { ...primary, details: primaryDetails }, coApplicant && { ...coApplicant, details: coDetails }].filter(Boolean),
            references: [reference1, reference2, ...trade].filter(Boolean),
            sheetProperty: property,
          });
        }}
      >
        {create.isError && (
          <p className="mb-3 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">
            {(create.error as Error).message}
          </p>
        )}

        {/* Step 1: kept mounted-but-hidden across steps (not unmounted) so values survive navigation. */}
        <div className={step === 0 ? "" : "hidden"}>
          <p className="mb-2 text-[11px] font-bold tracking-wide text-muted uppercase">
            Primary Applicant
          </p>
          <ApplicantFields prefix="" defaults={prefill} />
          {sheet.data && <BankerBoxes title="Personal and company details for the banker (optional)" fields={[...sheet.data.personal, ...sheet.data.business]} values={primaryDetails} onChange={setPrimaryDetails} />}
        </div>

        <div className={step === 1 ? "" : "hidden"}>
          <p className="mb-2 text-[11px] font-bold tracking-wide text-muted uppercase">
            Co-Applicant (optional)
          </p>
          <div className="mb-2.5"><RelationField name="coApplicantRelation" label="Relation to the primary applicant" /></div>
          <ApplicantFields prefix="coApplicant" />
          {sheet.data && <BankerBoxes title="Personal and company details for the banker (optional)" fields={[...sheet.data.personal, ...sheet.data.business]} values={coDetails} onChange={setCoDetails} />}
        </div>

        <div className={step === 2 ? "" : "hidden"}>
          <p className="mb-2 text-[11px] font-bold tracking-wide text-muted uppercase">
            Loan &amp; Property
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <select
              name="loanProductId"
              required={step === 2}
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="field sm:col-span-2"
            >
              <option value="" disabled>
                Select loan product
              </option>
              {products.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              name="requestedAmount"
              type="number"
              required
              min={1}
              defaultValue={prefill?.requestedAmount}
              placeholder="Requested amount"
              className="field"
            />
            {hint && <p className="-mt-1 text-[12px] text-muted sm:col-span-2">{hint}</p>}
            <input name="tenureMonths" type="number" placeholder="Tenure (months)" className="field" />
            <select name="lenderId" defaultValue="" className="field">
              <option value="">Lender (optional)</option>
              {lenders.data?.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.type})
                </option>
              ))}
            </select>
            <select name="ownerId" defaultValue="" className="field">
              <option value="">Owner (optional)</option>
              {staff.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <textarea
              name="purpose"
              placeholder="Purpose or property details (e.g. Purchase of flat in Thane)"
              className="field min-h-[70px] resize-none sm:col-span-2"
            />
          </div>
          {sheet.data && <BankerBoxes title="Mortgage property, for the banker (optional)" fields={sheet.data.property} values={property} onChange={setProperty} />}
        </div>

        <div className={step === 3 ? "" : "hidden"}>
          <p className="mb-2 text-[11px] font-bold tracking-wide text-muted uppercase">
            References (optional)
          </p>
          <div className="space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-2">
                <input name={`reference${i}Name`} placeholder={`Reference ${i} name`} className="field" />
                <input name={`reference${i}Phone`} placeholder="Phone" className="field" />
                <RelationField name={`reference${i}Relation`} />
                <input name={`reference${i}Address`} placeholder="Address" className="field" />
              </div>
            ))}
          </div>
          <p className="mt-4 mb-2 text-[11px] font-bold tracking-wide text-muted uppercase">Trade references (self-employed, optional)</p>
          <div className="space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-2">
                <input name={`trade${i}Name`} placeholder={`Trade reference ${i} name`} className="field" />
                <input name={`trade${i}Phone`} placeholder="Phone" className="field" />
                <input name={`trade${i}Relation`} placeholder="Relation (client, supplier)" className="field" />
                <input name={`trade${i}Address`} placeholder="Address" className="field" />
              </div>
            ))}
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-line pt-4">
          <button
            type="button"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0}
            className="btn-ghost disabled:invisible"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          {isLast ? (
            <button type="submit" disabled={create.isPending} className="btn-primary">
              {create.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Application
            </button>
          ) : (
            <button
              type="button"
              onClick={() => { if (!missingSpecify()) setStep((s) => Math.min(STEPS.length - 1, s + 1)); }}
              className="btn-primary"
            >
              Next <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
