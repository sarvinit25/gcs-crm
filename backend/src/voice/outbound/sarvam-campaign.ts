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
    return (this.config.get<string>("SARVAM_OUTBOUND_VARIABLES")?.trim() || "customer_name,city,loan_interest,loan_amount").split(",").map((v) => v.trim()).filter(Boolean);
  }

  async stream(name: string, users: StreamUser[]): Promise<Streamed> {
    const s = this.settings();
    if (!s) throw new Error("The Sarvam campaign is not set up on the server (SARVAM_API_KEY, SARVAM_ORG_ID, SARVAM_WORKSPACE_ID and SARVAM_CAMPAIGN_ID)");
    const res = await fetch(`${BASE}/orgs/${s.orgId}/workspaces/${s.workspaceId}/campaigns/${s.campaignId}/cohorts/stream`, {
      method: "POST",
      headers: { "content-type": "application/json", "X-API-Key": s.apiKey },
      body: JSON.stringify({ name: name.replace(/[^A-Za-z0-9 _-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 50) || "batch", users }),
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      this.log.warn(`Sarvam refused a cohort (${res.status})`);
      throw new Error(`Sarvam refused the list (${res.status}): ${String(body.message ?? body.detail ?? "no reason given").slice(0, 200)}`);
    }
    const result = (body.result && typeof body.result === "object" ? body.result : {}) as Record<string, unknown>;
    const num = (v: unknown) => (typeof v === "number" ? v : null);
    return { cohortId: typeof body.cohort_id === "string" ? body.cohort_id : null, status: typeof body.status === "string" ? body.status : null, valid: num(result.valid_records), rejected: num(result.rejected_records) };
  }
}
