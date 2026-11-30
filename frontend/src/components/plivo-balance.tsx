import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Loader2, RefreshCw, Wallet } from "lucide-react";
import clsx from "clsx";
import { api } from "../lib/api";

// What is left on the Plivo account, read live from Plivo (the "Credits" figure on its console), in US dollars.
// A failed reading says why, so a wrong login or a sub-account is not mistaken for a zero balance.

type Balance =
  | { ok: true; usd: number; checkedAt: string }
  | { ok: false; reason: string; message: string; checkedAt: string };

/** Below this many dollars the card turns amber: a few hundred calls' worth. */
export const PLIVO_LOW_USD = 3;

export const dollars = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function PlivoBalanceCard() {
  const q = useQuery({
    queryKey: ["plivo-balance"],
    queryFn: () => api<Balance>("/telephony/balance"),
    retry: false,
    refetchInterval: 5 * 60_000,
  });
  const b = q.data;
  const low = b?.ok && b.usd < PLIVO_LOW_USD;
  const failed = q.isError || (b && !b.ok);
  const at = b ? new Date(b.checkedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : null;

  return (
    <div className={clsx("card flex flex-wrap items-center justify-between gap-3 p-4", failed ? "border-red-200 bg-red-50/60" : low && "border-amber-300 bg-amber-50/60")}>
      <div className="flex items-start gap-3">
        <span className={clsx("grid h-9 w-9 place-items-center rounded-full", failed ? "bg-red-100 text-red-700" : low ? "bg-amber-100 text-amber-700" : "bg-emerald-50 text-emerald-700")}>
          {failed || low ? <AlertTriangle className="h-4 w-4" /> : <Wallet className="h-4 w-4" />}
        </span>
        <div>
          <p className="text-[11px] font-bold tracking-wide text-muted uppercase">Plivo balance</p>
          {q.isLoading ? (
            <p className="text-[13px] text-muted">Reading it from Plivo…</p>
          ) : b?.ok ? (
            <>
              <p className="text-xl font-bold text-navy">{dollars(b.usd)}</p>
              <p className="text-[12px] text-muted">
                {low ? "Running low: top up on the Plivo console so calls don't stop. " : ""}
                Live from Plivo, checked {at}.
              </p>
            </>
          ) : (
            <>
              <p className="text-[13px] font-semibold text-red-800">Balance not available</p>
              <p className="max-w-xl text-[12.5px] text-red-800/90">{b && !b.ok ? b.message : ((q.error as Error | null)?.message ?? "Could not read it.")}</p>
            </>
          )}
        </div>
      </div>
      <button className="btn-ghost" disabled={q.isFetching} onClick={() => api<Balance>("/telephony/balance?fresh=true").then(() => q.refetch())} title="Ask Plivo again now">
        {q.isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Refresh balance
      </button>
    </div>
  );
}
