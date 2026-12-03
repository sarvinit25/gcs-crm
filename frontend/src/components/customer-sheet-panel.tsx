
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheet, FileText, Loader2, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { api, tokenStore } from "../lib/api";
import type { SheetDefinitions, SheetValues } from "../lib/customer-sheet";
import { Modal } from "./modal";
import { SheetInputs, SheetParties } from "./sheet-inputs";
import { RelationField } from "./relation-field";
import { ask } from "./confirm";

type Loan = { id?: string; lenderName: string; loanType: string; emi: string; applicantId: string; details: SheetValues; extra?: SheetValues };

const EXTRA_GROUP = "Extra loan columns";
/** The parts of the sheet a team column can be added to. "" is the loan table. */
const SEGMENTS: Record<string, string> = { "Loan requirement": "requirement", "Personal details": "personal", "Financial details": "personal", "Employment and business details": "business", "Bank accounts": "business", References: "references", "Property offered as security": "property", "Existing loans": "" };
const keyFor = (segment: string, label: string) => (segment ? `custom@${segment}:${label}` : `custom:${label}`);
const isOwn = (k: string) => k.startsWith("custom:") || k.startsWith("custom@");
const ownLabel = (k: string) => k.slice(k.indexOf(":") + 1);
const segmentOf = (k: string) => (k.startsWith("custom@") ? k.slice(7, k.indexOf(":")) : "");

function AddColumn({ name, onAdd }: { name: string; onAdd: (label: string) => void }) {
  const [text, setText] = useState("");
  const add = () => {
    const label = text.replace(/,/g, " ").replace(/\s+/g, " ").trim();
    if (label.length < 2) return;
    onAdd(label);
    setText("");
  };
  return (
    <span className="flex flex-wrap items-center gap-2">
      <input className="field w-56" placeholder="New column name" aria-label={name} maxLength={40} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
      <button type="button" className="btn-ghost" disabled={text.trim().length < 2} onClick={add}>
        <Plus className="h-4 w-4" /> Add column
      </button>
    </span>
  );
}
type Ref = { name: string; phone: string; relation: string; address: string; yearsKnown: string; occupation: string; kind: "PERSONAL" | "TRADE"; applicantId: string };
type Editable = { applicants: { id: string; name: string; isPrimary: boolean; details: SheetValues }[]; property: SheetValues; parties: SheetValues[]; loans: Loan[]; references: Ref[] };
type Sheet = Editable & {
  definitions: SheetDefinitions;
  choices: { key: string; label: string; group: string }[];
  standard: string[];
  templates: { id: string; name: string; fields: string[] }[];
};

async function download(path: string, fallback: string) {
  const res = await fetch(`/crm/api${path}`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? "Could not prepare the sheet");
  const named = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get("Content-Disposition") ?? "")?.[1];
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = named ? decodeURIComponent(named) : fallback;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** What goes into an added column, typed beside it. It is saved when the box is left. */
function Value({ label, saved, onSave }: { label: string; saved: string; onSave: (value: string) => void }) {
  return (
    <input key={saved} className="field w-56" placeholder={label} aria-label={label} title={label} maxLength={160} defaultValue={saved}
      onBlur={(e) => { if (e.target.value.trim() !== saved) onSave(e.target.value.trim()); }}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} />
  );
}

