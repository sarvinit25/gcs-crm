import { BadRequestException, Controller, Get, Param, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import { Readable } from "node:stream";
import { PrismaService } from "../prisma/prisma.service";
import { Role } from "@prisma/client";
import { Roles } from "../auth/auth.decorators";
import { periodRange, resolveRange } from "../common/date.util";
import { PlivoClient } from "./plivo.client";
import { summarise } from "./telephony-stats";

/** A query-string number kept inside sane limits, or the fallback when it is missing or not a number. */
function clampInt(raw: string | undefined, min: number, max: number, fallback: number) {
  const n = Math.round(Number(raw));
  return raw === undefined || raw === "" || !Number.isFinite(n) ? fallback : Math.min(max, Math.max(min, n));
}

@Controller("telephony")
@Roles(Role.ADMIN, Role.MANAGER)
export class TelephonyController {
  constructor(private plivo: PlivoClient, private prisma: PrismaService) {}

  /** Whether Plivo credentials are set on the server (never the values). */
  @Get("status")
  status() {
    return { configured: this.plivo.configured };
  }

  /** What is left on the Plivo account, read live from Plivo. Always answers: a failed reading says why instead of an error page. */
  @Get("balance")
  balance(@Query("fresh") fresh?: string) {
    return this.plivo.balance(fresh === "true");
  }

  /** Telecaller numbers for a period, read live from Plivo's call records. */
  @Get("stats")
  async stats(
    @Query("range") range?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("direction") direction?: string,
    @Query("minSeconds") minSeconds?: string,
    @Query("top") top?: string,
  ) {
    // Plivo has no "all time", so the default is the last 30 days and an open-ended window is capped at a year.
    const resolved = resolveRange({ range: range && range !== "all" ? range : from || to ? undefined : "30d", from, to });
    const end = resolved.to ?? new Date();
    const start = resolved.from ?? periodRange("30d").from!;
    if (start > end) throw new BadRequestException("The start date is after the end date");
    if (end.getTime() - start.getTime() > 366 * 86_400_000) throw new BadRequestException("Choose a period of a year or less");

    const { calls, partial } = await this.plivo.calls(start, end);
    const wanted = direction === "inbound" || direction === "outbound" ? direction : undefined;
    return {
      ...summarise(wanted ? calls.filter((c) => c.direction === wanted) : calls, {
        minSeconds: clampInt(minSeconds, 1, 600, 1),
        topNumbers: clampInt(top, 3, 50, 10),
      }),
      from: start.toISOString(),
      to: end.toISOString(),
      partial,
    };
  }

  /** Plivo call recordings for a period, each tied to its call (direction, number) and to a lead when the number matches one. */
  @Get("recordings")
  async recordings(@Query("range") range?: string, @Query("from") from?: string, @Query("to") to?: string) {
    const resolved = resolveRange({ range: range && range !== "all" ? range : from || to ? undefined : "7d", from, to });
    const end = resolved.to ?? new Date();
    const start = resolved.from ?? periodRange("7d").from!;
    if (start > end) throw new BadRequestException("The start date is after the end date");
    if (end.getTime() - start.getTime() > 93 * 86_400_000) throw new BadRequestException("Choose a period of three months or less");

    const [{ recordings, partial }, { calls }] = await Promise.all([this.plivo.recordings(start, end), this.plivo.calls(start, end).catch(() => ({ calls: [] }))]);
    const byUuid = new Map(calls.filter((c) => c.uuid).map((c) => [c.uuid!, c]));
    const last10 = (v: string) => v.replace(/\D/g, "").slice(-10);
    const numbers = [...new Set(recordings.map((r) => byUuid.get(r.callUuid)?.customerNumber).filter(Boolean).map((v) => last10(v!)).filter((v) => v.length === 10))];
    const leads = numbers.length
      ? await this.prisma.lead.findMany({ where: { OR: numbers.map((n) => ({ phone: { endsWith: n } })) }, select: { id: true, name: true, phone: true }, take: 500 })
      : [];
    return {
      partial,
      recordings: recordings.slice(0, 300).map((r) => {
        const call = byUuid.get(r.callUuid);
        const n = call ? last10(call.customerNumber) : "";
        const lead = n.length === 10 ? leads.find((l) => last10(l.phone) === n) : undefined;
        return {
          id: r.id,
          at: (r.at ?? call?.at)?.toISOString() ?? null,
          seconds: r.seconds,
          direction: call?.direction ?? null,
          number: call?.customerNumber ?? null,
          lead: lead ? { id: lead.id, name: lead.name } : null,
        };
      }),
    };
  }

  /** Plivo's direct link to one recording, for staff to open or pass on. */
  @Get("recordings/:id/link")
  async link(@Param("id") id: string) {
    return { url: (await this.plivo.recordingLink(id)).toString() };
  }

  /** Streams one recording's audio from Plivo so it can be played in the CRM. */
  @Get("recordings/:id/audio")
  async audio(@Param("id") id: string, @Res() res: Response) {
    const a = await this.plivo.recordingAudio(id);
    res.setHeader("Content-Type", a.type);
    if (a.length) res.setHeader("Content-Length", a.length);
    res.setHeader("Cache-Control", "private, no-store");
    Readable.fromWeb(a.body as never).pipe(res);
  }
}
