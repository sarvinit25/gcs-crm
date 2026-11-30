import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Loader2, Mail, RefreshCw } from "lucide-react";
import { api } from "../lib/api";
import type { ApplicationDetail } from "../lib/types";

/**
 * The customer's tracking sign-in: their GCS ID and access code, emailed to them when the file is opened. Staff can send
 * them again, or issue a new code.
 */
export function BorrowerPortalPanel({ applicationId }: { applicationId: string }) {
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);

  // Same query key as the parent application-detail query — reads from the
  // shared cache rather than firing a second request.
  const query = useQuery({
    queryKey: ["application", applicationId],
    queryFn: () => api<ApplicationDetail>(`/applications/${applicationId}`),
  });

  const regenerate = useMutation({
    mutationFn: () =>
      api<{ portalAccessCode: string }>(`/applications/${applicationId}/portal-access-code`, {
        method: "POST",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["application", applicationId] });
    },
  });

  const email = useMutation({
    mutationFn: () => api<{ sent: boolean; to: string }>(`/applications/${applicationId}/portal-access-code/email`, { method: "POST" }),
  });

  const app = query.data;
  if (!app) return null;

  const primaryEmail = app.applicants.find((a) => a.isPrimary)?.email;

  const copyCode = () => {
    if (!app.portalAccessCode) return;
    void navigator.clipboard.writeText(app.portalAccessCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <section className="card p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-navy">Borrower Portal Access</h2>
        <button
          onClick={() => regenerate.mutate()}
          disabled={regenerate.isPending}
          className="btn-ghost"
          title="Issue a new code, invalidating the old one"
        >
          {regenerate.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          Regenerate
        </button>
      </div>

      <p className="text-[13px] text-muted">
        The applicant tracks this file at <span className="font-mono text-[12px]">/crm/track-login</span> with the GCS ID, then either the
        access code or a code sent to their email.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <div>
          <p className="text-[11px] font-bold tracking-wide text-muted uppercase">GCS ID</p>
          <p className="mt-0.5 font-mono text-[13px] text-ink">{app.applicationNo}</p>
        </div>
        <div>
          <p className="text-[11px] font-bold tracking-wide text-muted uppercase">Access code</p>
          <div className="mt-0.5 flex items-center gap-1.5">
            <p className="font-mono text-[13px] tracking-widest text-ink">
              {app.portalAccessCode ?? "—"}
            </p>
            {app.portalAccessCode && (
              <button
                onClick={copyCode}
                className="rounded p-1 text-muted transition hover:bg-bg-light hover:text-navy"
                title="Copy code"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            )}
          </div>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-wide text-muted uppercase">Email</p>
          <p className="mt-0.5 truncate text-[13px] text-ink">{primaryEmail || "Not on file"}</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary" disabled={email.isPending || !app.portalAccessCode} onClick={() => email.mutate()}>
          {email.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} Email GCS ID and code
        </button>
        {email.isSuccess && <p className="text-[12px] font-semibold text-emerald-700">Sent to {email.data.to}</p>}
        {email.isError && <p className="text-[12px] font-medium text-red-700">{(email.error as Error).message}</p>}
      </div>
    </section>
  );
}