/** The Customer Details Sheet sent to a banker at login: the standard one, or only the details chosen for that bank. */
export function CustomerSheetPanel({ applicationId }: { applicationId: string }) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["customer-sheet", applicationId], queryFn: () => api<Sheet>(`/applications/${applicationId}/sheet`) });
  const [custom, setCustom] = useState(false);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [name, setName] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [editing, setEditing] = useState(false);
  const [where, setWhere] = useState("");
  // the format waiting while the extra columns are filled
  const [asking, setAsking] = useState<"pdf" | "xlsx" | null>(null);
  const refresh = () => void client.invalidateQueries({ queryKey: ["customer-sheet", applicationId] });
  // Saves are made one after another, and a download waits for them, so a value just typed is on the sheet.
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const [saveError, setSaveError] = useState<Error | null>(null);
  const saveValue = (body: { loans?: { id: string; values: SheetValues }[]; applicants?: { id: string; values: SheetValues }[]; file?: SheetValues }) => {
    saving.current = saving.current
      .then(() => api<Sheet>(`/applications/${applicationId}/sheet/extras`, { method: "PUT", body: JSON.stringify({ loans: [], ...body }) }))
      .then((data) => { client.setQueryData(["customer-sheet", applicationId], data); setSaveError(null); })
      .catch((e: Error) => setSaveError(e));
  };

  const get = useMutation({
    mutationFn: ({ format, fields }: { format: "pdf" | "xlsx"; fields?: string[] }) =>
      download(`/applications/${applicationId}/customer-sheet/${format}${fields ? `?fields=${encodeURIComponent(fields.join(","))}` : ""}`, `Customer details.${format}`),
  });
  const keep = useMutation({
    mutationFn: (body: { name: string; fields: string[] }) => api<{ id: string }>("/sheet-templates", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (t) => { setTemplateId(t.id); refresh(); },
  });
  const drop = useMutation({ mutationFn: (id: string) => api(`/sheet-templates/${id}`, { method: "DELETE" }), onSuccess: () => { setTemplateId(""); setName(""); refresh(); } });

  const s = query.data;
  if (!s) return null;
  const chosen = picked ?? s.standard;
  const groups = [...new Set(s.choices.map((c) => c.group))];
  const ownIn = (segment: string) => chosen.filter((k) => isOwn(k) && segmentOf(k) === segment);
  const extraKeys = chosen.filter((k) => isOwn(k) || s.choices.some((c) => c.key === k && c.group.startsWith(EXTRA_GROUP)));
  // added columns are filled beside their names; only the ready-made loan columns are asked while exporting
  const toAsk = s.loans.length ? extraKeys.filter((k) => !isOwn(k)) : [];
  const start = (format: "pdf" | "xlsx", fields?: string[]) => {
    void saving.current.then(() => {
      if (fields && toAsk.length) setAsking(format);
      else get.mutate({ format, fields });
    });
  };
  const valuesFor = (k: string) => {
    const segment = segmentOf(k);
    const name = ownLabel(k);
    if (segment === "requirement" || segment === "property") return <Value label={`Enter ${name}`} saved={s.property[`x.${k}`] ?? ""} onSave={(v) => saveValue({ file: { [k]: v } })} />;
    if (segment) return s.applicants.map((a) => <Value key={a.id} label={`${name}: ${a.name}`} saved={a.details[`x.${k}`] ?? ""} onSave={(v) => saveValue({ applicants: [{ id: a.id, values: { [k]: v } }] })} />);
    const saved = s.loans.filter((l) => l.id);
    if (!saved.length) return <span className="text-[12px] text-muted">Add a running loan under “Fill details” to enter this.</span>;
    return saved.map((l) => <Value key={l.id} label={`${name}: ${l.lenderName}`} saved={l.extra?.[k] ?? ""} onSave={(v) => saveValue({ loans: [{ id: l.id!, values: { [k]: v } }] })} />);
  };
  const toggle = (keys: string[], on: boolean) => setPicked(on ? [...new Set([...chosen, ...keys])] : chosen.filter((k) => !keys.includes(k)));
  const buttons = (fields?: string[]) => (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn-primary" disabled={get.isPending || fields?.length === 0} onClick={() => start("pdf", fields)}>
        {get.isPending && get.variables?.format === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} PDF
      </button>
      <button type="button" className="btn-ghost" disabled={get.isPending || fields?.length === 0} onClick={() => start("xlsx", fields)}>
        {get.isPending && get.variables?.format === "xlsx" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />} Excel
      </button>
    </div>
  );
  const error = (saveError ?? get.error ?? keep.error ?? drop.error) as Error | null;

  return (
    <section className="card p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-navy">Application form (for the banker)</h2>
        <button type="button" className="btn-ghost" onClick={() => setEditing(true)}>
          <Pencil className="h-4 w-4" /> Fill details
        </button>
      </div>
      <p className="mt-1 text-[12px] text-muted">One full form, worded the way the banks word theirs, made from what is already on this file. Use “Fill details” for anything still blank, then download it, or customise it below for a particular bank.</p>
      {error && <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{error.message}</p>}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3">
        <div>
          <p className="text-[13px] font-bold text-navy">Full application form</p>
          <p className="text-[12px] text-muted">Loan requirement, applicants, employment or business, partners or directors, finances, bank accounts, references, property, running loans and the declaration.</p>
        </div>
        {buttons()}
      </div>

      <div className="mt-3 rounded-lg border border-line p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[13px] font-bold text-navy">Customise the form</p>
            <p className="text-[12px] text-muted">Tick only what a particular bank or relationship manager wants, add your own lines, and save the list for that bank.</p>
          </div>
          <button type="button" className="btn-ghost" onClick={() => setCustom(!custom)}>{custom ? "Close" : "Choose details"}</button>
        </div>
        {custom && (
          <div className="mt-3 space-y-3 border-t border-line pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="field w-56"
                value={templateId}
                onChange={(e) => {
                  const t = s.templates.find((x) => x.id === e.target.value);
                  setTemplateId(e.target.value);
                  setName(t?.name ?? "");
                  setPicked(t?.fields ?? null);
                }}
              >
                <option value="">Saved lists (standard)</option>
                {s.templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <button type="button" className="btn-ghost" onClick={() => setPicked(s.choices.map((c) => c.key))}>Tick all</button>
              <button type="button" className="btn-ghost" onClick={() => setPicked([])}>Clear</button>
              <span className="text-[12px] text-muted">{chosen.length} chosen</span>
            </div>
            {groups.map((g) => {
              const items = s.choices.filter((c) => c.group === g);
              return (
                <fieldset key={g}>
                  <label className="flex items-center gap-2 text-[11px] font-bold tracking-wide text-gold-dark uppercase">
                    <input type="checkbox" checked={items.every((c) => chosen.includes(c.key))} onChange={(e) => toggle(items.map((c) => c.key), e.target.checked)} /> {g}
                  </label>
                  <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
                    {items.map((c) => (
                      <label key={c.key} className="flex items-start gap-2 text-[13px] text-ink">
                        <input type="checkbox" className="mt-0.5" checked={chosen.includes(c.key)} onChange={(e) => toggle([c.key], e.target.checked)} /> {c.label}
                      </label>
                    ))}
                    {g in SEGMENTS && ownIn(SEGMENTS[g]!).map((k) => (
                      <div key={k} className="flex flex-wrap items-center gap-2 sm:col-span-2">
                        <label className="flex items-center gap-2 text-[13px] text-ink">
                          <input type="checkbox" checked onChange={() => toggle([k], false)} /> {ownLabel(k)} <span className="text-[11px] text-muted">(added)</span>
                        </label>
                        {valuesFor(k)}
                      </div>
                    ))}
                  </div>
                  {g in SEGMENTS && <div className="mt-2"><AddColumn name={`New column in ${g}`} onAdd={(label) => toggle([keyFor(SEGMENTS[g]!, label)], true)} /></div>}
                </fieldset>
              );
            })}
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
              <select className="field w-56" aria-label="Add the column under" value={where} onChange={(e) => setWhere(e.target.value)}>
                {Object.entries(SEGMENTS).map(([title, code]) => <option key={title} value={code}>Add under: {title}</option>)}
              </select>
              <AddColumn name="Your own column" onAdd={(label) => toggle([keyFor(where, label)], true)} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input className="field w-56" placeholder="Name of bank or RM" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
              <button type="button" className="btn-ghost" disabled={name.trim().length < 2 || !chosen.length || keep.isPending} onClick={() => keep.mutate({ name, fields: chosen })}>
                <Save className="h-4 w-4" /> Save this list
              </button>
              {templateId && (
                <button type="button" className="btn-ghost" onClick={async () => { if (await ask("Delete this saved list?")) drop.mutate(templateId); }}>
                  <Trash2 className="h-4 w-4" /> Delete list
                </button>
              )}
            </div>
            {buttons(chosen)}
          </div>
        )}
      </div>

      {asking && (
        <Extras
          applicationId={applicationId}
          loans={s.loans}
          columns={toAsk.map((k) => ({ key: k, label: s.choices.find((c) => c.key === k)!.label }))}
          format={asking}
          onClose={() => setAsking(null)}
          onSaved={() => { const format = asking; setAsking(null); get.mutate({ format, fields: chosen }); }}
        />
      )}
      {editing && <Editor applicationId={applicationId} sheet={s} onClose={() => setEditing(false)} />}
    </section>
  );
}

/** Asked only at export: the extra loan columns, already filled where the loan knows the answer. */
function Extras({ applicationId, loans, columns, format, onClose, onSaved }: { applicationId: string; loans: Loan[]; columns: { key: string; label: string }[]; format: "pdf" | "xlsx"; onClose: () => void; onSaved: () => void }) {
  const client = useQueryClient();
  const [values, setValues] = useState<SheetValues[]>(() => loans.map((l) => Object.fromEntries(columns.map((c) => [c.key, l.extra?.[c.key] ?? ""]))));
  const save = useMutation({
    mutationFn: () => api<Sheet>(`/applications/${applicationId}/sheet/extras`, { method: "PUT", body: JSON.stringify({ loans: loans.map((l, i) => ({ id: l.id, values: values[i] })) }) }),
    onSuccess: (data) => { client.setQueryData(["customer-sheet", applicationId], data); onSaved(); },
  });
  return (
    <Modal title="Fill the extra columns" subtitle="Leave any box blank if it is not needed. What you type is remembered for next time." onClose={onClose} maxWidth="max-w-3xl">
      <form className="max-h-[70vh] space-y-3 overflow-y-auto pr-1" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {loans.map((l, i) => (
          <div key={l.id} className="rounded-lg border border-line p-3">
            <p className="text-[13px] font-bold text-navy">{l.lenderName}{l.loanType ? ` · ${l.loanType}` : ""} · EMI {l.emi}</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {columns.map((c) => (
                <label key={c.key} className="block text-[12px] font-semibold text-navy">
                  {c.label}
                  <input className="field mt-1 font-normal" maxLength={160} value={values[i]![c.key] ?? ""} onChange={(e) => setValues(values.map((v, j) => (j === i ? { ...v, [c.key]: e.target.value } : v)))} />
                </label>
              ))}
            </div>
          </div>
        ))}
        {save.isError && <p className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(save.error as Error).message}</p>}
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-line bg-white pt-3">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" disabled={save.isPending} className="btn-primary">
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} Download {format === "pdf" ? "PDF" : "Excel"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Editor({ applicationId, sheet, onClose }: { applicationId: string; sheet: Sheet; onClose: () => void }) {
  const client = useQueryClient();
  const [v, setV] = useState<Editable>({ applicants: sheet.applicants, property: sheet.property, parties: sheet.parties ?? [], loans: sheet.loans, references: sheet.references });
  const save = useMutation({
    mutationFn: () =>
      api<Sheet>(`/applications/${applicationId}/sheet`, {
        method: "PUT",
        body: JSON.stringify({
          applicants: v.applicants.map((a) => ({ id: a.id, details: a.details })),
          property: v.property,
          parties: v.parties,
          loans: v.loans.map((l) => ({ ...l, applicantId: l.applicantId || undefined })),
          references: v.references.filter((r) => r.name.trim() || r.phone).map((r) => ({ ...r, applicantId: r.applicantId || undefined })),
        }),
      }),
    onSuccess: (data) => {
      client.setQueryData(["customer-sheet", applicationId], data);
      for (const key of ["application", "credit-evaluation"]) void client.invalidateQueries({ queryKey: [key, applicationId] });
      onClose();
    },
  });
  const title = "text-[12px] font-bold tracking-wide text-gold-dark uppercase";
  const { personal, business, property, loan, requirement, course, party } = sheet.definitions;
  // the course boxes are shown when an education loan's form has filled them
  const hasCourse = course.some((f) => v.property[f.key]);
  // The long lists are split the way the banks' forms split them, and folded away until needed.
  const FINANCIAL = ["savingsDeposits", "otherProperties", "pfBalance", "insurancePolicies", "sharesValue", "vehicles", "creditCards", "firstProperty"];
  const BANK = /^bank\d/;
  const personalOnly = personal.filter((f) => !FINANCIAL.includes(f.key));
  const financial = personal.filter((f) => FINANCIAL.includes(f.key));
  const businessOnly = business.filter((f) => !BANK.test(f.key));
  const banks = business.filter((f) => BANK.test(f.key));
  const fold = (title: string, open: boolean, children: React.ReactNode) => (
    <details open={open} className="rounded-lg border border-line p-3">
      <summary className="cursor-pointer text-[12px] font-bold tracking-wide text-navy uppercase">{title}</summary>
      <div className="mt-2.5">{children}</div>
    </details>
  );
  const who = (value: string, onChange: (id: string) => void) => (
    <label className="block text-[12px] font-semibold text-navy">
      Whose
      <select className="field mt-1 font-normal" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Main applicant</option>
        {v.applicants.filter((a) => !a.isPrimary).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
    </label>
  );
  const setLoan = (i: number, next: Partial<Loan>) => setV({ ...v, loans: v.loans.map((l, j) => (j === i ? { ...l, ...next } : l)) });
  const setRef = (i: number, next: Partial<Ref>) => setV({ ...v, references: v.references.map((r, j) => (j === i ? { ...r, ...next } : r)) });

  return (
    <Modal title="Details for the banker" subtitle="Name, mobile, PAN, address and income are edited on the application itself" onClose={onClose} maxWidth="max-w-3xl">
      <form className="max-h-[70vh] space-y-5 overflow-y-auto pr-1" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {v.applicants.map((a, i) => (
          <div key={a.id} className="space-y-2">
            <p className={title}>{a.name} ({a.isPrimary ? "applicant" : "co-applicant"})</p>
            {([["Personal details", personalOnly, true], ["Financial details", financial, false], ["Employment and business details", businessOnly, false], ["Bank accounts", banks, false]] as [string, typeof personal, boolean][]).map(([title, fields, open]) => (
              <div key={title}>{fold(title, open && i === 0, <SheetInputs fields={fields} values={a.details} onChange={(details) => setV({ ...v, applicants: v.applicants.map((x, j) => (j === i ? { ...x, details } : x)) })} />)}</div>
            ))}
          </div>
        ))}
        <div className="space-y-2">
          <p className={title}>Loan requirement, in the banks' words</p>
          <SheetInputs fields={requirement} values={v.property} onChange={(p) => setV({ ...v, property: p })} />
          {hasCourse && <SheetInputs fields={course} values={v.property} onChange={(p) => setV({ ...v, property: p })} />}
        </div>
        <div className="space-y-2">
          <p className={title}>Partners and directors (firm or company)</p>
          <p className="text-[12px] text-muted">For a partnership firm, LLP, private or public limited company, HUF or trust. Leave empty for a proprietor or a salaried person.</p>
          <SheetParties fields={party} parties={v.parties} onChange={(parties) => setV({ ...v, parties })} />
        </div>
        <div className="space-y-2">
          <p className={title}>Mortgage property</p>
          <SheetInputs fields={property} values={v.property} onChange={(p) => setV({ ...v, property: p })} />
        </div>
        <div className="space-y-2">
          <p className={title}>References</p>
          {v.references.map((r, i) => (
            <div key={i} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-2">
              <label className="block text-[12px] font-semibold text-navy">
                Kind
                <select className="field mt-1 font-normal" value={r.kind} onChange={(e) => setRef(i, { kind: e.target.value as Ref["kind"] })}>
                  <option value="PERSONAL">Personal reference</option>
                  <option value="TRADE">Trade reference</option>
                </select>
              </label>
              <input className="field" placeholder="Name" required value={r.name} onChange={(e) => setRef(i, { name: e.target.value })} />
              <input className="field" placeholder="Mobile number" required inputMode="numeric" maxLength={10} value={r.phone} onChange={(e) => setRef(i, { phone: e.target.value.replace(/\D/g, "") })} />
              <RelationField value={r.relation} onChange={(relation) => setRef(i, { relation })} />
              <input className="field" placeholder="Years known" maxLength={40} value={r.yearsKnown} onChange={(e) => setRef(i, { yearsKnown: e.target.value })} />
              <input className="field" placeholder="Occupation" maxLength={80} value={r.occupation} onChange={(e) => setRef(i, { occupation: e.target.value })} />
              <input className="field" placeholder="Address" value={r.address} onChange={(e) => setRef(i, { address: e.target.value })} />
              <button type="button" className="btn-ghost sm:col-span-2" onClick={() => setV({ ...v, references: v.references.filter((_, j) => j !== i) })}>
                <Trash2 className="h-4 w-4" /> Remove reference
              </button>
            </div>
          ))}
          <button type="button" className="btn-ghost w-full" onClick={() => setV({ ...v, references: [...v.references, { name: "", phone: "", relation: "", address: "", yearsKnown: "", occupation: "", kind: "PERSONAL", applicantId: "" }] })}>
            <Plus className="h-4 w-4" /> Add a reference
          </button>
        </div>
        <div className="space-y-2">
          <p className={title}>Running loans</p>
          {v.loans.map((l, i) => (
            <div key={l.id ?? `new-${i}`} className="space-y-2 rounded-lg border border-line p-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <input className="field" placeholder="Bank or financier" required value={l.lenderName} onChange={(e) => setLoan(i, { lenderName: e.target.value })} />
                <input className="field" placeholder="Type (HL, car loan…)" value={l.loanType} onChange={(e) => setLoan(i, { loanType: e.target.value })} />
                <input className="field" placeholder="Monthly EMI" required inputMode="numeric" value={l.emi} onChange={(e) => setLoan(i, { emi: e.target.value })} />
                {who(l.applicantId, (applicantId) => setLoan(i, { applicantId }))}
              </div>
              <SheetInputs fields={loan} values={l.details} onChange={(details) => setLoan(i, { details })} />
              {!l.id && (
                <button type="button" className="btn-ghost" onClick={() => setV({ ...v, loans: v.loans.filter((_, j) => j !== i) })}>
                  <Trash2 className="h-4 w-4" /> Remove
                </button>
              )}
            </div>
          ))}
          <button type="button" className="btn-ghost w-full" onClick={() => setV({ ...v, loans: [...v.loans, { lenderName: "", loanType: "", emi: "", applicantId: "", details: {} }] })}>
            <Plus className="h-4 w-4" /> Add a running loan
          </button>
          {v.loans.some((l) => l.id) && <p className="text-[12px] text-muted">To remove a saved loan, use CAM Credit evaluation.</p>}
        </div>
        {save.isError && <p className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(save.error as Error).message}</p>}
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-line bg-white pt-3">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" disabled={save.isPending} className="btn-primary">
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save details
          </button>
        </div>
      </form>
    </Modal>
  );
}
