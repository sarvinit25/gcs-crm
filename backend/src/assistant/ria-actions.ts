import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { UpdateApplicationDto } from "../applications/dto/application.dto";
import { CreateFollowUpDto, CreateLeadDto, UpdateLeadDto } from "../leads/dto/lead.dto";

/**
 * Changes Ria may propose. Nothing here runs by itself: a proposal becomes a signed, short-lived token the Super Admin
 * approves on screen, and only then is it carried out through the same service the CRM's own forms use.
 */
export type ActionKind = "update_lead" | "create_lead" | "add_follow_up" | "update_application";

/** The only lead fields Ria may change. Identity numbers (PAN, date of birth), people assignment and money records stay out. */
export const LEAD_EDITABLE = [
  "name", "phone", "email", "city", "amount", "status", "lostReason", "nextFollowUpAt", "notes", "employmentType",
  "monthlyIncome", "secondaryPhone", "employerName", "designation", "address", "pincode", "workLocation",
] as const;
/** Application fields Ria may change. Owner, fees, portal sharing, loan type, and "Disbursed" (money is recorded as a disbursement) stay out. */
export const APP_EDITABLE = ["requestedAmount", "tenureMonths", "purpose", "lenderId", "status", "bankLoginAt", "bankReferenceNo", "bankerName", "bankerMobile", "rejectionReason"] as const;
/** What a salary slip, bank statement or similar paper may fill on a lead. */
export const DOC_FIELDS = ["employerName", "designation", "monthlyIncome", "employmentType", "workLocation"] as const;
export const LEAD_NEW = ["name", "phone", "email", "city", "amount", "detail"] as const;

export type Proposal = { jti: string; uid: string; exp: number; kind: ActionKind; leadId?: string; applicationId?: string; data: Record<string, unknown> };

const TTL_MS = 10 * 60_000;

const pick = (src: Record<string, unknown>, keys: readonly string[]) => Object.fromEntries(keys.filter((k) => src[k] !== undefined && src[k] !== "").map((k) => [k, src[k]]));

/** Checks the proposed values with the same rules the CRM's forms use, and drops anything not on the allowed list. */
export async function checkProposal(kind: ActionKind, raw: Record<string, unknown>): Promise<{ data: Record<string, unknown>; error?: string }> {
  let data: Record<string, unknown>;
  let instance: object;
  if (kind === "update_lead") {
    data = pick(raw, LEAD_EDITABLE);
    if (!Object.keys(data).length) return { data, error: "Nothing allowed to change was given." };
    instance = plainToInstance(UpdateLeadDto, data);
  } else if (kind === "update_application") {
    data = pick(raw, APP_EDITABLE);
    if (!Object.keys(data).length) return { data, error: "Nothing allowed to change was given." };
    if (data["status"] === "DISBURSED") return { data, error: "A file becomes Disbursed when a disbursement is recorded, not by editing the status." };
    instance = plainToInstance(UpdateApplicationDto, data);
  } else if (kind === "create_lead") {
    data = { ...pick(raw, LEAD_NEW), source: "ria" };
    instance = plainToInstance(CreateLeadDto, data);
  } else {
    data = pick(raw, ["note", "dueAt"]);
    instance = plainToInstance(CreateFollowUpDto, data);
  }
  const errors = await validate(instance, { whitelist: true, forbidNonWhitelisted: true });
  if (errors.length) return { data, error: errors.flatMap((e) => Object.values(e.constraints ?? {})).slice(0, 3).join("; ") };
  return { data };
}

const sig = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest("base64url");

export function sealProposal(secret: string, p: Omit<Proposal, "jti" | "exp">, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ ...p, jti: randomUUID(), exp: now + TTL_MS } satisfies Proposal)).toString("base64url");
  return `${body}.${sig(secret, body)}`;
}

export function openProposal(secret: string, token: string, now = Date.now()): Proposal | null {
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const want = Buffer.from(sig(secret, body));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Proposal;
    return p.exp > now ? p : null;
  } catch {
    return null;
  }
}
