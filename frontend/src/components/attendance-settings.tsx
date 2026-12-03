import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { api } from "../lib/api";
import { SettingRow, type Setting } from "./setting-row";

/** Every attendance setting, edited right here instead of in Settings: the same switches, with the same saving and resetting. */
export function AttendanceSettings() {
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["settings"], queryFn: () => api<{ groups: string[]; settings: Setting[] }>("/settings") });
  // a changed rule changes the timing analysis, the punch card, leave balances and the payroll
  const refresh = () => {
    for (const key of ["settings", "attendance", "attendance-today", "leave-balance", "payroll"]) void queryClient.invalidateQueries({ queryKey: [key] });
  };
  const save = useMutation({ mutationFn: ({ key, value }: { key: string; value: unknown }) => api(`/settings/${key}`, { method: "PUT", body: JSON.stringify({ value }) }), onSuccess: refresh });
  const reset = useMutation({ mutationFn: (key: string) => api(`/settings/${key}`, { method: "DELETE" }), onSuccess: refresh });

  if (q.isPending) return <div className="card flex items-center justify-center gap-2 py-16 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>;
  if (q.isError) return <p className="card px-4 py-6 text-sm text-red-700">{(q.error as Error).message}</p>;
  const rows = q.data.settings.filter((s) => s.group === "Attendance");
  const err = (save.error ?? reset.error) as Error | null;

  return (
    <div className="card p-5">
      <h2 className="text-sm font-bold text-navy">Attendance rules</h2>
      <p className="mt-0.5 mb-3 text-[12px] text-muted">These decide who is late, who left early, how a late check-in is recorded and how much leave is paid. A change applies to the timings and payroll straight away, including past days.</p>
      {err && <p className="mb-3 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{err.message}</p>}
      {rows.map((s) => (
        <SettingRow key={`${s.key}-${JSON.stringify(s.value)}`} setting={s} saving={save.isPending && save.variables?.key === s.key} onSave={(value) => save.mutate({ key: s.key, value })} onReset={() => reset.mutate(s.key)} />
      ))}
    </div>
  );
}
