import { XCircle } from "lucide-react";
import { Modal } from "./modal";
import { formatDate } from "../lib/format";
import type { ApplicationDetail } from "../lib/types";

/** Asks why a file is rejected. A file cannot be marked rejected without it. */
export function RejectionModal({ current, busy, onClose, onSave }: { current: string; busy: boolean; onClose: () => void; onSave: (reason: string) => void }) {
  return (
    <Modal title="Why was it rejected?" subtitle="Noted on the file. The customer sees it only if you choose to show it." onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const reason = String(new FormData(e.currentTarget).get("reason") ?? "").trim();
          if (reason) onSave(reason);
        }}
      >
        <textarea name="reason" required autoFocus rows={4} maxLength={1000} defaultValue={current} placeholder="For example: income not enough for the amount asked, or CIBIL score below the lender's limit" className="field" />
        <div className="mt-4 flex justify-end gap-2 border-t border-line pt-4">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" disabled={busy} className="btn-primary">Save reason</button>
        </div>
      </form>
    </Modal>
  );
}

export function RejectionNote({ app, onEdit }: { app: ApplicationDetail; onEdit: () => void }) {
  if (app.status !== "REJECTED") return null;
  return (
    <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">
      <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-bold">Rejected{app.rejectedAt ? ` on ${formatDate(app.rejectedAt)}` : ""}</p>
        <p className="mt-0.5 text-[13px] whitespace-pre-line">{app.rejectionReason || "No reason has been noted yet."}</p>
      </div>
      <button type="button" className="btn-ghost shrink-0" onClick={onEdit}>{app.rejectionReason ? "Edit reason" : "Add reason"}</button>
    </div>
  );
}
