import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, UserCheck } from "lucide-react";
import clsx from "clsx";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { PageHeader } from "../components/app-shell";
import { PunchCard } from "../components/punch-card";
import { MonthPicker } from "../components/date-picker";
import { LeavePanel } from "../components/leave-panel";
import { MyPayslips, PayrollPanel } from "../components/payroll-panel";
import { AttendanceTimings } from "../components/attendance-timings";
import { AttendanceSettings } from "../components/attendance-settings";
import { nowParts, todayIST } from "../lib/date";
import { AttendanceGrid, type MonthData, type Status } from "../components/attendance-grid";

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
  const [tab, setTab] = useState<"attendance" | "timings" | "leave" | "payroll" | "settings">(user?.role === "ADMIN" || user?.role === "MANAGER" ? "attendance" : "leave");

  const isAdmin = user?.role === "ADMIN";
  // Admin and Manager see the grid; everyone can ask for leave; only the Super Admin sees payroll and decides on leave.
  const canGrid = user?.role === "ADMIN" || user?.role === "MANAGER";
  const activeTab = canGrid || tab === "leave" ? tab : "leave";
  const leavePending = useQuery({ queryKey: ["leave-count"], queryFn: () => api<{ pending: number }>("/attendance/leave-requests/count"), enabled: isAdmin, refetchInterval: 60_000 });
  const correctionPending = useQuery({ queryKey: ["correction-count"], queryFn: () => api<{ pending: number }>("/attendance/correction-requests/count"), enabled: isAdmin, refetchInterval: 60_000 });
  const pending = { data: { pending: (leavePending.data?.pending ?? 0) + (correctionPending.data?.pending ?? 0) } };
  const period = `month=${month}&year=${year}`;

  const attendance = useQuery({
    queryKey: ["attendance", month, year],
    queryFn: () => api<MonthData>(`/attendance?${period}`),
    enabled: (activeTab === "attendance" || activeTab === "timings") && canGrid,
  });

  const mark = useMutation({
    mutationFn: (body: { userId: string; date: string; status: Status; note?: string }) =>
      api("/attendance", { method: "PUT", body: JSON.stringify(body) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["attendance"] }),
  });

  const times = useMutation({
    mutationFn: (body: { userId: string; date: string; checkIn?: string | null; checkOut?: string | null; note?: string }) =>
      api("/attendance/times", { method: "PUT", body: JSON.stringify(body) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["attendance"] });
      void queryClient.invalidateQueries({ queryKey: ["attendance-today"] });
      void queryClient.invalidateQueries({ queryKey: ["payroll"] });
    },
  });

  const bulkPresent = useMutation({
    mutationFn: (body: { date: string; status: Status }) =>
      api("/attendance/bulk", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["attendance"] }),
  });

  const error = [mark, times, bulkPresent].find((m) => m.isError)?.error;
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
          {activeTab !== "leave" && activeTab !== "settings" && (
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
            {([...(canGrid ? (["attendance", "timings"] as const) : []), "leave", ...(isAdmin ? (["payroll", "settings"] as const) : [])] as const).map((t) => (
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
        ) : activeTab === "settings" ? (
          <AttendanceSettings />
        ) : activeTab === "attendance" || activeTab === "timings" ? (
          attendance.isPending ? (
            <div className="card flex items-center justify-center gap-2 py-16 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : attendance.data ? (
            activeTab === "timings" ? (
              <AttendanceTimings data={attendance.data} busy={times.isPending} onTimes={(body) => times.mutate(body)} />
            ) : (
              <AttendanceGrid
                data={attendance.data}
                busy={mark.isPending || bulkPresent.isPending || times.isPending}
                onMark={(body) => mark.mutate(body)}
                onTimes={(body) => times.mutate(body)}
                onBulk={(body) => bulkPresent.mutate(body)}
              />
            )
          ) : null
        ) : (
          <PayrollPanel month={month} year={year} />
        )}
        {activeTab === "leave" && <MyPayslips />}
      </div>
    </>
  );
}
