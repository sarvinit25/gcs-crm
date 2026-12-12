import { missingSpecify } from "../lib/specify";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Loader2, Plus, Save, Trash2, X } from "lucide-react";
import clsx from "clsx";
import { api } from "../lib/api";
import { choiceOf, closestOption, offersOther, withOther } from "../lib/other";
import { SEGMENTS, type QDef, type SegDef } from "../lib/questionnaire-def";
import {
  TABLES, autoValue, cellApplies, cibilBand, colsOf, inr, loanTimes, num, parseAmountShorthand, pct, CIBIL_SERVICES, progress, questionShows, serviceKind, rowsOf, seedFor, segmentApplies, segmentTitle, shownNo, subApplies, syncRent, tableShows, totalOf, propertyLine, withPropIds, yearsReadout,
  type ColDef, type LeadSeed, type QData, type TableDef,
} from "../lib/questionnaire";
import { OtherInput } from "./other-input";

type Resp = { data: QData; lead: LeadSeed; other?: { key?: string; label: string; value: string }[] };

/** The customer's own answers the questionnaire has no question for. Same data the questionnaire loads, so no extra request. */
export function useOtherAnswers(leadId: string) {
  return useQuery({ queryKey: ["lead-questionnaire", leadId], queryFn: () => api<Resp>(`/leads/${leadId}/questionnaire`), select: (r) => r.other ?? [] });
}
const PRODUCTS = SEGMENTS[1]!.qs[0]!.options ?? [];

/** A text answer that opens up while you type in it (to at least four lines, and taller as the text grows) and folds back to one line when you click away. */
function GrowText({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!open) {
      el.style.height = "";
      return;
    }
    el.style.height = "auto";
    el.style.height = `${Math.max(el.scrollHeight, 104)}px`;
  }, [value, placeholder, open]);
  return (
    <textarea ref={ref} rows={1} value={value} maxLength={300} placeholder={placeholder} className="field resize-none overflow-hidden font-normal leading-snug"
      onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
  );
}

