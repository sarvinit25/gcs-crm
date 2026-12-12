import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, HttpCode, Ip, Param, Patch, Post, Query, Req, Res } from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsObject, IsOptional, IsString, Length, Min, IsInt } from "class-validator";
import type { RawBodyRequest } from "@nestjs/common";
import type { Request, Response } from "express";
import { Role } from "@prisma/client";
import { CurrentUser, Public, Roles, type AuthUser } from "../auth/auth.decorators";
import { ChatInsightService } from "./chat-insight.service";
import { ConversationsService } from "./conversations.service";
import { InboundService } from "./inbound.service";
import { BriefsService } from "./briefs.service";
import { WHATSAPP_PROVIDER, type WhatsAppProvider } from "./whatsapp.provider";
import { Inject } from "@nestjs/common";

// ── Meta's webhook (public; every call is signature-checked) ─────────────────

@Controller("public/whatsapp")
export class WhatsAppWebhookController {
  constructor(private inbound: InboundService) {}

  @Public()
  @SkipThrottle()
  @Get("webhook")
  verify(@Query("hub.mode") mode: string, @Query("hub.verify_token") token: string, @Query("hub.challenge") challenge: string, @Res() res: Response) {
    const answer = this.inbound.handshake(mode, token, challenge);
    if (answer === null) return res.status(403).send("Forbidden");
    return res.status(200).type("text/plain").send(answer);
  }

  @Public()
  @SkipThrottle()
  @Post("webhook")
  @HttpCode(200)
  @Header("Content-Type", "text/plain")
  receive(@Req() req: RawBodyRequest<Request>) {
    if (!this.inbound.validSignature(req.rawBody, req.headers["x-hub-signature-256"] as string | undefined)) {
      throw new ForbiddenException("Bad signature");
    }
    // Read from the signed bytes rather than a bound body: Meta's payloads nest deeper than the
    // blanket input ceiling allows for ordinary forms, and the signature already vouches for them.
    let payload: unknown;
    try {
      payload = JSON.parse(req.rawBody!.toString("utf8"));
    } catch {
      throw new BadRequestException("Not JSON");
    }
    this.inbound.accept(payload);
    return "ok";
  }
}

// ── Inbox ────────────────────────────────────────────────────────────────────

class ListQuery {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsIn(["true", "false"]) needsHuman?: string;
  @IsOptional() @IsIn(["true", "false"]) archived?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
}

class BulkChatsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @IsString({ each: true }) ids: string[];
  @IsIn(["archive", "unarchive", "delete"]) action: "archive" | "unarchive" | "delete";
}

class ReplyDto {
  @IsOptional() @IsString() @Length(1, 4000) text?: string;
  @IsOptional() @IsString() templateId?: string;
  @IsOptional() @IsObject() variables?: Record<string, string>;
}

class StartChatDto {
  @IsString() @Length(6, 20) phone: string;
  @IsOptional() @IsString() @Length(1, 120) name?: string;
  @IsString() templateId: string;
  @IsOptional() @IsObject() variables?: Record<string, string>;
}

class NeedsHumanDto {
  @IsBoolean() needsHuman: boolean;
}

@Controller("whatsapp/conversations")
export class ConversationsController {
  constructor(
    private conversations: ConversationsService,
    private insights: ChatInsightService,
  ) {}

  @Get()
  list(@Query() q: ListQuery, @CurrentUser() user: AuthUser) {
    return this.conversations.list({ search: q.search, needsHuman: q.needsHuman === "true", archived: q.archived === "true", page: q.page }, user);
  }

  @Get("templates")
  templates() {
    return this.conversations.customerTemplates();
  }

  @Get("unread")
  unread(@CurrentUser() user: AuthUser) {
    return this.conversations.unreadTotal(user);
  }

  /** Archive, bring back or delete several chats at once (deleting is for Admin and Manager). */
  @Post("bulk")
  bulk(@Body() dto: BulkChatsDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.conversations.bulk(dto.ids, dto.action, user, ip);
  }

  @Post()
  start(@Body() dto: StartChatDto, @CurrentUser() user: AuthUser) {
    return this.conversations.startChat(dto, user);
  }

  @Get(":id")
  open(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.conversations.open(id, user);
  }

  @Post(":id/insight")
  insight(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.insights.refresh(id, user);
  }

  @Post(":id/messages")
  reply(@Param("id") id: string, @Body() dto: ReplyDto, @CurrentUser() user: AuthUser) {
    if (dto.text && dto.templateId) throw new BadRequestException("Send either a message or a template, not both");
    return this.conversations.reply(id, dto, user);
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body() dto: NeedsHumanDto, @CurrentUser() user: AuthUser) {
    return this.conversations.setNeedsHuman(id, dto.needsHuman, user);
  }
}

// ── Setup (admin) ────────────────────────────────────────────────────────────

class BriefDto {
  @IsIn(["morning", "evening"]) kind: "morning" | "evening";
}

@Controller("whatsapp/setup")
@Roles(Role.ADMIN)
export class WhatsAppSetupController {
  constructor(
    private briefs: BriefsService,
    @Inject(WHATSAPP_PROVIDER) private provider: WhatsAppProvider,
  ) {}

  @Get("status")
  async status() {
    const connection = await this.provider.connection();
    const has = (key: string) => Boolean(process.env[key]?.trim());
    return {
      connection,
      // What is set on the server, never the values themselves.
      credentials: {
        accessToken: has("WHATSAPP_ACCESS_TOKEN"),
        phoneNumberId: has("WHATSAPP_PHONE_NUMBER_ID"),
        wabaId: has("WHATSAPP_WABA_ID"),
        appSecret: has("WHATSAPP_APP_SECRET"),
        verifyToken: has("WHATSAPP_VERIFY_TOKEN"),
      },
      webhookPath: "/crm/api/public/whatsapp/webhook",
    };
  }

  @Post("briefs")
  sendBrief(@Body() dto: BriefDto) {
    return this.briefs.sendNow(dto.kind);
  }
}
