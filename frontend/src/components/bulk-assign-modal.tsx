import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { api } from "../lib/api";

/** Gives all the leads the list is showing (every page of it) to one relationship officer and/or sales manager. */
export function BulkAssignModal({ query, count, filters, staff, onClose }: { query: string; count: number; filters: string[]; staff: { id: string; name: string }[]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [officer, setOfficer] = useState("");
  const [manager, setManager] = useState("");
  const assign = useMutation({
    mutationFn: () => api<{ count: number }>(`/leads/bulk-assign${query}`, { method: "POST", body: JSON.stringify({ assignedOfficerId: officer || undefined, assignedManagerId: manager || undefined }) }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["leads"] }),
  });
  const pick = (label: string, value: string, set: (v: string) => void) => (
    <label className="grid gap-1 text-[12px] font-semibold text-navy">
      {label}
      <select value={value} onChange={(e) => set(e.target.value)} className="field font-normal">
        <option value="">Leave as it is</option>
        {staff.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Bulk assign">
      <div className="w-full max-w-md space-y-3 rounded-xl bg-white p-5 shadow-xl">
        <h2 className="text-lg font-bold text-navy">Bulk assign</h2>
        {assign.data ? (
          <>
            <p className="text-[14px] text-navy">{assign.data.count.toLocaleString("en-IN")} leads assigned.</p>
            <div className="flex justify-end">
              <button type="button" className="btn-primary" onClick={onClose}>
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-[13px] text-muted">
              This changes all <strong className="text-navy">{count.toLocaleString("en-IN")}</strong> leads in the list now, on every page.
            </p>
            <p className={filters.length ? "text-[13px] text-navy" : "rounded-md bg-amber-50 px-3 py-2 text-[12px] text-amber-800"}>
              {filters.length ? filters.join(" · ") : "No filter is on, so this is every lead. To assign only some, close this and filter the list first."}
            </p>
            {pick("Relationship officer", officer, setOfficer)}
            {pick("Sales manager", manager, setManager)}
            {assign.isError && <p className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(assign.error as Error).message}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="button" className="btn-primary" disabled={(!officer && !manager) || count === 0 || assign.isPending} onClick={() => assign.mutate()}>
                {assign.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Assign {count.toLocaleString("en-IN")} leads
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
