import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

const BASE = "https://apps.sarvam.ai/api/scheduling/v1";
/** Sarvam takes at most 1000 users in one stream call. */
export const STREAM_LIMIT = 1000;

export type StreamUser = { user_phone_number: string; user_identifier: string; app_variables?: Record<string, string> };
export type Streamed = { cohortId: string | null; status: string | null; valid: number | null; rejected: number | null };

/**
 * Streams numbers into the Sarvam campaign that dials them ("Stream cohort"). The campaign itself (the agent, the phone number,
 * the calling hours and the retries) is made once in the Sarvam dashboard; pausing and resuming it is done there too.
 */
@Injectable()
export class SarvamCampaign {
  private readonly log = new Logger("SarvamCampaign");
  constructor(private config: ConfigService) {}

  settings() {
    const g = (k: string) => this.config.get<string>(k)?.trim() || "";
    const s = { apiKey: g("SARVAM_API_KEY"), orgId: g("SARVAM_ORG_ID"), workspaceId: g("SARVAM_WORKSPACE_ID"), campaignId: g("SARVAM_CAMPAIGN_ID") };
    return s.apiKey && s.orgId && s.workspaceId && s.campaignId ? s : null;
  }

  /** The variable names the agent was set up with, sent as each contact's details. */
  variables(): string[] {
    return (this.config.get<string>("SARVAM_OUTBOUND_VARIABLES")?.trim() || "customer_name,city,loan_interest").split(",").map((v) => v.trim()).filter(Boolean);
  }

  /** Why Sarvam said no, in words: its message, or each field it objected to, or the start of what it sent. */
  private reason(body: unknown, raw: string): string {
    const o = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
    const detail = o.detail ?? o.errors ?? o.error;
    const pick = (v: unknown): string => {
      if (typeof v === "string") return v;
      if (Array.isArray(v)) return v.map(pick).filter(Boolean).slice(0, 4).join("; ");
      if (v && typeof v === "object") {
        const e = v as Record<string, unknown>;
        const where = Array.isArray(e.loc) ? ` (${e.loc.join(".")})` : "";
        return `${String(e.msg ?? e.message ?? JSON.stringify(e))}${where}`;
      }
      return "";
    };
    return (pick(o.message) || pick(detail) || raw.trim() || "no reason given").slice(0, 300);
  }

  private async post(name: string, users: StreamUser[]) {
    const s = this.settings()!;
    const res = await fetch(`${BASE}/orgs/${s.orgId}/workspaces/${s.workspaceId}/campaigns/${s.campaignId}/cohorts/stream`, {
      method: "POST",
      headers: { "content-type": "application/json", "X-API-Key": s.apiKey },
      body: JSON.stringify({ name: name.replace(/[^A-Za-z0-9 _-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 50) || "batch", users }),
    });
    const raw = await res.text();
    let body: unknown = null;
    try {
      body = JSON.parse(raw);
    } catch {
      /* not JSON: the text itself is the reason */
    }
    return { res, body: (body && typeof body === "object" ? body : {}) as Record<string, unknown>, why: this.reason(body, raw) };
  }

  async stream(name: string, users: StreamUser[]): Promise<Streamed & { withoutDetails?: boolean }> {
    if (!this.settings()) throw new Error("The Sarvam campaign is not set up on the server (SARVAM_API_KEY, SARVAM_ORG_ID, SARVAM_WORKSPACE_ID and SARVAM_CAMPAIGN_ID)");
    let sent = await this.post(name, users);
    let withoutDetails = false;
    // A 422 on details the agent does not have (a variable it was never given) must not stop the call: try again with the numbers alone.
    if (sent.res.status === 422 && users.some((u) => u.app_variables && Object.keys(u.app_variables).length)) {
      this.log.warn(`Sarvam refused the details (${sent.why}); sending the numbers alone`);
      const retry = await this.post(name, users.map(({ app_variables: _drop, ...rest }) => rest));
      if (retry.res.ok) {
        sent = retry;
        withoutDetails = true;
      } else {
        sent = { ...retry, why: `${sent.why} (and again without details: ${retry.why})` };
      }
    }
    if (!sent.res.ok) {
      this.log.warn(`Sarvam refused a cohort (${sent.res.status}): ${sent.why}`);
      throw new Error(`Sarvam refused the list (${sent.res.status}): ${sent.why}`);
    }
    const body = sent.body;
    const result = (body.result && typeof body.result === "object" ? body.result : {}) as Record<string, unknown>;
    const num = (v: unknown) => (typeof v === "number" ? v : null);
    return { cohortId: typeof body.cohort_id === "string" ? body.cohort_id : null, status: typeof body.status === "string" ? body.status : null, valid: num(result.valid_records), rejected: num(result.rejected_records), ...(withoutDetails && { withoutDetails }) };
  }
}
