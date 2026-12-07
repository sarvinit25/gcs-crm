import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Download, Loader2, RefreshCw } from "lucide-react";
import clsx from "clsx";
import { api } from "../lib/api";
import { formatAmount } from "../lib/format";
import { PayslipView } from "./payslip-view";

type Figures = { daysInMonth: number; present: number; halfDays: number; leave: number; paidLeave: number; unpaidLeave: number; holidays: number; absent: number; unmarked: number; unpaidDays: number; payableDays: number; perDay: number; lossOfPay: number };
export type SlipLine = { label: string; kind: "EARNING" | "DEDUCTION"; mode: "AMOUNT" | "PERCENT"; value: number; amount?: number };
type Slip = { lines?: SlipLine[]; id: string; payableDays: number | null; baseSalary: number; incentives: number; deductions: number; lossOfPay: number; otherDeductions: number; netPay: number; status: "PENDING" | "CLAIMED" | "PARTIAL" | "PAID"; note: string | null };
type Row = { stale?: boolean; id: string; name: string; designation: string | null; monthlySalary: number | null; commissionShare?: number; figures: Figures | null; payroll: Slip | null };
type Data = { rows: Row[]; monthOver: boolean; totals: { salaries: number; net: number; paid: number; withoutSalary: number; unmarkedDays: number } };
export type Payslip = { lines?: SlipLine[]; id: string; month: number; year: number; baseSalary: number; incentives: number; lossOfPay: number; otherDeductions: number; netPay: number; payableDays: number | null; unpaidDays: number | null; paidAt: string | null; note: string | null };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const days = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function Tile({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className={clsx("rounded-xl px-4 py-3 ring-1 ring-line", tone ?? "bg-white")}>
      <p className="text-xl font-bold text-navy">{value}</p>
      <p className="text-[11px] font-bold tracking-wide text-muted uppercase">{label}</p>
    </div>
  );
}

