import { BadGatewayException, BadRequestException, Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma, WhatsAppDirection, WhatsAppSender } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { SettingsService } from "../settings/settings.service";
import type { AuthUser } from "../auth/auth.decorators";
import { chatText, insightPrompt, parseInsight, type ChatTurn } from "./chat-insight";
import { ConversationsService } from "./conversations.service";
import { scrub } from "./intake/intake.service";

const MINUTE = 60_000;
/** The note is written once the customer has been quiet this long, so a chat in full swing is not read after every line. */
const QUIET_FOR = 3 * MINUTE;
/** Older chats are left alone unless someone asks on the chat itself. */
const LOOK_BACK = 7 * 24 * 60 * MINUTE;
const PER_TICK = 5;
/** A chat that could not be read is not asked about again for this long. */
const RETRY_AFTER = 60 * MINUTE;
/** "Hi" alone says nothing worth a note. */
const MIN_CUSTOMER_CHARS = 20;

@Injectable()
export class ChatInsightService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger("WhatsAppInsight");
  private timer?: NodeJS.Timeout;
  private running = false;
  private failed = new Map<string, number>();

  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
    private config: ConfigService,
    private conversations: ConversationsService,
  ) {}

  onModuleInit() {
    // Tests drive tick() themselves with a clock they control.
    if (process.env.NODE_ENV === "test") return;
    this.timer = setInterval(() => void this.tick().catch((e: Error) => this.log.error(e.message)), MINUTE);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private hasKey() {
    return Boolean(this.config.get<string>("OPENAI_API_KEY")?.trim());
  }

  /** Writes the notes that are due: chats with something new from the customer that have gone quiet. */
  async tick(now: Date = new Date()): Promise<number> {
    if (this.running || !this.settings.get<boolean>("whatsapp.chatInsights") || !this.hasKey()) return 0;
    this.running = true;
    try {
      const resting = [...this.failed].filter(([, at]) => now.getTime() - at < RETRY_AFTER).map(([id]) => id);
      const due = await this.prisma.whatsAppConversation.findMany({
        where: {
          id: { notIn: resting },
          // only customers: a team member's chat with the CRM assistant has no lead or file, and is never read here
          AND: [
            { OR: [{ leadId: { not: null } }, { applicationId: { not: null } }] },
            { OR: [{ insightUpTo: null }, { insightUpTo: { lt: this.prisma.whatsAppConversation.fields.lastInboundAt } }] },
          ],
          lastInboundAt: { gte: new Date(now.getTime() - LOOK_BACK), lte: new Date(now.getTime() - QUIET_FOR) },
        },
        select: { id: true },
        orderBy: { lastInboundAt: "desc" },
        take: PER_TICK,
      });
      let written = 0;
      for (const c of due) if ((await this.write(c.id, now)) === "written") written += 1;
      return written;
    } finally {
      this.running = false;
    }
  }

  /** The "read again" button on a chat. */
  async refresh(id: string, user: AuthUser) {
    const found = await this.prisma.whatsAppConversation.findFirst({ where: { id, ...this.conversations.scopeFor(user) }, select: { id: true, leadId: true, applicationId: true } });
    if (!found || (!found.leadId && !found.applicationId)) throw new BadRequestException("A note can only be written for a customer's chat");
    if (!this.settings.get<boolean>("whatsapp.chatInsights")) throw new BadRequestException("Chat notes are switched off in Settings");
    if (!this.hasKey()) throw new BadRequestException("The OpenAI key is not set on the server");
    const result = await this.write(id, new Date());
    if (result === "failed") throw new BadGatewayException("The chat could not be read just now. Try again in a little while.");
    if (result === "too-short") throw new BadRequestException("The customer has not written enough yet to summarise");
    return { ok: true };
  }

  async write(id: string, now: Date): Promise<"written" | "too-short" | "failed"> {
    try {
      const conversation = await this.prisma.whatsAppConversation.findUnique({
        where: { id },
        select: { lastInboundAt: true, lead: { select: { answers: { select: { label: true, value: true }, orderBy: { createdAt: "asc" } } } } },
      });
      if (!conversation) return "failed";
      const messages = await this.prisma.whatsAppMessage.findMany({
        where: { conversationId: id, body: { not: null } },
        orderBy: { createdAt: "desc" },
        take: 150,
        select: { direction: true, sender: true, body: true },
      });
      // Numbers a customer should never send are hidden before anything leaves the server.
      const turns: ChatTurn[] = messages.reverse().map((m) => ({
        who: m.direction === WhatsAppDirection.IN ? "customer" : m.sender === WhatsAppSender.STAFF ? "staff" : "ria",
        text: scrub(m.body!),
      }));
      const upTo = conversation.lastInboundAt ?? now;
      if (turns.filter((t) => t.who === "customer").reduce((n, t) => n + t.text.trim().length, 0) < MIN_CUSTOMER_CHARS) {
        await this.prisma.whatsAppConversation.update({ where: { id }, data: { insightUpTo: upTo } });
        return "too-short";
      }
      const saved = (conversation.lead?.answers ?? []).slice(0, 60).map((a) => scrub(`${a.label}: ${a.value}`.slice(0, 120)));
      const insight = parseInsight(await this.ask(insightPrompt(saved), chatText(turns)), turns);
      if (!insight) {
        this.failed.set(id, now.getTime());
        return "failed";
      }
      this.failed.delete(id);
      await this.prisma.whatsAppConversation.update({
        where: { id },
        data: { insight: insight as unknown as Prisma.InputJsonValue, insightAt: now, insightUpTo: upTo },
      });
      return "written";
    } catch (error) {
      this.failed.set(id, now.getTime());
      this.log.warn(`Could not summarise a chat: ${(error as Error).message.slice(0, 200)}`);
      return "failed";
    }
  }

  private async ask(system: string, chat: string): Promise<string | null> {
    const model = this.config.get<string>("WHATSAPP_AI_MODEL")?.trim() || "gpt-4.1-mini";
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${this.config.get<string>("OPENAI_API_KEY")}`, "content-type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: chat },
        ],
        max_completion_tokens: /^(gpt-5|o\d)/.test(model) ? 3000 : 900,
        response_format: { type: "json_object" },
        ...(/^(gpt-5|o\d)/.test(model) ? { reasoning_effort: "low" } : { temperature: 0 }),
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      this.log.warn(`OpenAI answered HTTP ${res.status}`);
      return null;
    }
    const body = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
    return body.choices?.[0]?.message?.content ?? null;
  }
}
