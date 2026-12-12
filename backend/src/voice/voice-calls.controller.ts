import { wordClauses } from "../common/word-search";
import { BadGatewayException, Controller, Get, Header, NotFoundException, Param, Query, StreamableFile } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Throttle } from "@nestjs/throttler";
import { AuditAction, Role } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import { CurrentUser, Public, Roles, type AuthUser } from "../auth/auth.decorators";
import { PrismaService } from "../prisma/prisma.service";
import { callIds, recordingUrl as sarvamRecordingUrl } from "./sarvam-recording";
import { SHARE_DAYS, shareQuery, shareValid } from "./share-link";

/** Only a plain web address is ever offered as a recording link. */
const recordingOf = (payload: unknown): string | null => {
  const v = payload && typeof payload === "object" ? (payload as Record<string, unknown>).recording_url : null;
  return typeof v === "string" && /^https:\/\/\S+$/i.test(v) ? v : null;
};

/** The workspace key and ids the CRM needs to fetch a call's audio from Sarvam, or null until all three are set. */
function sarvamKeys(config: ConfigService) {
  const apiKey = config.get<string>("SARVAM_API_KEY")?.trim();
  const orgId = config.get<string>("SARVAM_ORG_ID")?.trim();
  const workspaceId = config.get<string>("SARVAM_WORKSPACE_ID")?.trim();
  return apiKey && orgId && workspaceId ? { apiKey, orgId, workspaceId } : null;
}

/** One call's audio, fetched from Sarvam with the server's key. The key never reaches the browser. */
async function sarvamAudio(sarvam: ReturnType<typeof sarvamKeys>, payload: unknown) {
  const ids = callIds(payload);
  if (!sarvam || !ids) throw new NotFoundException("Recordings are not set up yet, or this call has none");
  let res: Response;
  try {
    res = await fetch(sarvamRecordingUrl(sarvam, ids.appId, ids.interactionId), { headers: { "X-API-Key": sarvam.apiKey }, signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new BadGatewayException("Could not reach Sarvam. Try again in a moment.");
  }
  if (res.status === 404) throw new NotFoundException("Sarvam has no recording for this call (it may have been deleted)");
  if (!res.ok) throw new BadGatewayException(`Sarvam would not give the recording (${res.status})`);
  return new StreamableFile(Buffer.from(await res.arrayBuffer()), { type: res.headers.get("content-type") ?? "audio/wav" });
}

/** Staff view of the calls the AI phone agent made or took: what was said, what came of it, and the lead it made. */
@Controller("voice-calls")
@Roles(Role.ADMIN, Role.MANAGER)
export class VoiceCallsController {
  constructor(private prisma: PrismaService, private config: ConfigService, private audit: AuditService) {}

  private sarvam() {
    return sarvamKeys(this.config);
  }

  /** Whether a recording can be played: a link came with the call, or Sarvam is set up and the call carries its ids. */
  private hasRecording(payload: unknown) {
    return Boolean(recordingOf(payload)) || (this.sarvam() !== null && callIds(payload) !== null);
  }

  @Get()
  async list(@Query("search") search?: string, @Query("outcome") outcome?: string, @Query("page") page?: string) {
    const pageSize = 25;
    const p = Math.max(1, Number(page) || 1);
    const term = search?.trim().replace(/\D/g, "") ? search!.trim().replace(/\D/g, "").slice(-10) : "";
    const where = {
      ...(outcome ? { outcome } : {}),
      ...(term ? { phone: { contains: term } } : search?.trim() ? { AND: wordClauses(search, (w) => [{ summary: { contains: w, mode: "insensitive" as const } }, { transcript: { contains: w, mode: "insensitive" as const } }]) } : {}),
    };
    const [rows, total, grouped] = await Promise.all([
      this.prisma.voiceCall.findMany({ where, orderBy: { receivedAt: "desc" }, skip: (p - 1) * pageSize, take: pageSize, select: { id: true, receivedAt: true, phone: true, status: true, durationSec: true, outcome: true, leadId: true, summary: true, payload: true } }),
      this.prisma.voiceCall.count({ where }),
      this.prisma.voiceCall.groupBy({ by: ["outcome"], _count: { _all: true } }),
    ]);
    const leads = await this.prisma.lead.findMany({ where: { id: { in: rows.map((r) => r.leadId).filter((x): x is string => Boolean(x)) } }, select: { id: true, leadNo: true, name: true } });
    const byId = new Map(leads.map((l) => [l.id, l]));
    return {
      items: rows.map(({ payload, ...r }) => ({ ...r, hasRecording: this.hasRecording(payload), lead: r.leadId ? (byId.get(r.leadId) ?? null) : null })),
      total, page: p, pageSize,
      counts: Object.fromEntries(grouped.map((g) => [g.outcome, g._count._all])),
    };
  }

  @Get(":id")
  async one(@Param("id") id: string) {
    const call = await this.prisma.voiceCall.findUnique({ where: { id } });
    if (!call) throw new NotFoundException("Call not found");
    const lead = call.leadId ? await this.prisma.lead.findUnique({ where: { id: call.leadId }, select: { id: true, leadNo: true, name: true } }) : null;
    const { payload, ...rest } = call;
    return { ...rest, lead, recordingUrl: recordingOf(payload), recordingAvailable: this.hasRecording(payload) };
  }

  /** A link to this call's recording that works without sign-in for a few days, to pass on. */
  @Get(":id/share-link")
  async shareLink(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    const call = await this.prisma.voiceCall.findUnique({ where: { id }, select: { payload: true, phone: true } });
    if (!call) throw new NotFoundException("Call not found");
    if (!this.sarvam() || !callIds(call.payload)) throw new NotFoundException("Recordings are not set up yet, or this call has none");
    const { query } = shareQuery(this.config.getOrThrow<string>("JWT_SECRET"), id);
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "VoiceCall", entityId: id, entityLabel: `Recording link made for a call${call.phone ? ` ending ${call.phone.slice(-4)}` : ""}` });
    return { path: `/crm/api/shared-recordings/${encodeURIComponent(id)}?${query}`, days: SHARE_DAYS };
  }

  /** The call's audio for signed-in staff. */
  @Get(":id/recording")
  @Header("Cache-Control", "private, no-store")
  async recording(@Param("id") id: string) {
    const call = await this.prisma.voiceCall.findUnique({ where: { id }, select: { payload: true } });
    if (!call) throw new NotFoundException("Call not found");
    return sarvamAudio(this.sarvam(), call.payload);
  }
}

/** Opens one recording from a shared link: no sign-in, but only with an unexpired signature for that call. */
@Controller("shared-recordings")
export class SharedRecordingController {
  constructor(private prisma: PrismaService, private config: ConfigService) {}

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get(":id")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Robots-Tag", "noindex")
  // The app-wide rule blocks everything, which also stopped the browser's own player from loading the audio.
  @Header("Content-Security-Policy", "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'")
  async open(@Param("id") id: string, @Query("e") e?: string, @Query("s") s?: string) {
    if (!shareValid(this.config.getOrThrow<string>("JWT_SECRET"), id, e, s)) throw new NotFoundException("This link has expired or is not valid");
    const call = await this.prisma.voiceCall.findUnique({ where: { id }, select: { payload: true } });
    if (!call) throw new NotFoundException("This link has expired or is not valid");
    return sarvamAudio(sarvamKeys(this.config), call.payload);
  }
}
