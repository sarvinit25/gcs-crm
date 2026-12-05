import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

export type DsaOption = {
  partner: string;
  sheet: string;
  group: string | null;
  product: string;
  payout: string;
  remark: string;
  rate: number | null;
  sharePercent: number;
  ourRate: number | null;
};

export const dsaSummary = (o: DsaOption) =>
  `Listed payout: ${o.payout}. We get ${o.sharePercent}% of it.${o.remark ? ` Condition: ${o.remark}` : ""}`;

/** The step after a lender match: for each matched lender, which partner DSA pays GCS the most. */
export function BestDsa({ lenders, loanType, applicationId }: { lenders: string[]; loanType?: string | null; applicationId?: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const allowed = user?.role === "ADMIN" || user?.role === "MANAGER";
  const names = [...new Set(lenders)];
  const q = useQuery({
    queryKey: ["dsa-best", loanType, names],
    queryFn: () => api<Record<string, DsaOption[]>>("/dsa-partners/best", { method: "POST", body: JSON.stringify({ lenders: names, loanType: loanType ?? "" }) }),
    enabled: allowed && names.length > 0,
  });
  const choose = useMutation({
    mutationFn: (partner: string) => api(`/applications/${applicationId}`, { method: "PATCH", body: JSON.stringify({ dsaChannel: partner }) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["application", applicationId] });
      void queryClient.invalidateQueries({ queryKey: ["dsa-application", applicationId] });
    },
  });
  const found = names.filter((n) => q.data?.[n]?.length);
  if (!allowed || !q.data) return null;

  return (
    <div className="space-y-2 rounded-xl border border-gold/30 bg-gold-pale/20 p-3">
      <div>
        <h3 className="text-[13px] font-bold text-navy">Best DSA partner for these lenders</h3>
        <p className="text-[12px] text-muted">
          {found.length ? "Highest payout to us first. Read the condition before choosing." : "No DSA partner lists these lenders for this loan type."}
        </p>
      </div>
      {choose.isError && <p className="text-[12px] font-medium text-red-700">{(choose.error as Error).message}</p>}
      {choose.isSuccess && <p className="text-[12px] font-medium text-emerald-700">{choose.variables} saved as the file's channel.</p>}
      {found.map((lender) => {
        const [best, ...rest] = q.data[lender];
        const line = (o: DsaOption, key: number) => (
          <div key={key} className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1 text-[12px]">
              <p className="font-semibold text-navy">
                {o.partner}: {o.ourRate === null ? "check the payout" : `${o.ourRate}% to us`}
                <span className="font-normal text-muted"> · {[o.product || o.sheet, o.group].filter(Boolean).join(" · ")}</span>
              </p>
              <p className="text-muted">{dsaSummary(o)}</p>
            </div>
            {applicationId && (
              <button type="button" className="btn-ghost" disabled={choose.isPending} onClick={() => choose.mutate(o.partner)}>
                Use this partner
              </button>
            )}
          </div>
        );
        return (
          <div key={lender} className="space-y-1.5 rounded-lg border border-border bg-white p-2.5">
            <p className="text-[13px] font-bold text-navy">{lender}</p>
            {line(best, 0)}
            {rest.length > 0 && (
              <details>
                <summary className="cursor-pointer text-[12px] font-semibold text-gold-dark">{rest.length} more</summary>
                <div className="mt-1.5 space-y-1.5">{rest.map((o, i) => line(o, i + 1))}</div>
              </details>
            )}
          </div>
        );
      })}
    </div>
  );
}
