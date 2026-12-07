import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { api } from "../lib/api";
import { formatAmount, formatDate } from "../lib/format";
import { Modal } from "./modal";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

type Doc = {
  id: string; month: number; year: number; status: string; paidAt: string | null; note: string | null;
  employee: { name: string; designation: string | null; employeeCode: string | null; joinedAt: string | null };
  company: { name: string; address: string; pan: string };
  lines?: { label: string; kind: string; mode: string; value: number; amount: number }[]; baseSalary: number; incentives: number; lossOfPay: number; otherDeductions: number; netPay: number;
  payableDays: number | null; unpaidDays: number | null; words: string;
};

/** One month's payslip as a printable document. */
export function PayslipView({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ["payslip", id], queryFn: () => api<Doc>(`/payroll/payslip/${id}`) });
  const d = q.data;
  if (!d) return <Modal title="Payslip" onClose={onClose} maxWidth="max-w-2xl"><p className="text-sm text-muted">{q.isError ? (q.error as Error).message : "Loading…"}</p></Modal>;
  const earn: [string, number][] = [["Monthly salary", d.baseSalary], ...(d.incentives > 0 ? [["Incentive", d.incentives] as [string, number]] : [])];
  for (const l of d.lines ?? []) if (l.kind === "EARNING") earn.push([l.mode === "PERCENT" ? `${l.label} (${l.value}%)` : l.label, l.amount]);
  const cut: [string, number][] = [...(d.lossOfPay > 0 ? [["Attendance cut", d.lossOfPay] as [string, number]] : []), ...(d.otherDeductions > 0 ? [["Other deductions", d.otherDeductions] as [string, number]] : [])];
  for (const l of d.lines ?? []) if (l.kind === "DEDUCTION") cut.push([l.mode === "PERCENT" ? `${l.label} (${l.value}%)` : l.label, l.amount]);
  const totalEarn = earn.reduce((a, [, v]) => a + v, 0);
  const totalCut = cut.reduce((a, [, v]) => a + v, 0);
  return (
    <Modal title={`Payslip — ${MONTHS[d.month - 1]} ${d.year}`} subtitle={d.employee.name} onClose={onClose} maxWidth="max-w-2xl">
      <div className="mb-3 print:hidden"><button className="btn-ghost" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print / PDF</button></div>
      <div className="print-area rounded-lg border border-line bg-white p-5 text-[13px] text-navy">
        <div className="border-b-2 border-gold pb-3 text-center">
          <img src={`${import.meta.env.BASE_URL}brand/gcs-logo.png`} alt={d.company.name} className="mx-auto h-16 w-auto object-contain" />
          <p className="text-base font-extrabold">{d.company.name}</p>
          {d.company.address && <p className="text-[12px] text-muted">{d.company.address}</p>}
          <p className="mt-2 text-[13px] font-bold tracking-wide uppercase">Payslip for {MONTHS[d.month - 1]} {d.year}</p>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 py-3 text-[12px]">
          <p><span className="text-muted">Name: </span><b>{d.employee.name}</b></p>
          <p><span className="text-muted">Designation: </span>{d.employee.designation ?? "—"}</p>
          <p><span className="text-muted">Employee code: </span>{d.employee.employeeCode ?? "—"}</p>
          <p><span className="text-muted">Joined: </span>{d.employee.joinedAt ? formatDate(d.employee.joinedAt) : "—"}</p>
          <p><span className="text-muted">Days paid: </span>{d.payableDays ?? "—"}</p>
          <p><span className="text-muted">Days not paid: </span>{d.unpaidDays ?? 0}</p>
        </div>
        <div className="grid grid-cols-2 gap-4">
          {([["Earnings", earn, totalEarn], ["Deductions", cut, totalCut]] as [string, [string, number][], number][]).map(([title, lines, total]) => (
            <div key={title} className="rounded-md border border-line">
              <p className="border-b border-line bg-bg-light/60 px-3 py-1.5 text-[11px] font-bold tracking-wide uppercase">{title}</p>
              {lines.length ? lines.map(([k, v]) => <p key={k} className="flex justify-between px-3 py-1.5"><span>{k}</span><span>{formatAmount(v)}</span></p>) : <p className="px-3 py-1.5 text-muted">None</p>}
              <p className="flex justify-between border-t border-line px-3 py-1.5 font-bold"><span>Total</span><span>{formatAmount(total)}</span></p>
            </div>
          ))}
        </div>
        <div className="mt-4 rounded-md bg-bg-light/70 px-3 py-2.5">
          <p className="flex justify-between text-base font-extrabold"><span>Net pay</span><span>{formatAmount(d.netPay)}</span></p>
          <p className="text-[12px] text-muted">{d.words}</p>
        </div>
        <p className="mt-3 text-[12px] text-muted">{d.status === "PAID" ? `Paid${d.paidAt ? ` on ${formatDate(d.paidAt)}` : ""}.` : "Not paid yet — a draft."}{d.note ? ` ${d.note}` : ""}</p>
        <p className="mt-4 text-[11px] text-muted">This is a computer-generated payslip and needs no signature.</p>
      </div>
    </Modal>
  );
}
