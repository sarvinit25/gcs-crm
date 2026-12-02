import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, UserCheck } from "lucide-react";
import clsx from "clsx";
import { api } from "../lib/api";
import { formatAmount } from "../lib/format";
import { useAuth } from "../lib/auth";
import { PageHeader } from "../components/app-shell";
import { PunchCard } from "../components/punch-card";
import { MonthPicker } from "../components/date-picker";
import { LeavePanel } from "../components/leave-panel";
import { nowParts, todayIST } from "../lib/date";
import { AttendanceGrid, type MonthData, type Status } from "../components/attendance-grid";

type PayrollRow = {
  id: string;
  name: string;
  designation: string | null;
  payroll: {
    id: string;
    baseSalary: string;
    incentives: string;
    deductions: string;
    netPay: string;
    status: "PENDING" | "PARTIAL" | "PAID";
  } | null;
};

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function AttendancePage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const now = nowParts();
  const [month, setMonth] = useState(now.month);
  const [year, setYear] = useState(now.year);
  const [tab, setTab] = useState<"attendance" | "leave" | "payroll">(user?.role === "ADMIN" || user?.role === "MANAGER" ? "attendance" : "leave");

  const isAdmin = user?.role === "ADMIN";
  // Admin and Manager see the grid; everyone can ask for leave; only the Super Admin sees payroll and decides on leave.
  const canGrid = user?.role === "ADMIN" || user?.role === "MANAGER";
  const activeTab = canGrid || tab === "leave" ? tab : "leave";
  const pending = useQuery({ queryKey: ["leave-count"], queryFn: () => api<{ pending: number }>("/attendance/leave-requests/count"), enabled: isAdmin, refetchInterval: 60_000 });
  const period = `month=${month}&year=${year}`;

  const attendance = useQuery({
    queryKey: ["attendance", month, year],
    queryFn: () => api<MonthData>(`/attendance?${period}`),
    enabled: activeTab === "attendance" && canGrid,
  });

  const payroll = useQuery({
    queryKey: ["payroll", month, year],
    queryFn: () => api<PayrollRow[]>(`/payroll?${period}`),
    enabled: activeTab === "payroll" && isAdmin,
  });

  const mark = useMutation({
    mutationFn: (body: { userId: string; date: string; status: Status; note?: string }) =>
      api("/attendance", { method: "PUT", body: JSON.stringify(body) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["attendance"] }),
  });

  const bulkPresent = useMutation({
    mutationFn: (body: { date: string; status: Status }) =>
      api("/attendance/bulk", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["attendance"] }),
  });

  const savePayroll = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api("/payroll", { method: "PUT", body: JSON.stringify({ ...body, month, year }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["payroll"] }),
  });

  const setPaid = useMutation({
    mutationFn: (id: string) =>
      api(`/payroll/${id}/status`, { method: "PATCH", body: JSON.stringify({ status: "PAID" }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["payroll"] }),
  });

  const error = [mark, bulkPresent, savePayroll, setPaid].find((m) => m.isError)?.error;
  // Every year since the firm was founded, through next year — so old months stay reachable.
  const firstYear = Math.min(attendance.data?.firstYear ?? now.year - 1, year);

  return (
    <>
      <PageHeader
        title={isAdmin ? "Attendance, Leave & Payroll" : canGrid ? "Attendance & Leave" : "Leave"}
        subtitle={activeTab === "leave" ? "Ask for leave and follow your requests" : `${MONTHS[month - 1]} ${year}`}
        actions={
          activeTab === "attendance" && (
            <button
              onClick={() => bulkPresent.mutate({ date: todayIST(), status: "PRESENT" })}
              disabled={bulkPresent.isPending}
              className="btn-primary"
            >
              {bulkPresent.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserCheck className="h-4 w-4" />
              )}
              Mark all present today
            </button>
          )
        }
      />

      <div className="px-6 py-5">
        <div className="mb-4">
          <PunchCard />
        </div>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {activeTab !== "leave" && (
          <MonthPicker
            month={month}
            year={year}
            minYear={firstYear}
            maxYear={now.year + 1}
            onChange={(m, y) => {
              setMonth(m);
              setYear(y);
            }}
          />
          )}

          <div className="ml-auto flex gap-1 rounded-md border border-line bg-white p-1">
            {([...(canGrid ? (["attendance"] as const) : []), "leave", ...(isAdmin ? (["payroll"] as const) : [])] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={clsx(
                  "rounded px-3 py-1.5 text-[13px] font-semibold capitalize transition",
                  activeTab === t ? "bg-navy text-white" : "text-muted hover:text-navy",
                )}
              >
                {t}
                {t === "leave" && isAdmin && (pending.data?.pending ?? 0) > 0 ? (
                  <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 text-[11px] font-bold text-white">{pending.data!.pending}</span>
                ) : null}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">
            {(error as Error).message}
          </p>
        )}

        {activeTab === "leave" ? (
          <LeavePanel isAdmin={isAdmin} />
        ) : activeTab === "attendance" ? (
          attendance.isPending ? (
            <div className="card flex items-center justify-center gap-2 py-16 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : attendance.data ? (
            <AttendanceGrid
              data={attendance.data}
              busy={mark.isPending || bulkPresent.isPending}
              onMark={(body) => mark.mutate(body)}
              onBulk={(body) => bulkPresent.mutate(body)}
            />
          ) : null
        ) : (
          <div className="card overflow-x-auto">
            {payroll.isPending ? (
              <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading…
              </div>
            ) : (
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-line bg-bg-light/60 text-[11px] tracking-wide text-muted uppercase">
                  <tr>
                    <th className="px-4 py-2.5 font-bold">Staff</th>
                    <th className="px-4 py-2.5 font-bold">Base</th>
                    <th className="px-4 py-2.5 font-bold">Incentives</th>
                    <th className="px-4 py-2.5 font-bold">Deductions</th>
                    <th className="px-4 py-2.5 font-bold">Net</th>
                    <th className="px-4 py-2.5 font-bold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {payroll.data?.map((row) => (
                    <tr key={row.id} className="border-b border-line/70 last:border-0">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-navy">{row.name}</p>
                        <p className="text-[12px] text-muted">{row.designation ?? "—"}</p>
                      </td>
                      <td colSpan={4} className="px-4 py-3">
                        <form
                          // Keyed on the saved record so the uncontrolled inputs
                          // re-mount with fresh values after a save, rather than
                          // keeping whatever was last typed.
                          key={row.payroll?.id ?? "new"}
                          onSubmit={(e) => {
                            e.preventDefault();
                            const f = new FormData(e.currentTarget);
                            savePayroll.mutate({
                              userId: row.id,
                              baseSalary: Number(f.get("baseSalary")),
                              incentives: Number(f.get("incentives") || 0),
                              deductions: Number(f.get("deductions") || 0),
                            });
                          }}
                          className="flex flex-wrap items-center gap-2"
                        >
                          <input
                            name="baseSalary"
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            required
                            defaultValue={row.payroll?.baseSalary ?? ""}
                            placeholder="Base"
                            className="field w-28"
                          />
                          <input
                            name="incentives"
                            type="number"
                            min={0}
                            defaultValue={row.payroll?.incentives ?? ""}
                            placeholder="Incentives"
                            className="field w-28"
                          />
                          <input
                            name="deductions"
                            type="number"
                            min={0}
                            defaultValue={row.payroll?.deductions ?? ""}
                            placeholder="Deductions"
                            className="field w-28"
                          />
                          <span className="w-28 font-bold text-navy">
                            {row.payroll ? formatAmount(row.payroll.netPay) : "—"}
                          </span>
                          <button type="submit" className="btn-ghost">
                            Save
                          </button>
                        </form>
                      </td>
                      <td className="px-4 py-3">
                        {row.payroll?.status === "PAID" ? (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                            Paid
                          </span>
                        ) : row.payroll ? (
                          <button
                            onClick={() => setPaid.mutate(row.payroll!.id)}
                            className="text-[12px] font-semibold text-navy hover:text-gold-dark"
                          >
                            Mark paid
                          </button>
                        ) : (
                          <span className="text-[12px] text-muted">Not set</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </>
  );
}