/** One answer cell, whatever its kind: a dropdown, Yes or No buttons, a month, an amount… */
function Answer({ q, value, onChange, auto }: { q: QDef; value: string; onChange: (v: string) => void; auto?: string }) {
  const hint = q.eg ? `for example ${q.eg}` : "";
  if (q.type === "auto") return <p className="rounded-md bg-bg-light px-3 py-2 text-[13px] font-semibold text-navy">{auto || "—"}</p>;
  if (q.type === "yesno") {
    return (
      <div className="flex gap-2">
        {["Yes", "No"].map((o) => (
          <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(value === o ? "" : o)}
            className={clsx("min-w-16 rounded-md border px-4 py-1.5 text-[13px] font-semibold transition", value === o ? "border-navy bg-navy text-white" : "border-line bg-white text-navy hover:border-navy/50")}>
            {o}
          </button>
        ))}
      </div>
    );
  }
  if (q.type === "choice") {
    const shown = offersOther(q.options) ? choiceOf(value) : (closestOption(value, q.options ?? []) ?? value);
    return (
      <>
        <select value={shown} onChange={(e) => onChange(e.target.value)} className="field font-normal">
          <option value="">Select…</option>
          {value && !(q.options ?? []).includes(shown) && <option value={value}>{value}</option>}
          {(q.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        {offersOther(q.options) && <OtherInput value={value} onChange={onChange} label={q.label} />}
      </>
    );
  }
  if (q.type === "multi") {
    const picked = value.split(",").map((x) => x.trim()).filter(Boolean);
    return (
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 rounded-md border border-line px-3 py-2 font-normal">
        {(q.options ?? []).map((o) => (
          <label key={o} className="inline-flex items-center gap-1.5 text-[13px]">
            <input type="checkbox" checked={picked.some((p) => choiceOf(p) === o)} onChange={(e) => onChange((e.target.checked ? [...picked, o] : picked.filter((p) => choiceOf(p) !== o)).join(", "))} />
            {o}
          </label>
        ))}
        {offersOther(q.options) && (() => {
          const typed = picked.find((p) => choiceOf(p) === "Other");
          return typed ? <OtherInput value={typed} onChange={(next) => onChange(picked.map((p) => (p === typed ? next : p)).join(", "))} label={q.label} /> : null;
        })()}
      </div>
    );
  }
  if (q.label.startsWith("Date")) return <input type="date" value={value} onChange={(e) => onChange(e.target.value)} className="field font-normal" />;
  if (q.type === "month") return <input type="month" value={value} onChange={(e) => onChange(e.target.value)} className="field font-normal" />;
  const numeric = q.type === "amount" || q.type === "percent" || q.type === "years" || q.type === "number";
  return (
    <>
      <div className="relative">
        {q.type === "amount" && <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[13px] text-muted">₹</span>}
        {numeric ? (
          <input value={value} onChange={(e) => onChange(e.target.value)} inputMode="decimal" maxLength={300} placeholder={hint}
            className={clsx("field font-normal", q.type === "amount" && "pl-7", q.type === "percent" && "pr-8")} />
        ) : (
          <GrowText value={value} onChange={onChange} placeholder={hint} />
        )}
        {q.type === "percent" && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[13px] text-muted">%</span>}
      </div>
      {q.type === "amount" && num(value) > 0 && <span className="text-[11px] font-normal text-muted">{inr(num(value))}</span>}
      {q.no === "10.1" && cibilBand(value) && <span className="text-[11px] font-normal text-muted">{cibilBand(value)}</span>}
      {q.type === "years" && yearsReadout(value) && <span className="text-[11px] font-normal text-muted">{yearsReadout(value)}</span>}
    </>
  );
}

function Cell({ col, value, onChange, listId }: { col: ColDef; value: string; onChange: (v: string) => void; listId: string }) {
  if (col.kind === "yesno") {
    return (
      <select value={value} onChange={(e) => onChange(e.target.value)} className="field min-w-20 font-normal" aria-label={col.label}>
        <option value=""></option><option>Yes</option><option>No</option>
      </select>
    );
  }
  if (col.kind === "month") return <input type="month" value={value} onChange={(e) => onChange(e.target.value)} className="field min-w-36 font-normal" aria-label={col.label} />;
  if (col.kind === "date") return <input type="date" value={value} onChange={(e) => onChange(e.target.value)} className="field min-w-36 font-normal" aria-label={col.label} />;
  if (col.kind === "choice") {
    const opts = col.options ?? [];
    const shown = offersOther(opts) ? choiceOf(value) : (closestOption(value, opts) ?? value);
    return (
      <>
        <select value={shown} onChange={(e) => onChange(e.target.value === "Other" ? withOther("") : e.target.value)} className="field min-w-36 font-normal" aria-label={col.label}>
          <option value="">Select…</option>
          {value && !opts.includes(shown) && <option value={value}>{value}</option>}
          {opts.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        {offersOther(opts) && <OtherInput value={value} onChange={onChange} label={col.label} />}
      </>
    );
  }
  const numeric = col.kind === "amount" || col.kind === "percent" || col.kind === "years" || col.kind === "number";
  if (!numeric) return <div className="min-w-36"><GrowText value={value} onChange={onChange} placeholder={col.ph} /></div>;
  return (
    <input value={value} onChange={(e) => onChange(e.target.value)}
      onBlur={col.kind === "amount" ? () => { const v = parseAmountShorthand(value); if (v !== null && String(v) !== value.trim()) onChange(String(v)); } : undefined}
      inputMode={col.kind !== "amount" ? "decimal" : undefined} maxLength={200}
      aria-label={col.label} className="field min-w-28 font-normal" />
  );
}

/** A table of repeat items (loans, co-applicants…): rows and columns can both be added. */
function TableEditor({ t, data: saved, setData }: { t: TableDef; data: QData; setData: (d: QData) => void }) {
  const [newCol, setNewCol] = useState("");
  // Section 8 is built from section 7's Rented and Vacant properties, so it is always read through syncRent.
  const data = t.id === "rent" ? syncRent(saved) : saved;
  const rows = rowsOf(t, data);
  const propRows = data.tables.props?.rows ?? [];
  // A column drops out when no row needs it (for example salary boxes once every co-applicant is a business owner).
  const cols = colsOf(t, data).filter((c) => rows.some((r) => cellApplies(t.id, c.key, r)));
  const store = (nextRows: Record<string, string>[], nextCols = data.tables[t.id]?.cols ?? []) => {
    const next = { ...data, tables: { ...data.tables, [t.id]: { cols: nextCols, rows: t.id === "props" ? withPropIds(nextRows) : nextRows } } };
    setData(t.id === "props" ? syncRent(next) : next);
  };
  const setCell = (i: number, key: string, v: string) => store(rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  const addCol = () => {
    const label = newCol.replace(/\s+/g, " ").trim();
    if (label.length < 2) return;
    store(rows, [...(data.tables[t.id]?.cols ?? []), { key: `c_${Date.now().toString(36)}`, label: label.slice(0, 50) }]);
    setNewCol("");
  };
  const hasTotals = Boolean(t.totals?.length);
  return (
    <div className="mt-3 space-y-2">
      <h4 className="text-[12px] font-bold text-navy">{t.title}</h4>
      <div className="overflow-x-auto rounded-md border border-line">
        <table className="w-full text-[12px]">
          <thead className="bg-bg-light text-left text-muted">
            <tr>
              <th className="px-2 py-2 font-semibold">{t.id === "itr" ? "Year" : "No."}</th>
              {cols.map((c) => (
                <th key={c.key} className="min-w-32 px-2 py-2 align-bottom font-semibold">
                  <span className="flex items-start justify-between gap-1">
                    {c.label}
                    {c.key.startsWith("c_") && (
                      <button type="button" aria-label={`Remove column ${c.label}`} title="Remove this column" className="text-muted hover:text-red-700"
                        onClick={() => store(rows.map(({ [c.key]: _gone, ...r }) => r), (data.tables[t.id]?.cols ?? []).filter((x) => x.key !== c.key))}>
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </span>
                </th>
              ))}
              {t.id === "itr" && <><th className="px-2 py-2 font-semibold">Net profit % (auto)</th><th className="px-2 py-2 font-semibold">Turnover growth % (auto)</th></>}
              {t.id === "loans" && <><th className="px-2 py-2 font-semibold">Tenure completed (months, auto)</th><th className="px-2 py-2 font-semibold">Remaining tenure (months, auto)</th></>}
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-line/70 align-top">
                <td className="px-2 py-1.5 text-muted">{t.rowName(i)}</td>
                {cols.map((c) => {
                  const src = t.id === "rent" && r.link ? propRows.find((p) => p._id === r.link) : undefined;
                  if (src && (c.key === "type" || c.key === "status")) {
                    return (
                      <td key={c.key} className="px-2 py-1.5">
                        <span className="block text-[12px] font-semibold text-navy">{c.key === "type" ? propertyLine(src) || "Property from section 7" : "Already owned"}</span>
                        {c.key === "type" && <span className="mt-0.5 inline-block rounded bg-bg-light px-1.5 py-0.5 text-[10px] font-semibold text-muted">From section 7 · {choiceOf(src.occ)}</span>}
                      </td>
                    );
                  }
                  return <td key={c.key} className="px-1 py-1">{cellApplies(t.id, c.key, r) ? <Cell col={c} value={r[c.key] ?? ""} onChange={(v) => setCell(i, c.key, v)} listId={`${t.id}-${c.key}`} /> : <span className="block px-3 text-muted/50">—</span>}</td>;
                })}
                {t.id === "itr" && (
                  <>
                    <td className="px-2 py-1.5 text-muted">{pct(num(r.np), num(r.to))}</td>
                    <td className="px-2 py-1.5 text-muted">{i < rows.length - 1 && num(rows[i + 1]!.to) > 0 && num(r.to) > 0 ? `${((num(r.to) / num(rows[i + 1]!.to) - 1) * 100).toFixed(1)}%` : ""}</td>
                  </>
                )}
                {t.id === "loans" && (() => { const lt = loanTimes(r.start, r.months); return <><td className="px-2 py-1.5 text-muted">{lt.ran}</td><td className="px-2 py-1.5 text-muted">{lt.left}</td></>; })()}
                <td className="px-1 py-1">
                  {t.id === "rent" && r.link ? (
                    <span className="text-[10px] text-muted" title="Change or remove the property in section 7">linked</span>
                  ) : rows.length > 1 && (
                    <button type="button" aria-label="Remove this row" title="Remove this row" className="text-muted hover:text-red-700" onClick={() => store(rows.filter((_, j) => j !== i))}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {hasTotals && (
              <tr className="border-t border-line bg-bg-light font-semibold text-navy">
                <td className="px-2 py-1.5">Total</td>
                {cols.map((c) => <td key={c.key} className="px-2 py-1.5">{t.totals!.some((x) => x.col === c.key) ? inr(totalOf(t, data, c.key)) : ""}</td>)}
                {t.id === "loans" && <><td /><td /></>}
                <td />
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {t.id === "rent" && <p className="text-[11px] text-muted">A property marked Rented or Vacant in section 7 appears here by itself: only its rent is typed. For a Vacant property leave the rent blank. Add a row only for a property that is not listed in section 7.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost" onClick={() => store([...rows, {}])}><Plus className="h-4 w-4" /> Add a row</button>
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
        <input className="field min-w-0 flex-1 sm:w-52 sm:flex-none" placeholder="New column name" aria-label="New column name" maxLength={50} value={newCol} onChange={(e) => setNewCol(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCol(); } }} />
        <button type="button" className="btn-ghost shrink-0 whitespace-nowrap" disabled={newCol.trim().length < 2} onClick={addCol}><Plus className="h-4 w-4" /> Add a column</button>
        </div>
      </div>
    </div>
  );
}

/**
 * What the customer tells you on a call, laid out like the GCS customer questionnaire: 12 segments in order, each opening on its own,
 * the right sub-segment appearing from the answers, and tables (ITR, co-applicants, properties, rent, loans) that take more rows and columns.
 */
export function LeadQuestionnaire({ leadId }: { leadId: string }) {
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["lead-questionnaire", leadId], queryFn: () => api<Resp>(`/leads/${leadId}/questionnaire`) });
  const [data, setDataState] = useState<QData>({ v: {}, tables: {} });
  const [dirty, setDirty] = useState(false);
  const [open, setOpen] = useState<number | null>(1);
  const [panelOpen, setPanelOpen] = useState(true);
  const refs = useRef<Record<number, HTMLElement | null>>({});

  useEffect(() => {
    if (q.data && !dirty) setDataState(q.data.data);
  }, [q.data, dirty]);

  const save = useMutation({
    mutationFn: () => api<{ data: QData }>(`/leads/${leadId}/questionnaire`, { method: "PUT", body: JSON.stringify({ data }) }),
    onSuccess: (r) => {
      queryClient.setQueryData<Resp>(["lead-questionnaire", leadId], (old) => (old ? { ...old, data: r.data } : old));
      setDirty(false);
    },
  });

  const services = useQuery({ queryKey: ["ca-legal-services"], queryFn: () => api<{ division: string; title: string }[]>("/leads/ca-legal-services"), staleTime: 600_000 });
  const seed = useMemo(() => seedFor(q.data?.lead, PRODUCTS), [q.data]);
  const values = { ...seed, ...data.v };
  const segments = SEGMENTS.filter((s) => segmentApplies(s, values));
  const setData = (d: QData) => { setDataState(d); setDirty(true); };
  const setValue = (no: string, v: string) => {
    const next = { ...data.v, [no]: v };
    // A proprietor's business is a proprietorship: pre-fill it once, and leave every other option open.
    if (no === "1.5" && v === "Proprietor" && !(data.v["4B.2"] ?? "").trim()) next["4B.2"] = "Proprietorship";
    setData({ ...data, v: next });
  };

  if (!q.data) return null;

  const totals = segments.map((s) => progress(s, data, seed));
  const done = totals.reduce((a, t) => a + t.done, 0);
  const all = totals.reduce((a, t) => a + t.total, 0);

  const goNext = (no: number) => {
    if (missingSpecify()) return;
    const next = segments.find((s) => s.no > no);
    if (dirty) save.mutate();
    setOpen(next ? next.no : null);
    if (next) setTimeout(() => refs.current[next.no]?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const renderQuestions = (seg: SegDef, qs: QDef[]) =>
    qs.filter((x) => x.type !== "table" && questionShows(x, values)).map((x) => (
      <label key={x.no} className={clsx("grid content-start gap-1 text-[12px] font-semibold text-navy", x.no === "2.0b" && "sm:col-span-2")}>
        <span><span className="mr-1.5 font-normal text-muted">{shownNo(x.no)}</span>{x.label}</span>
        {x.no === "2.0b" ? (
          // what the customer wants can run long: a large box that can be dragged taller still
          <textarea value={values[x.no] ?? ""} onChange={(e) => setValue(x.no, e.target.value)} rows={9} maxLength={4000} placeholder={`for example ${x.eg}`} className="field min-h-52 resize-y text-[14px] leading-relaxed font-normal" />
        ) : <Answer q={x.no === "2.0a" ? { ...x, options: [...(serviceKind(values) === "CIBIL" ? CIBIL_SERVICES : (services.data ?? []).filter((s) => s.division === serviceKind(values)).map((s) => s.title)), "Other"] } : x} value={values[x.no] ?? ""} onChange={(v) => setValue(x.no, v)} auto={autoValue(x.no, data)} />}
      </label>
    ));

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => setPanelOpen((o) => !o)} className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left" aria-expanded={panelOpen}>
          <span>
            <span className="block text-sm font-bold text-navy">Customer questionnaire</span>
            <span className="block text-[12px] text-muted">{done} of {all} answered. What the customer already told us on the website or WhatsApp is filled in. Open a segment, fill it while you talk, then go to the next.</span>
          </span>
          <ChevronDown className={clsx("h-4 w-4 shrink-0 text-muted transition", panelOpen && "rotate-180")} />
        </button>
        <button type="button" className="btn-primary" disabled={!dirty || save.isPending} onClick={() => { if (!missingSpecify()) save.mutate(); }}>
          {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {dirty ? "Save answers" : "Saved"}
        </button>
      </div>
      {save.isError && <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(save.error as Error).message}</p>}

      {panelOpen && (
        <div className="mt-4 space-y-2">
          {segments.map((seg, idx) => {
            const p = totals[idx]!;
            const isOpen = open === seg.no;
            const complete = p.total > 0 && p.done === p.total;
            const tables = TABLES.filter((t) => t.segment === seg.no && tableShows(t, values, data));
            const subsShown = seg.subs.filter((s) => subApplies(s.id, values));
            return (
              <div key={seg.no} ref={(el) => { refs.current[seg.no] = el; }} className={clsx("scroll-mt-20 rounded-lg border", isOpen ? "border-navy/40" : "border-line")}>
                <button type="button" onClick={() => setOpen(isOpen ? null : seg.no)} aria-expanded={isOpen} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                  <span className={clsx("grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold", complete ? "bg-green-100 text-green-700" : "bg-bg-light text-navy")}>
                    {complete ? <Check className="h-3.5 w-3.5" /> : seg.no}
                  </span>
                  <span className="min-w-0 flex-1 text-[13px] font-bold text-navy">{segmentTitle(seg, values)}</span>
                  <span className="text-[12px] text-muted">{p.done} of {p.total}</span>
                  <ChevronDown className={clsx("h-4 w-4 shrink-0 text-muted transition", isOpen && "rotate-180")} />
                </button>
                {isOpen && (
                  <div className="border-t border-line px-4 py-4">
                    {seg.no === 4 && !values["1.5"] && <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-[12px] text-amber-800">Choose what the customer does (question 1.5) and the right questions show here.</p>}
                    {seg.no === 3 && !values["3.1"] && null}
                    <div className="grid gap-3 sm:grid-cols-2">
                      {renderQuestions(seg, seg.qs.filter((x) => !x.sub))}
                      {subsShown.map((s) => (
                        <Fragment key={s.id}>
                          {seg.no !== 12 && <h3 className="border-b border-line pb-1 text-[11px] font-bold tracking-wide text-muted uppercase sm:col-span-2 [&:not(:first-child)]:mt-2">{s.id}. {s.title}</h3>}
                          {renderQuestions(seg, seg.qs.filter((x) => x.sub === s.id))}
                        </Fragment>
                      ))}
                    </div>
                    {seg.qs.some((x) => x.type === "table") && questionShows(seg.qs.find((x) => x.type === "table")!, values) && (
                      <TableEditor t={TABLES.find((t) => t.id === "itr")!} data={data} setData={setData} />
                    )}
                    {tables.filter((t) => t.gate).map((t) => <TableEditor key={t.id} t={t} data={data} setData={setData} />)}
                    <div className="mt-4 flex justify-end">
                      <button type="button" className="btn-primary" onClick={() => goNext(seg.no)}>
                        {segments.some((s) => s.no > seg.no) ? "Save and go to the next segment" : "Save and finish"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
