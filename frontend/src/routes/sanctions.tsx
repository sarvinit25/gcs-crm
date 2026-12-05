import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Loader2, Search, Upload } from "lucide-react";
import { api, qs, tokenStore } from "../lib/api";
import { ExportMenu } from "../components/export-menu";
import { formatAmount, formatDate } from "../lib/format";
import {
  SANCTION_STATUSES,
  SANCTION_STATUS_LABEL,
  type Paginated,
  type Sanction,
} from "../lib/types";
import { PageHeader } from "../components/app-shell";
import { SanctionStatusBadge } from "../components/status-badge";
import { DisbursalBadge } from "../components/sanction-panel";
import { TableSkeleton } from "../components/skeleton";

/** The sanction letters: view each, or add more (the AI then reads it and fills the blank sanction details). */
function LetterCell({ s }: { s: Sanction }) {
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const letters = s.application.documents ?? [];
  const applicationId = s.application.id;

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
     for (const file of files) {
      const body = new FormData();
      body.append("file", file);
      body.append("category", "Sanction letter");
      // a plain fetch: api() always sends JSON, and a file needs the browser's own multipart header
      const res = await fetch(`/crm/api/applications/${applicationId}/documents`, { method: "POST", headers: { Authorization: `Bearer ${tokenStore.get()}` }, body });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(`${file.name}: ${(Array.isArray(err?.message) ? err.message.join(", ") : err?.message) ?? "Upload failed"}`);
      }
     }
    },
    // also after a failure: the files before it did go up
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["sanctions"] });
      // the letter is read in the background: look again shortly, so the figures it filled appear
      setTimeout(() => void queryClient.invalidateQueries({ queryKey: ["sanctions"] }), 8000);
    },
  });
  const view = useMutation({
    mutationFn: async (id: string) => {
      const { url } = await api<{ url: string }>(`/applications/${applicationId}/documents/${id}/download`);
      window.open(url, "_blank", "noopener");
    },
  });
  const error = (upload.error ?? view.error) as Error | null;

  return (
    <div className="flex flex-col items-start gap-1">
      {letters.map((letter) => (
        <button key={letter.id} type="button" onClick={() => view.mutate(letter.id)} disabled={view.isPending} title={letter.fileName} className="inline-flex max-w-[12rem] items-center gap-1 text-[12px] font-semibold text-navy hover:text-gold-dark">
          {view.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5 shrink-0" />}
          <span className="truncate">{letter.fileName}</span>
        </button>
      ))}
      <input
        multiple
        ref={input}
        type="file"
        accept="application/pdf,image/*"
        className="hidden"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          if (files.length) upload.mutate(files);
          e.target.value = "";
        }}
      />
      <button type="button" onClick={() => input.current?.click()} disabled={upload.isPending} className="inline-flex items-center gap-1 text-[12px] font-semibold text-muted hover:text-navy">
        {upload.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
        {letters.length ? "Add more files" : "Upload letters"}
      </button>
      {error && <p className="max-w-[12rem] text-[11px] text-red-600">{error.message}</p>}
    </div>
  );
}

export function SanctionsPage() {
  const [search, setSearch] = useState("");
  const [financialStatus, setFinancialStatus] = useState("");

  const query = useQuery({
    queryKey: ["sanctions", { search, financialStatus }],
    queryFn: () =>
      api<Paginated<Sanction> & { totalSanctioned: string | number }>(
        `/sanctions${qs({ search, financialStatus })}`,
      ),
  });

  return (
    <>
      <PageHeader
        title="Sanctions"
        subtitle={
          query.data
            ? `${query.data.total} on the register · ${formatAmount(query.data.totalSanctioned)} sanctioned`
            : "Technical and financial sanction, tracked separately"
        }
        actions={
          <ExportMenu type="sanctions" filters={{ q: search, status: financialStatus || undefined }} />
        }
      />

      <div className="px-6 py-5">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted/60" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Application no or applicant"
              className="field w-72 pl-9"
            />
          </div>
          <select
            value={financialStatus}
            onChange={(e) => setFinancialStatus(e.target.value)}
            className="field w-48"
          >
            <option value="">Any financial status</option>
            {SANCTION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {SANCTION_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>

        <div className="card overflow-x-auto">
          {query.isPending ? (
            <TableSkeleton />
          ) : query.isError ? (
            <p className="py-16 text-center text-sm text-red-600">
              {(query.error as Error).message}
            </p>
          ) : !query.data.items.length ? (
            <p className="py-16 text-center text-sm text-muted">
              Nothing on the register yet — record a sanction from an application.
            </p>
          ) : (
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-line bg-bg-light/60 text-[11px] tracking-wide text-muted uppercase">
                <tr>
                  <th className="px-4 py-2.5 font-bold">Sanction</th>
                  <th className="px-4 py-2.5 font-bold">Application</th>
                  <th className="px-4 py-2.5 font-bold">Applicant</th>
                  <th className="px-4 py-2.5 font-bold">Lender</th>
                  <th className="px-4 py-2.5 font-bold">Sanctioned</th>
                  <th className="px-4 py-2.5 font-bold">ROI · EMI</th>
                  <th className="px-4 py-2.5 font-bold">Disbursal</th>
                  <th className="px-4 py-2.5 font-bold">Loan application no</th>
                  <th className="px-4 py-2.5 font-bold">Sanction letter</th>
                  <th className="px-4 py-2.5 font-bold">Status</th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((s) => (
                  <tr
                    key={s.id}
                    className="border-b border-line/70 last:border-0 hover:bg-bg-light/70"
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-semibold text-navy">{s.sanctionNo}</p>
                      <p className="text-[12px] text-muted">{formatDate(s.sanctionDate)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        to="/applications/$applicationId"
                        params={{ applicationId: s.application.id }}
                        className="font-semibold text-navy hover:text-gold-dark"
                      >
                        {s.application.applicationNo}
                      </Link>
                      <p className="text-[12px] text-muted">{s.application.loanProduct?.name}</p>
                    </td>
                    <td className="px-4 py-3">{s.application.applicants[0]?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-muted">{s.application.lender?.name ?? "—"}</td>
                    <td className="px-4 py-3 font-medium">{formatAmount(s.sanctionedAmount)}</td>
                    <td className="px-4 py-3 text-muted">
                      {s.interestRate ? `${s.interestRate}%` : "—"}
                      {s.emiAmount && <p className="text-[12px]">EMI {formatAmount(s.emiAmount)}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <DisbursalBadge status={s.disbursalStatus} />
                      {s.drawn > 0 && (
                        <p className="mt-0.5 text-[12px] text-muted">{formatAmount(s.drawn)} drawn</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-navy">{s.application.bankReferenceNo ?? "—"}</p>
                      {s.sanctionLetterNo && <p className="text-[12px] text-muted">Letter {s.sanctionLetterNo}</p>}
                      {s.validTill && (
                        <p className="text-[12px] text-muted">valid to {formatDate(s.validTill)}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <LetterCell s={s} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        <SanctionStatusBadge status={s.technicalStatus} label="Tech" />
                        <SanctionStatusBadge status={s.financialStatus} label="Fin" />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
