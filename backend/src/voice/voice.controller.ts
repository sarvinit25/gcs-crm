import { BadRequestException, Controller, Get, HttpCode, NotFoundException, Post, Query, Req, type RawBodyRequest } from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import { timingSafeEqual } from "crypto";
import type { Request } from "express";
import { Public } from "../auth/auth.decorators";
import { VoiceService } from "./voice.service";
import { PrismaService } from "../prisma/prisma.service";
import { cleanRules, rulesText, RULES_KEY } from "./outbound/call-rules";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Where the voice agent posts its end-of-call message. Public, so every request must carry the shared secret. */
@Controller("public/voice")
export class VoiceWebhookController {
  constructor(private voice: VoiceService, private prisma: PrismaService) {}

  /** Off until a secret is set, and indistinguishable from a missing page to anyone without it. */
  private check(req: Request, key?: string) {
    const secret = process.env.VOICE_WEBHOOK_SECRET;
    if (!secret || secret.length < 16) throw new NotFoundException();
    const given = (req.headers["x-webhook-secret"] as string | undefined) ?? key ?? "";
    if (!same(given, secret)) throw new NotFoundException();
  }

  /** The office's call rules, which the agent in Sarvam fetches as each call starts (inbound and outbound). */
  @Public()
  @SkipThrottle()
  @Get("rules")
  async rules(@Req() req: Request, @Query("key") key?: string) {
    this.check(req, key);
    const saved = cleanRules((await this.prisma.setting.findUnique({ where: { key: RULES_KEY } }))?.value);
    return { call_rules: rulesText(saved.rules) || "There are no extra office rules today." };
  }

  @Public()
  @SkipThrottle()
  @Post("sarvam")
  @HttpCode(200)
  async receive(@Req() req: RawBodyRequest<Request>, @Query("key") key?: string) {
    this.check(req, key);

    // Read the bytes directly: call transcripts nest deeper than the blanket input ceiling allows for forms.
    let payload: unknown;
    try {
      payload = JSON.parse(req.rawBody!.toString("utf8"));
    } catch {
      throw new BadRequestException("Not JSON");
    }
    const { outcome } = await this.voice.accept(payload);
    return { ok: true, outcome };
  }
}
