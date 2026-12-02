// Decides which of an imported list of numbers may be called, before anything is sent to the dialler. No database in here.
import { indianMobile } from "../voice-payload";

export type Candidate = { name?: string; phone: string; city?: string; product?: string; amount?: number };
export type Screened = Candidate & { digits: string | null; verdict: "READY" | "INVALID" | "DUPLICATE" | "DO_NOT_CALL" | "RECENT"; why: string };

export const MAX_BATCH = 2000;

/**
 * Each row gets one verdict: ready to call, not a mobile number, the same number twice in the list, on the do-not-call list, or
 * still waiting to be called in an earlier list (so nobody is queued twice at once). A number whose earlier call is over (answered, no answer, busy, failed) can go in a new list again.
 */
export function screenNumbers(rows: Candidate[], doNotCall: Set<string>, recent: Set<string>): Screened[] {
  const seen = new Set<string>();
  return rows.map((r) => {
    const digits = indianMobile(r.phone);
    const base = { ...r, digits };
    if (!digits) return { ...base, verdict: "INVALID" as const, why: "Not a ten-digit Indian mobile number" };
    if (seen.has(digits)) return { ...base, verdict: "DUPLICATE" as const, why: "The same number is already in this list" };
    seen.add(digits);
    if (doNotCall.has(digits)) return { ...base, verdict: "DO_NOT_CALL" as const, why: "On the do-not-call list" };
    if (recent.has(digits)) return { ...base, verdict: "RECENT" as const, why: "Still waiting to be called in an earlier list (delete that list to free it)" };
    return { ...base, verdict: "READY" as const, why: "" };
  });
}

/** Which of the variables the agent was set up with are sent for a contact: only those named, and only where there is a value. */
export function appVariables(c: { name?: string | null; city?: string | null; product?: string | null; amount?: number | null }, allowed: string[]): Record<string, string> {
  const all: Record<string, string | undefined> = {
    customer_name: c.name?.trim() || undefined,
    city: c.city?.trim() || undefined,
    loan_interest: c.product?.trim() || undefined,
    loan_amount: c.amount ? String(Math.round(c.amount)) : undefined,
  };
  return Object.fromEntries(Object.entries(all).filter(([k, v]) => v && allowed.includes(k))) as Record<string, string>;
}

/** The status a call attempt leaves a contact in, from what the dialler reported. */
export function contactStatus(connectivity: string | null | undefined, connected: boolean): "CONNECTED" | "NO_ANSWER" | "BUSY" | "FAILED" {
  const c = (connectivity ?? "").toLowerCase();
  if (c === "connected" || (!c && connected)) return "CONNECTED";
  if (c === "busy") return "BUSY";
  if (c === "no_answer" || c === "no-answer") return "NO_ANSWER";
  return connected ? "CONNECTED" : "FAILED";
}