/** Set (or change) one person's fixed monthly salary. */
function SalaryCell({ row, onSaved }: { row: Row; onSaved: () => void }) {
  const [value, setValue] = useState(row.monthlySalary == null ? "" : String(row.monthlySalary));
  const save = useMutation({
    mutationFn: () => api("/payroll/salary", { method: "PUT", body: JSON.stringify({ userId: row.id, monthlySalary: value.trim() === "" ? null : Number(value) }) }),
    onSuccess: onSaved,
  });
  const changed = value !== (row.monthlySalary == null ? "" : String(row.monthlySalary));
  return (
    <div className="flex items-center gap-1.5">
      <input type="number" inputMode="numeric" min={0} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Monthly salary" aria-label={`Monthly salary of ${row.name}`} className="field w-32" />
      {changed && (
        <button onClick={() => save.mutate()} disabled={save.isPending || (value.trim() !== "" && !(Number(value) >= 0))} className="btn-ghost">
          {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Set"}
        </button>
      )}
    </div>
  );
}

/** Incentives, other deductions and a note for one person's month; the pay cut itself comes from attendance. */
function AdjustForm({ row, month, year, locked, onSaved, onSlip }: { row: Row; month: number; year: number; locked: boolean; onSaved: () => void; onSlip: () => void }) {
  const p = row.payroll;
  const [incentives, setIncentives] = useState(p ? String(p.incentives || "") : "");
  const [other, setOther] = useState(p ? String(p.otherDeductions || "") : "");
  const [note, setNote] = useState(p?.note ?? "");
  const [lines, setLines] = useState<SlipLine[]>(p?.lines ?? []);
  const [showLines, setShowLines] = useState((p?.lines?.length ?? 0) > 0);
  const setLine = (i: number, patch: Partial<SlipLine>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const save = useMutation({
    mutationFn: () => api("/payroll", { method: "PUT", body: JSON.stringify({ userId: row.id, month, year, incentives: Number(incentives || 0), otherDeductions: Number(other || 0), note, lines: lines.filter((l) => l.label.trim() && l.value > 0).map(({ amount: _a, ...l }) => ({ ...l, label: l.label.trim() })) }) }),
    onSuccess: onSaved,
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
      className="flex flex-wrap items-center gap-1.5"
    >
      <input type="number" min={0} value={incentives} onChange={(e) => setIncentives(e.target.value)} disabled={locked} placeholder="Incentive" aria-label="Incentive" className="field w-24" />
      {!locked && !!row.commissionShare && Number(incentives || 0) !== row.commissionShare && (
        <button type="button" className="text-[11px] font-semibold text-navy underline" title="Their share of commission on files disbursed this month" onClick={() => setIncentives(String(row.commissionShare))}>
          Commission share {formatAmount(row.commissionShare)} — use
        </button>
      )}
      <input type="number" min={0} value={other} onChange={(e) => setOther(e.target.value)} disabled={locked} placeholder="Other cut" aria-label="Other deduction" className="field w-24" />
      <input value={note} onChange={(e) => setNote(e.target.value)} disabled={locked} maxLength={300} placeholder="Note" aria-label="Note" className="field w-32" />
      <button type="button" className="text-[11px] font-semibold text-navy underline" onClick={() => setShowLines(!showLines)}>{showLines ? "Hide extra lines" : lines.length ? `Extra lines (${lines.length})` : "Add PF / other lines"}</button>
      {showLines && (
        <div className="w-full space-y-1 rounded-md border border-line bg-bg-light/50 p-2">
          {lines.map((l, i) => (
            <div key={i} className="flex flex-wrap items-center gap-1">
              <input value={l.label} onChange={(e) => setLine(i, { label: e.target.value })} disabled={locked} placeholder="Name, e.g. PF" aria-label="Line name" className="field w-32" />
              <select value={l.kind} onChange={(e) => setLine(i, { kind: e.target.value as SlipLine["kind"] })} disabled={locked} aria-label="Add or cut" className="field w-24"><option value="EARNING">Add</option><option value="DEDUCTION">Cut</option></select>
              <select value={l.mode} onChange={(e) => setLine(i, { mode: e.target.value as SlipLine["mode"] })} disabled={locked} aria-label="Amount or percentage" className="field w-28"><option value="AMOUNT">₹ amount</option><option value="PERCENT">% of salary</option></select>
              <input type="number" min={0} step="any" value={l.value || ""} onChange={(e) => setLine(i, { value: Number(e.target.value) })} disabled={locked} aria-label="Value" className="field w-20" />
              {l.mode === "PERCENT" && l.value > 0 && row.monthlySalary != null && <span className="text-[11px] text-muted">= {formatAmount((row.monthlySalary * l.value) / 100)}</span>}
              {!locked && <button type="button" className="text-[12px] text-red-700" onClick={() => setLines(lines.filter((_, j) => j !== i))}>Remove</button>}
            </div>
          ))}
          {!locked && <button type="button" className="text-[12px] font-semibold text-navy" onClick={() => setLines([...lines, { label: "", kind: "DEDUCTION", mode: "PERCENT", value: 0 }])}>+ Add a line</button>}
          <p className="text-[11px] text-muted">Press Update to save. A percentage is taken on the monthly salary.</p>
        </div>
      )}
      {!locked && (
        <button type="submit" disabled={save.isPending || !row.monthlySalary} className="btn-ghost" title={row.monthlySalary ? undefined : "Set the monthly salary first"}>
          {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : p ? "Update" : "Work out"}
        </button>
      )}
      {p && <button type="button" className="btn-ghost" onClick={onSlip}>Payslip</button>}
      {save.isError && <span className="w-full text-[12px] text-red-700">{(save.error as Error).message}</span>}
    </form>
  );
}

export function PayrollPanel({ month, year }: { month: number; year: number }) {
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["payroll", month, year], queryFn: () => api<Data>(`/payroll?month=${month}&year=${year}`) });
  const [slip, setSlip] = useState<string | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["payroll"] });
  const generate = useMutation({ mutationFn: () => api<{ done: number; skipped: number }>("/payroll/generate", { method: "POST", body: JSON.stringify({ month, year }) }), onSuccess: refresh });
  const status = useMutation({ mutationFn: (v: { id: string; status: "PAID" | "PENDING" }) => api(`/payroll/${v.id}/status`, { method: "PATCH", body: JSON.stringify({ status: v.status }) }), onSuccess: refresh });

  if (q.isPending) return <div className="card flex items-center justify-center gap-2 py-16 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>;
  if (!q.data) return null;
  const { rows, totals } = q.data;

  const exportCsv = () => {
    const head = ["Name", "Designation", "Monthly salary", "Days paid", "Days cut", "Attendance cut", "Incentive", "Other cut", "Net pay", "Status"];
    const body = rows.map((r) => [r.name, r.designation ?? "", r.monthlySalary ?? "", r.payroll?.payableDays ?? r.figures?.payableDays ?? "", r.figures?.unpaidDays ?? "", r.payroll?.lossOfPay ?? "", r.payroll?.incentives ?? "", r.payroll?.otherDeductions ?? "", r.payroll?.netPay ?? "", r.payroll ? (r.payroll.status === "PAID" ? "Paid" : "Draft") : "Not worked out"]);
    const csv = [head, ...body].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `payroll-${year}-${String(month).padStart(2, "0")}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const err = [generate, status].find((m) => m.isError)?.error as Error | undefined;

  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Tile label="Monthly salaries" value={formatAmount(totals.salaries)} />
        <Tile label={q.data.monthOver ? "Net payable this month" : "Net payable (running estimate)"} value={formatAmount(totals.net)} />
        <Tile label="Paid out" value={formatAmount(totals.paid)} tone="bg-emerald-50" />
        <Tile label="Still to pay" value={formatAmount(totals.net - totals.paid)} tone="bg-amber-50" />
      </div>

      {!q.data.monthOver && (
        <p className="mb-4 rounded-md bg-sky-50 px-3 py-2 text-[13px] text-sky-800">
          {MONTHS[month - 1]} {year} is still running, so these figures are a running estimate: days not yet come are counted as paid, and change as attendance is marked. Mark salaries paid only after the last day of the month.
        </p>
      )}
      {(totals.withoutSalary > 0 || totals.unmarkedDays > 0) && (
        <p className="mb-4 flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-[13px] text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {totals.withoutSalary > 0 && `${totals.withoutSalary} ${totals.withoutSalary === 1 ? "person has" : "people have"} no monthly salary set yet. `}
            {totals.unmarkedDays > 0 && `${days(totals.unmarkedDays)} past working ${totals.unmarkedDays === 1 ? "day is" : "days are"} not marked in Attendance and ${totals.unmarkedDays === 1 ? "is" : "are"} cut like an absence. Mark them first, then work out again.`}
          </span>
        </p>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button onClick={() => generate.mutate()} disabled={generate.isPending} className="btn-primary">
          {generate.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Work out everyone from attendance
        </button>
        <button onClick={exportCsv} className="btn-ghost"><Download className="h-4 w-4" /> Download CSV</button>
        {generate.data && <span className="text-[12px] text-muted">{generate.data.done} worked out{generate.data.skipped ? `, ${generate.data.skipped} skipped (already paid or no salary)` : ""}.</span>}
      </div>
      {err && <p className="mb-3 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{err.message}</p>}

      <div className="card overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-line bg-bg-light/60 text-[11px] tracking-wide text-muted uppercase">
            <tr>
              <th className="px-4 py-2.5 font-bold">Staff</th>
              <th className="px-4 py-2.5 font-bold">Salary</th>
              <th className="px-4 py-2.5 font-bold">Attendance</th>
              <th className="px-4 py-2.5 font-bold">Cut</th>
              <th className="px-4 py-2.5 font-bold">Adjust</th>
              <th className="px-4 py-2.5 font-bold">Net pay</th>
              <th className="px-4 py-2.5 font-bold">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const paid = r.payroll?.status === "PAID";
              const f = r.figures;
              const net = r.payroll ? r.payroll.netPay : f && r.monthlySalary != null ? r.monthlySalary - f.lossOfPay : null;
              return (
                <tr key={r.id} className="border-b border-line/70 align-top last:border-0">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-navy">{r.name}</p>
                    <p className="text-[12px] text-muted">{r.designation ?? "—"}</p>
                  </td>
                  <td className="px-4 py-3"><SalaryCell key={`${r.id}-${r.monthlySalary}`} row={r} onSaved={refresh} /></td>
                  <td className="px-4 py-3 text-[12px]">
                    {f ? (
                      <>
                        <p className="font-semibold text-navy">{days(f.payableDays)} of {f.daysInMonth} days paid</p>
                        <p className="text-muted">
                          {f.present}P · {f.halfDays}H · {f.leave}L{f.unpaidLeave > 0 && <span className="font-semibold text-red-700"> ({f.unpaidLeave} unpaid)</span>} · {f.absent}A
                          {f.unmarked > 0 && <span className="font-semibold text-amber-700"> · {f.unmarked} unmarked</span>}
                        </p>
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[12px]">
                    {f ? (
                      <>
                        <p className="font-semibold text-navy">{formatAmount(paid && r.payroll ? r.payroll.lossOfPay : f.lossOfPay)}</p>
                        <p className="text-muted">{days(f.unpaidDays)} {f.unpaidDays === 1 ? "day" : "days"} × {formatAmount(f.perDay)}</p>
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3"><AdjustForm key={`${r.id}-${r.payroll?.id}-${r.payroll?.netPay}`} row={r} month={month} year={year} locked={paid} onSaved={refresh} onSlip={() => setSlip(r.payroll!.id)} /></td>
                  <td className="px-4 py-3 font-bold text-navy">{net == null ? "—" : formatAmount(net)}{!r.payroll && net != null && <p className="text-[11px] font-normal text-muted">not saved yet</p>}</td>
                  <td className="px-4 py-3">
                    {paid ? (
                      <div>
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">Paid</span>
                        <button onClick={() => status.mutate({ id: r.payroll!.id, status: "PENDING" })} className="mt-1 block text-[12px] font-semibold text-muted hover:text-navy">Reopen</button>
                      </div>
                    ) : r.payroll ? (
                      <div>
                        <button onClick={() => status.mutate({ id: r.payroll!.id, status: "PAID" })} disabled={status.isPending || !q.data.monthOver || r.stale} title={!q.data.monthOver ? "The month is not over yet" : r.stale ? "Press Update first" : undefined} className="text-[12px] font-semibold text-navy hover:text-gold-dark disabled:text-muted/60">Mark paid</button>
                        {r.stale && <p className="text-[11px] text-amber-700">Out of date — press Update</p>}
                      </div>
                    ) : (
                      <span className="text-[12px] text-muted">Not worked out</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[12px] text-muted">
        Pay for {MONTHS[month - 1]} {year}: salary ÷ days in the month is one day's pay. A day is cut for each absence, half for a half day, and for past working days nobody marked. Sundays and holidays are paid, and so is leave up to the paid leaves allowed in a month (set in the Settings tab); leave beyond that is cut. Add incentives or other deductions on each row. Paid months are locked until reopened.
      </p>
      {slip && <PayslipView id={slip} onClose={() => setSlip(null)} />}
    </div>
  );
}

/** Your own payslips, for anyone signed in. */
export function MyPayslips() {
  const [slip, setSlip] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["my-payslips"], queryFn: () => api<Payslip[]>("/payroll/mine") });
  if (q.isPending) return null;
  return (
    <section className="mt-6">
      <h2 className="mb-2 text-[13px] font-bold tracking-wide text-muted uppercase">My payslips</h2>
      {!q.data?.length ? (
        <p className="card px-4 py-6 text-center text-[13px] text-muted">No payslip yet. It appears here once your salary for the month is paid.</p>
      ) : (
        <div className="card divide-y divide-line/70">
          {q.data.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[13px]">
              <div>
                <p className="font-semibold text-navy">{MONTHS[s.month - 1]} {s.year}</p>
                <p className="text-[12px] text-muted">
                  {s.payableDays != null && `${days(s.payableDays)} days paid · `}Salary {formatAmount(s.baseSalary)}
                  {s.incentives > 0 && ` + incentive ${formatAmount(s.incentives)}`}
                  {s.lossOfPay > 0 && ` − attendance cut ${formatAmount(s.lossOfPay)}`}
                  {s.otherDeductions > 0 && ` − other ${formatAmount(s.otherDeductions)}`}
                  {s.lines?.map((l) => ` ${l.kind === "EARNING" ? "+" : "−"} ${l.label} ${formatAmount(l.amount ?? 0)}`).join("")}
                </p>
                {s.note && <p className="text-[12px] text-muted">{s.note}</p>}
              </div>
              <div className="flex items-center gap-3"><p className="text-base font-bold text-navy">{formatAmount(s.netPay)}</p><button className="btn-ghost" onClick={() => setSlip(s.id)}>View</button></div>
            </div>
          ))}
        </div>
      )}
      {slip && <PayslipView id={slip} onClose={() => setSlip(null)} />}
    </section>
  );
}
