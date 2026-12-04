import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { formatDateIST } from "../common/date.util";
import type { CallRecord } from "./telephony-stats";

const PAGE = 20; // Plivo returns at most 20 call records per request
const MAX_PAGES = 150; // 3,000 calls per look; more than that is flagged as partial instead of hanging the page
const IST = "+05:30";

type PlivoCdr = {
  call_uuid?: string;
  call_direction?: string;
  from_number?: string;
  to_number?: string;
  call_duration?: string | number;
  bill_duration?: string | number;
  total_amount?: string | number;
  hangup_cause_name?: string;
  initiation_time?: string;
  end_time?: string;
};

type PlivoRecordingRow = {
  recording_id?: string;
  call_uuid?: string;
  add_time?: string;
  recording_duration_ms?: string | number;
  recording_format?: string;
};

/** One call recording as Plivo lists it. The audio itself is fetched on demand, never stored. */
export type PlivoRecording = { id: string; callUuid: string; at: Date | null; seconds: number; format: string };

/** Plivo's own ids are letters, digits and dashes; anything else is never put into a web address. */
export const isPlivoId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9-]{8,64}$/.test(v);

export function toRecording(row: PlivoRecordingRow): PlivoRecording | null {
  if (!isPlivoId(row.recording_id)) return null;
  return {
    id: row.recording_id,
    callUuid: isPlivoId(row.call_uuid) ? row.call_uuid : "",
    at: parsePlivoTime(row.add_time),
    seconds: Math.max(0, Math.round(num(row.recording_duration_ms) / 1000)),
    format: String(row.recording_format ?? "mp3").toLowerCase(),
  };
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Plivo writes "2026-11-09 14:03:11+05:30"; a stamp with no offset is read as India time, the account's zone. */
export function parsePlivoTime(raw: string | undefined): Date | null {
  if (!raw) return null;
  const iso = raw.trim().replace(" ", "T");
  const d = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}${IST}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "2026-11-09 14:03:11", in India time, for Plivo's date filters. */
export function plivoStamp(d: Date): string {
  const shifted = new Date(d.getTime() + 330 * 60_000).toISOString();
  return `${shifted.slice(0, 10)} ${shifted.slice(11, 19)}`;
}

export function toCallRecord(row: PlivoCdr): CallRecord | null {
  const at = parsePlivoTime(row.initiation_time) ?? parsePlivoTime(row.end_time);
  if (!at) return null;
  const direction = String(row.call_direction ?? "").toLowerCase() === "inbound" ? "inbound" : "outbound";
  return {
    direction,
    customerNumber: String((direction === "inbound" ? row.from_number : row.to_number) ?? "").replace(/[^\d+]/g, ""),
    at,
    seconds: Math.max(0, Math.round(num(row.call_duration ?? row.bill_duration))),
    hangupCause: String(row.hangup_cause_name ?? ""),
    cost: num(row.total_amount),
    uuid: isPlivoId(row.call_uuid) ? row.call_uuid : undefined,
  };
}

export type PlivoBalance =
  | { ok: true; amount: number; currency: string; symbol: string; lowBelow: number; checkedAt: string }
  | { ok: false; reason: "not_configured" | "rejected" | "sub_account" | "unreachable" | "error" | "no_credit"; message: string; checkedAt: string };

const BALANCE_CACHE_MS = 2 * 60_000;
const SYMBOLS: Record<string, string> = { INR: "₹", USD: "$", EUR: "€", GBP: "£", AED: "AED " };

/** The currency the Plivo account is billed in. An Indian account shows rupees on its console; set PLIVO_CURRENCY=USD for a dollar account. */
export function plivoMoney() {
  const currency = (process.env.PLIVO_CURRENCY ?? "").trim().toUpperCase() || "INR";
  const symbol = SYMBOLS[currency] ?? `${currency} `;
  const set = Number(process.env.PLIVO_LOW_BALANCE);
  // "Running low" is about a few hundred calls' worth: ₹300, or $3.
  const lowBelow = Number.isFinite(set) && set > 0 ? set : currency === "INR" ? 300 : 3;
  return { currency, symbol, lowBelow };
}

@Injectable()
export class PlivoClient {
  private readonly log = new Logger(PlivoClient.name);
  private cached: { at: number; value: PlivoBalance } | null = null;

  /**
   * What is left on the Plivo account, in the account's own currency (rupees for an Indian account), straight from Plivo: the same figure as "Remaining credits" on its console.
   * Only a successful reading is kept, for two minutes: a failure is looked up again next time, and always says why.
   */
  async balance(fresh = false): Promise<PlivoBalance> {
    const checkedAt = new Date().toISOString();
    if (!this.configured) return { ok: false, reason: "not_configured", message: "Plivo isn't connected yet. Add PLIVO_AUTH_ID and PLIVO_AUTH_TOKEN on the server, then restart the backend.", checkedAt };
    if (!fresh && this.cached && Date.now() - this.cached.at < BALANCE_CACHE_MS) return this.cached.value;
    const id = process.env.PLIVO_AUTH_ID!.trim();
    const auth = Buffer.from(`${id}:${process.env.PLIVO_AUTH_TOKEN!.trim()}`).toString("base64");
    const fail = (reason: Extract<PlivoBalance, { ok: false }>["reason"], message: string): PlivoBalance => ({ ok: false, reason, message, checkedAt });
    let res: Response;
    try {
      res = await fetch(`https://api.plivo.com/v1/Account/${encodeURIComponent(id)}/`, { headers: { authorization: `Basic ${auth}` }, signal: AbortSignal.timeout(10_000) });
    } catch (e) {
      this.log.warn(`Plivo balance: unreachable (${(e as Error).message})`);
      return fail("unreachable", "Couldn't reach Plivo. Try again in a moment.");
    }
    if (res.status === 401 || res.status === 403) return fail("rejected", "Plivo refused the Auth ID / Auth Token. Copy them again from the Plivo console home page.");
    if (!res.ok) {
      this.log.warn(`Plivo balance: answered ${res.status}`);
      return fail("error", `Plivo answered with an error (${res.status}).`);
    }
    let body: { cash_credits?: unknown; account_type?: unknown };
    try {
      body = (await res.json()) as typeof body;
    } catch {
      return fail("error", "Plivo's answer could not be read.");
    }
    const usd = body.cash_credits === undefined || body.cash_credits === null || body.cash_credits === "" ? NaN : Number(body.cash_credits);
    if (!Number.isFinite(usd)) {
      // A sub-account has no credit of its own: the balance belongs to the main account whose Auth ID starts with MA.
      return /^SA/i.test(id)
        ? fail("sub_account", "This Auth ID belongs to a sub-account, which has no balance of its own. Use the main account's Auth ID (it starts with MA).")
        : fail("no_credit", "Plivo didn't return a balance for this account.");
    }
    const value: PlivoBalance = { ok: true, amount: usd, ...plivoMoney(), checkedAt };
    this.cached = { at: Date.now(), value };
    return value;
  }

  get configured() {
    return Boolean(process.env.PLIVO_AUTH_ID?.trim() && process.env.PLIVO_AUTH_TOKEN?.trim());
  }

  /** Call detail records between two instants, newest first. `partial` is true when the safety cap cut the list short. */
  async calls(from: Date, to: Date): Promise<{ calls: CallRecord[]; partial: boolean }> {
    if (!this.configured) throw new ServiceUnavailableException("Plivo isn't connected yet. Add PLIVO_AUTH_ID and PLIVO_AUTH_TOKEN on the server.");
    const id = process.env.PLIVO_AUTH_ID!.trim();
    const auth = Buffer.from(`${id}:${process.env.PLIVO_AUTH_TOKEN!.trim()}`).toString("base64");
    const calls: CallRecord[] = [];
    let partial = false;

    for (let page = 0; ; page++) {
      if (page >= MAX_PAGES) {
        partial = true;
        break;
      }
      const url = new URL(`https://api.plivo.com/v1/Account/${encodeURIComponent(id)}/Call/`);
      url.searchParams.set("limit", String(PAGE));
      url.searchParams.set("offset", String(page * PAGE));
      url.searchParams.set("end_time__gte", plivoStamp(from));
      url.searchParams.set("end_time__lte", plivoStamp(to));

      let res: Response;
      try {
        res = await fetch(url, { headers: { authorization: `Basic ${auth}` }, signal: AbortSignal.timeout(20_000) });
      } catch (e) {
        this.log.warn(`Plivo unreachable: ${(e as Error).message}`);
        throw new ServiceUnavailableException("Couldn't reach Plivo. Try again in a moment.");
      }
      if (res.status === 401) throw new ServiceUnavailableException("Plivo refused the Auth ID / Auth Token. Check them on the server.");
      if (!res.ok) {
        this.log.warn(`Plivo answered ${res.status} for the call list`);
        throw new ServiceUnavailableException(`Plivo answered with an error (${res.status}).`);
      }
      const body = (await res.json()) as { objects?: PlivoCdr[]; meta?: { next?: string | null } };
      for (const row of body.objects ?? []) {
        const rec = toCallRecord(row);
        if (rec) calls.push(rec);
      }
      if (!body.meta?.next || !(body.objects?.length)) break;
    }
    return { calls, partial };
  }

  private authHeader() {
    const id = process.env.PLIVO_AUTH_ID!.trim();
    return { id, authorization: `Basic ${Buffer.from(`${id}:${process.env.PLIVO_AUTH_TOKEN!.trim()}`).toString("base64")}` };
  }

  private async getJson(url: URL, authorization: string, what: string) {
    let res: Response;
    try {
      res = await fetch(url, { headers: { authorization }, signal: AbortSignal.timeout(20_000) });
    } catch (e) {
      this.log.warn(`Plivo unreachable (${what}): ${(e as Error).message}`);
      throw new ServiceUnavailableException("Couldn't reach Plivo. Try again in a moment.");
    }
    if (res.status === 401) throw new ServiceUnavailableException("Plivo refused the Auth ID / Auth Token. Check them on the server.");
    if (!res.ok) {
      this.log.warn(`Plivo answered ${res.status} for ${what}`);
      throw new ServiceUnavailableException(`Plivo answered with an error (${res.status}).`);
    }
    return (await res.json()) as { objects?: unknown[]; meta?: { next?: string | null } } & Record<string, unknown>;
  }

  /**
   * The call recordings Plivo holds for a period, newest first. A call is only recorded when recording was switched on for it
   * (in the Plivo application or the call's own settings), so this can legitimately be empty. `partial` is true when the cap cut it short.
   */
  async recordings(from: Date, to: Date): Promise<{ recordings: PlivoRecording[]; partial: boolean }> {
    if (!this.configured) throw new ServiceUnavailableException("Plivo isn't connected yet. Add PLIVO_AUTH_ID and PLIVO_AUTH_TOKEN on the server.");
    const { id, authorization } = this.authHeader();
    const out: PlivoRecording[] = [];
    let partial = false;
    for (let page = 0; ; page++) {
      if (page >= 25) {
        partial = true;
        break;
      }
      const url = new URL(`https://api.plivo.com/v1/Account/${encodeURIComponent(id)}/Recording/`);
      url.searchParams.set("limit", String(PAGE));
      url.searchParams.set("offset", String(page * PAGE));
      url.searchParams.set("add_time__gte", plivoStamp(from));
      url.searchParams.set("add_time__lte", plivoStamp(to));
      const body = await this.getJson(url, authorization, "the recording list");
      for (const row of (body.objects ?? []) as PlivoRecordingRow[]) {
        const rec = toRecording(row);
        if (rec) out.push(rec);
      }
      if (!body.meta?.next || !body.objects?.length) break;
    }
    out.sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0));
    return { recordings: out, partial };
  }

  /** Plivo's own web address for one recording's file. It opens without a CRM sign-in. */
  async recordingLink(recordingId: string): Promise<URL> {
    if (!this.configured) throw new ServiceUnavailableException("Plivo isn't connected yet.");
    if (!isPlivoId(recordingId)) throw new BadRequestException("That is not a recording id.");
    const { id, authorization } = this.authHeader();
    const detail = await this.getJson(new URL(`https://api.plivo.com/v1/Account/${encodeURIComponent(id)}/Recording/${recordingId}/`), authorization, "one recording");
    const link = typeof detail.recording_url === "string" ? detail.recording_url : "";
    let file: URL;
    try {
      file = new URL(link);
    } catch {
      throw new NotFoundException("Plivo has no audio for this recording.");
    }
    if (file.protocol !== "https:") throw new NotFoundException("Plivo has no audio for this recording.");
    return file;
  }

  /** The audio of one recording, fetched from Plivo for playing in the CRM. Not stored. */
  async recordingAudio(recordingId: string): Promise<{ body: ReadableStream<Uint8Array>; type: string; length: string | null }> {
    const file = await this.recordingLink(recordingId);
    const { authorization } = this.authHeader();
    let res: Response;
    try {
      // The file link is Plivo's own, so the account login is only sent to Plivo's own address.
      res = await fetch(file, { headers: /(^|\.)plivo\.com$/i.test(file.hostname) ? { authorization } : {}, signal: AbortSignal.timeout(60_000) });
    } catch {
      throw new ServiceUnavailableException("Couldn't download the recording from Plivo.");
    }
    if (res.status === 404) throw new NotFoundException("Plivo no longer has this recording (it may have been deleted).");
    if (!res.ok || !res.body) throw new ServiceUnavailableException(`Plivo would not give the recording (${res.status}).`);
    return { body: res.body, type: res.headers.get("content-type") ?? "audio/mpeg", length: res.headers.get("content-length") };
  }
}

export const describeWindow = (from?: Date, to?: Date) => (from && to ? `${formatDateIST(from)} to ${formatDateIST(to)}` : "");
