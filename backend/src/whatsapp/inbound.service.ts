import { HttpException, Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { createHmac, timingSafeEqual } from "crypto";
import { Role, WhatsAppContactKind, WhatsAppMessageStatus, WhatsAppSender } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { SettingsService } from "../settings/settings.service";
import { LeadsService } from "../leads/leads.service";
import { AssistantService, type ChatMessage as ChatTurn } from "../assistant/assistant.service";
import { ConversationsService } from "./conversations.service";
import { IntakeService } from "./intake/intake.service";
import { FILE_ACK_QUIET_MS, OPT_OUT } from "./intake/chat-signals";
import { DocumentAskService } from "./document-ask.service";
import { ASKS_FOR_LIST } from "./doc-identify";
import { MediaService, type SavedFile } from "./media.service";
import { CaLegalDesk } from "./ca-legal.service";
import { asksForService } from "./ca-legal";
import { WHATSAPP_PROVIDER, type Interactive, type WhatsAppProvider } from "./whatsapp.provider";
import { contactKey, toWaId } from "./phone";
import { STAGE_LABEL } from "./templates.util";
import { LoanProfileService } from "../loan-profile/loan-profile.service";
import { EventsService } from "../events/events.service";

type Incoming = {
  id: string;
  from: string;
  type: string;
  /** The id of the button or list row the customer tapped, when they tapped rather than typed. */
  replyId?: string;
  /** WhatsApp's id for a file the customer sent, with the name and caption they gave it. */
  mediaId?: string;
  fileName?: string;
  caption?: string;
  body: string | null;
  name: string | null;
  at: Date;
};

const env = (key: string) => process.env[key]?.trim() || "";

/** What the inbox shows for a message that carries no text, so staff see what arrived and not a blank line. */
export function describeOther(type: string, problem?: string | null): string {
  switch (type) {
    case "image": return "📎 Photo";
    case "document": return "📎 File";
    case "audio": return "🎤 Voice message";
    case "video": return "🎥 Video";
    case "sticker": return "Sticker";
    case "location": return "📍 Location";
    case "contacts": return "👤 Contact card";
    case "reaction": return "Reaction";
    case "order": return "🛒 Order";
    case "button": return "Button reply";
    case "unsupported": return `⚠️ Message WhatsApp did not pass on${problem ? ` (${problem})` : ""}. Check it on the business phone.`;
    default: return `Message of type "${type}"`;
  }
}
const MAX_REPLY = 3500;
const MAX_TURNS = 12;

const STATUS_MAP: Record<string, WhatsAppMessageStatus> = {
  sent: WhatsAppMessageStatus.SENT,
  delivered: WhatsAppMessageStatus.DELIVERED,
  read: WhatsAppMessageStatus.READ,
  failed: WhatsAppMessageStatus.FAILED,
};

/**
 * Everything that arrives from Meta: the handshake, the signature check, and
 * what to do with each message. Customers get the chatbot or a person; staff
 * get the CRM assistant, limited to what their own login could see.
 */
@Injectable()
export class InboundService {
  private readonly log = new Logger("WhatsAppInbound");
  /** Meta wants a quick 200, so messages are handled after the reply. Tests wait on this. */
  private pending = new Set<Promise<void>>();
  /** A team member's running chat with the assistant, forgotten after the idle timeout. */
  private memory = new Map<string, { turns: ChatTurn[]; at: number }>();
  /** When each chat was last told its file had arrived. */
  private fileAcks = new Map<string, number>();

  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
    private conversations: ConversationsService,
    private leads: LeadsService,
    private assistant: AssistantService,
    private intake: IntakeService,
    private media: MediaService,
    private caLegal: CaLegalDesk,
    private profile: LoanProfileService,
    @Inject(WHATSAPP_PROVIDER) private provider: WhatsAppProvider,
    @Optional() private events?: EventsService,
    @Optional() private documentsAsk?: DocumentAskService,
  ) {}

  /**
   * The chat needs a person: it shows as "Needs me" in the inbox, and the first time it does the team is emailed (the people set
   * in Settings -> Alerts, and the officer handling the lead if there is one), so a customer who asks for help is not left waiting
   * unseen. Said once per time the chat is handed over, not on every message.
   */
  private async flagForPerson(conversation: { id: string; leadId: string | null; needsHuman: boolean }, note: string) {
    await this.prisma.whatsAppConversation.update({ where: { id: conversation.id }, data: { needsHuman: true } });
    if (!conversation.needsHuman && conversation.leadId) {
      this.events?.emit("FOLLOW_UP_NEEDED", { leadId: conversation.leadId, why: "whatsapp-human", note: `On WhatsApp: ${note.replace(/\s+/g, " ").trim().slice(0, 300)}` });
    }
  }

  idle() {
    return Promise.all([...this.pending]).then(() => undefined);
  }

  /** Meta's one-time check when the webhook address is saved. Returns the challenge, or null to refuse. */
  handshake(mode?: string, token?: string, challenge?: string) {
    const expected = env("WHATSAPP_VERIFY_TOKEN");
    if (mode !== "subscribe" || !expected || !token) return null;
    const a = Buffer.from(token);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b) ? (challenge ?? "") : null;
  }

  /** Meta signs every call with the app secret. Without a secret on the server nothing is accepted. */
  validSignature(raw: Buffer | undefined, header: string | undefined) {
    const secret = env("WHATSAPP_APP_SECRET");
    if (!secret || !raw || !header?.startsWith("sha256=")) return false;
    const expected = createHmac("sha256", secret).update(raw).digest("hex");
    const given = header.slice(7);
    return given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  }

  /**
   * Messages from one customer are handled one after another. Two typed in quick succession (or a tap and a typed answer) used
   * to be worked on at the same time, each from the same saved answers, so each asked the next question: it came twice.
   */
  private lanes = new Map<string, Promise<void>>();

  private laneOf(payload: unknown): string {
    const from = ((payload as { entry?: { changes?: { value?: { messages?: { from?: string }[] } }[] }[] } | null)?.entry ?? [])
      .flatMap((e) => e.changes ?? [])
      .flatMap((c) => c.value?.messages ?? [])
      .find((m) => m.from)?.from;
    return from ?? "other";
  }

  accept(payload: unknown) {
    const lane = this.laneOf(payload);
    const behind = this.lanes.get(lane) ?? Promise.resolve();
    const work: Promise<void> = behind
      .then(() => this.process(payload))
      .catch((err: Error) => this.log.error(`Could not handle a WhatsApp call: ${err.message}`))
      .finally(() => {
        this.pending.delete(work);
        if (this.lanes.get(lane) === work) this.lanes.delete(lane);
      });
    this.lanes.set(lane, work);
    this.pending.add(work);
  }

  private async process(payload: unknown) {
    const entries = ((payload as { entry?: unknown[] } | null)?.entry ?? []) as {
      changes?: { value?: Record<string, unknown> }[];
    }[];
    for (const change of entries.flatMap((e) => e.changes ?? [])) {
      const value = change.value ?? {};
      const metadata = value.metadata as { phone_number_id?: string } | undefined;
      const ours = env("WHATSAPP_PHONE_NUMBER_ID");
      // A call about a different number (another app on the same webhook) is not ours to answer.
      if (ours && metadata?.phone_number_id && metadata.phone_number_id !== ours) {
        this.log.warn("Ignored a call for a different WhatsApp number id");
        continue;
      }

      for (const status of (value.statuses as { id?: string; status?: string; errors?: { title?: string; message?: string }[] }[] | undefined) ?? []) {
        const mapped = status.id && status.status ? STATUS_MAP[status.status] : undefined;
        if (mapped && status.id) await this.conversations.recordStatus(status.id, mapped, status.errors?.[0]?.title ?? status.errors?.[0]?.message);
      }

      const names = new Map<string, string>(
        ((value.contacts as { wa_id?: string; profile?: { name?: string } }[] | undefined) ?? []).map((c) => [c.wa_id ?? "", c.profile?.name ?? ""]),
      );
      type Tap = { id?: string; title?: string };
      type Media = { id?: string; filename?: string; caption?: string };
      type Problem = { code?: number; title?: string; message?: string; error_data?: { details?: string } };
      for (const m of (value.messages as { id?: string; from?: string; type?: string; timestamp?: string; text?: { body?: string }; interactive?: { button_reply?: Tap; list_reply?: Tap }; document?: Media; image?: Media; video?: Media; audio?: Media; errors?: Problem[] }[] | undefined) ?? []) {
        if (!m.id || !m.from) continue;
        const tap = m.type === "interactive" ? (m.interactive?.button_reply ?? m.interactive?.list_reply) : undefined;
        const media = m.type === "document" ? m.document : m.type === "image" ? m.image : m.type === "video" ? m.video : m.type === "audio" ? m.audio : undefined;
        const why = m.errors?.[0];
        const problem = why ? [why.code, why.title ?? why.message].filter(Boolean).join(" ") : null;
        if (m.type === "unsupported" || m.type === "unknown" || !m.type) {
          // Meta passes no content for these, only a reason: keep the reason in the log so a pattern can be seen.
          this.log.warn(`WhatsApp passed on a message it could not deliver (type ${m.type ?? "none"}): ${problem ?? "no reason given"}${why?.error_data?.details ? ` - ${why.error_data.details}` : ""}`);
        }
        await this.handleMessage({
          id: m.id,
          from: m.from,
          type: m.type ?? "unknown",
          ...(tap?.id ? { replyId: tap.id } : {}),
          ...(media?.id ? { mediaId: media.id, fileName: media.filename, caption: media.caption } : {}),
          body: m.type === "text" ? (m.text?.body ?? "") : tap ? (tap.title ?? "") : media ? (media.caption || (m.type === "video" || m.type === "audio" ? describeOther(m.type, null) : `📎 ${media.filename ?? (m.type === "image" ? "Photo" : "File")}`)) : describeOther(m.type ?? "unknown", problem),
          name: names.get(m.from) || null,
          at: m.timestamp ? new Date(Number(m.timestamp) * 1000) : new Date(),
        });
      }
    }
  }

  private async say(phone: string, text: string) {
    try {
      return await this.provider.sendText(toWaId(phone), text.slice(0, MAX_REPLY));
    } catch (err) {
      this.log.error(`Could not reply on WhatsApp: ${(err as Error).message}`);
      return null;
    }
  }

  /** Sends a tap-to-choose message; if WhatsApp refuses it, sends the same question as plain text with the choices listed. */
  private async sayOptions(phone: string, content: Interactive) {
    try {
      return await this.provider.sendInteractive(toWaId(phone), content);
    } catch (err) {
      this.log.warn(`Could not send a tap-to-choose message, sending text instead: ${(err as Error).message}`);
      const choices = content.kind === "buttons" ? content.buttons.map((b) => b.title) : content.rows.map((r) => r.title);
      return this.say(phone, `${content.body}\n\n${choices.map((c) => `- ${c}`).join("\n")}`);
    }
  }

  private async findEmployee(phone: string) {
    const staff = await this.prisma.user.findMany({
      where: { active: true, phone: { not: null } },
      select: { id: true, name: true, email: true, role: true, phone: true },
    });
    return staff.find((u) => contactKey(u.phone) === phone) ?? null;
  }

  private async handleMessage(m: Incoming) {
    const phone = contactKey(m.from);
    if (!phone) return;

    const employee = await this.findEmployee(phone);
    if (employee) return this.handleEmployee(employee, phone, m);
    return this.handleCustomer(phone, m);
  }

  // ── Team members ────────────────────────────────────────────

  private async handleEmployee(user: { id: string; name: string; email: string; role: Role }, phone: string, m: Incoming) {
    if (!this.settings.get<boolean>("whatsapp.chatbotEnabled")) return;
    const text = m.body?.trim();
    if (m.type !== "text" || !text) {
      await this.say(phone, "I can only read text messages. Send your question as text, or reply *help*.");
      return;
    }

    const lower = text.toLowerCase();
    if (["help", "menu", "commands", "?"].includes(lower)) {
      await this.say(
        phone,
        [
          "I'm the GCS CRM assistant. Ask me anything about your files and leads in plain English or Hinglish, for example:",
          "- How many active files?",
          "- Aaj kitne follow-ups due hain?",
          "- Status of GCS-2026-0042",
          "",
          "*reset* or *clear* — start a fresh conversation",
          "*cancel* or *exit* — stop the current question",
          "*help* — show this list",
          "I only show what your own login can see.",
        ].join("\n"),
      );
      return;
    }
    if (["reset", "clear", "cancel", "exit", "new"].includes(lower)) {
      this.memory.delete(user.id);
      await this.say(phone, "Done — we're starting fresh. What would you like to know?");
      return;
    }

    const timeoutMs = this.settings.get<number>("whatsapp.sessionTimeoutMinutes") * 60_000;
    const kept = this.memory.get(user.id);
    const turns = kept && Date.now() - kept.at < timeoutMs ? kept.turns : [];
    turns.push({ role: "user", content: text.slice(0, 2000) });

    try {
      const { reply, raw } = await this.assistant.ask(turns.slice(-MAX_TURNS), { id: user.id, name: user.name, email: user.email, role: user.role });
      // The person gets `reply`; what is remembered for the next question is `raw`, which still holds the
      // placeholders — revealed identity details must never be sent back to the AI provider.
      turns.push({ role: "assistant", content: raw });
      this.memory.set(user.id, { turns: turns.slice(-MAX_TURNS), at: Date.now() });
      await this.say(phone, reply);
    } catch (err) {
      // "Not set up", "daily limit" and the like are written for people, so they are passed on as they are.
      const message = err instanceof HttpException ? String((err.getResponse() as { message?: string }).message ?? err.message) : "Something went wrong. Please try again.";
      await this.say(phone, message);
    }
  }

  // ── Customers ───────────────────────────────────────────────

  /**
   * Has the bot already answered in this chat since `since`? One customer message must get one reply: if another run got there
   * first (whatever made two runs happen), this one stays quiet rather than ask the same question a second time.
   */
  private async repliedSince(conversationId: string, since: Date): Promise<boolean> {
    const row = await this.prisma.whatsAppMessage.findFirst({
      where: { conversationId, sender: WhatsAppSender.BOT, createdAt: { gt: since } },
      select: { id: true },
    });
    return Boolean(row);
  }

  private async handleCustomer(phone: string, m: Incoming) {
    const startedAt = new Date();
    const recorded = await this.conversations.recordInbound({
      phone,
      name: m.name,
      waMessageId: m.id,
      type: m.type,
      body: m.body,
      at: m.at,
    });
    if (!recorded) return; // Meta delivered it twice
    let conversation = recorded.conversation;

    // Someone new writing in is an enquiry: it becomes a lead, so it is followed up like any other.
    if (!conversation.leadId && !conversation.applicationId && /^[6-9]\d{9}$/.test(phone)) {
      const lead = await this.leads.intake({ name: m.name && m.name.trim().length >= 2 ? m.name.trim() : "WhatsApp enquiry", phone, source: "whatsapp" } as never);
      conversation = await this.prisma.whatsAppConversation.update({
        where: { id: conversation.id },
        data: { leadId: lead.id, kind: WhatsAppContactKind.CUSTOMER },
      });
    }

    // Every photo, video, voice note and file is kept on the lead the moment it arrives, whoever is answering: a chat that
    // is waiting for a person, or a bot that is switched off, must not lose what the customer sent.
    let kept: SavedFile | null = null;
    if (m.mediaId) {
      kept = await this.media.save({
        leadId: conversation.leadId,
        applicationId: conversation.applicationId,
        conversationId: conversation.id,
        messageId: recorded.message.id,
        mediaId: m.mediaId,
        fileName: m.fileName,
        caption: m.caption,
      });
    }

    if (!this.settings.get<boolean>("whatsapp.chatbotEnabled") || conversation.needsHuman) return;

    const text = (m.body ?? "").trim().toLowerCase();
    const company = this.settings.get<string>("org.name") || "Growth Capital Services";
    let reply: string | null = null;
    let flag = false;
    const firstName = conversation.name ? conversation.name.split(" ")[0]! : null;
    // The older fixed questionnaire answers these words only when Ria is off: with her on, "continue" belongs to her chat.
    const wantsProfile = !this.intake.enabled() && /^(apply|start|continue|resume|loan details|my details|loan profile|apply for (a )?loan)$/.test(text);
    const inProfile = !this.intake.enabled() && conversation.profileState === "active" && m.type === "text";

    // Ria, when switched on, takes the conversation: she asks the website's questions and saves the answers on the lead.
    // "status" and a request for a person still work as before. If she cannot answer, the lines below take over.
    const wantsPerson = /^(agent|human|person|callback|call me|talk to)\b/.test(text);
    // "Stop messaging me" is obeyed at once: one short goodbye, and nothing more is sent by the assistant.
    if (m.type === "text" && !inProfile && OPT_OUT.test(m.body ?? "")) {
      await this.flagForPerson(conversation, `Asked us to stop messaging: ${m.body ?? ""}`);
      const bye = "Understood. We will not send you any more questions here. If you need help later, just send us a message.";
      const sent = await this.say(phone, bye);
      if (sent) await this.conversations.recordOutbound({ conversationId: conversation.id, sender: WhatsAppSender.BOT, type: "text", body: bye, waMessageId: sent.waMessageId });
      return;
    }
    // "Which documents do you need?" is answered with the list for their loan, less what has already arrived.
    if (m.type === "text" && !inProfile && conversation.leadId && this.documentsAsk && ASKS_FOR_LIST.test(m.body ?? "")) {
      const list = await this.documentsAsk.message(conversation.leadId);
      if (list) {
        const sent = await this.say(phone, list);
        if (sent) await this.conversations.recordOutbound({ conversationId: conversation.id, sender: WhatsAppSender.BOT, type: "text", body: list, waMessageId: sent.waMessageId });
        return;
      }
    }
    const typedOrTapped = m.type === "text" || (m.type === "interactive" && Boolean(m.replyId));
    // Someone asking about GST, ITR, an agreement or a title check is not asking about a loan. The CA & Legal desk answers,
    // takes down what they need, and hands the chat to the team.
    // Part way through a loan form, a short reply that answers the open question stays with the form.
    const midForm = m.type === "text" && conversation.leadId && this.intake.enabled() ? await this.intake.isMidForm(conversation.leadId) : false;
    if (m.type === "text" && conversation.leadId && !wantsPerson && !inProfile && !wantsProfile && !(midForm && !asksForService(m.body ?? ""))) {
      const desk = await this.caLegal.handle(conversation.leadId, m.body ?? "");
      if (desk) {
        void this.provider.showTyping(m.id);
        if (desk.handoff) await this.flagForPerson(conversation, m.body ?? "");
        const sent = await this.say(phone, desk.reply);
        if (sent) await this.conversations.recordOutbound({ conversationId: conversation.id, sender: WhatsAppSender.BOT, type: "text", body: desk.reply, waMessageId: sent.waMessageId });
        return;
      }
    }
    // A file, photo or voice note: Ria says kindly she cannot open it and carries on, instead of going quiet.
    if (["document", "image", "video", "audio", "sticker"].includes(m.type) && !wantsPerson && !inProfile && !wantsProfile && this.intake.enabled()) {
      void this.provider.showTyping(m.id);
      // Everything they send is kept on the lead (above). Nothing is read out of it here.
      let kind = m.type;
      if (kept) kind = kept.saved ? (kept.locked ? "saved_locked" : `saved_${m.type}`) : `not_saved_${kept.reason}`;
      // A saved file is answered once the files stop coming: what arrived, and what the loan still needs.
      if (kept?.saved && !kept.locked && this.documentsAsk && conversation.leadId) {
        this.documentsAsk.arrived(conversation.id, conversation.leadId, kept.kind ?? null, async (text) => {
          const sent = await this.say(phone, text);
          if (sent) await this.conversations.recordOutbound({ conversationId: conversation.id, sender: WhatsAppSender.BOT, type: "text", body: text, waMessageId: sent.waMessageId });
        });
        return;
      }
      // Many files sent together get one "received", not one each; a file that failed or is locked is always spoken about.
      if (kept?.saved && !kept.locked) {
        const last = this.fileAcks.get(conversation.id) ?? 0;
        this.fileAcks.set(conversation.id, Date.now());
        if (Date.now() - last < FILE_ACK_QUIET_MS) return;
      }
      const ai = await this.intake.reply({ id: conversation.id, leadId: conversation.leadId, name: conversation.name }, undefined, kind);
      if (ai.text) {
        const sent = ai.options ? await this.sayOptions(phone, ai.options) : await this.say(phone, ai.text);
        if (sent) {
          const offered = ai.options ? (ai.options.kind === "buttons" ? ai.options.buttons.map((b) => b.title) : ai.options.rows.map((r) => r.title)) : [];
          const body = offered.length ? `${ai.text}\n\n${offered.map((t) => `▫ ${t}`).join("\n")}` : ai.text;
          await this.conversations.recordOutbound({ conversationId: conversation.id, sender: WhatsAppSender.BOT, type: "text", body, waMessageId: sent.waMessageId });
        }
        return;
      }
    }
    if (typedOrTapped && text !== "status" && !wantsPerson && !inProfile && !wantsProfile && this.intake.enabled()) {
      // blue ticks and "typing..." while the answer is being written, so it feels like a person
      void this.provider.showTyping(m.id);
      const ai = await this.intake.reply({ id: conversation.id, leadId: conversation.leadId, name: conversation.name }, m.replyId);
      if (ai.silent) return;
      if (ai.text && (await this.repliedSince(conversation.id, startedAt))) {
        this.log.warn(`A reply to ${phone.slice(-4)} was already sent while this one was being written: not sending it twice`);
        return;
      }
      if (ai.text) {
        if (ai.handoff) await this.flagForPerson(conversation, m.body ?? "");
        const sent = ai.options ? await this.sayOptions(phone, ai.options) : await this.say(phone, ai.text);
        if (sent) {
          // staff see the choices that were offered under the message
          const offered = ai.options ? (ai.options.kind === "buttons" ? ai.options.buttons.map((b) => b.title) : ai.options.rows.map((r) => r.title)) : [];
          const body = offered.length ? `${ai.text}\n\n${offered.map((t) => `▫ ${t}`).join("\n")}` : ai.text;
          await this.conversations.recordOutbound({ conversationId: conversation.id, sender: WhatsAppSender.BOT, type: "text", body, waMessageId: sent.waMessageId });
        }
        return;
      }
    }

    if (inProfile && /^(stop|pause|later|cancel|exit|quit)$/.test(text)) {
      await this.prisma.whatsAppConversation.update({ where: { id: conversation.id }, data: { profileState: null } });
      reply = "No problem — your answers so far are saved. Type *apply* whenever you'd like to continue.";
    } else if (inProfile && /^(agent|human|person|callback|call me|talk to.*)$/.test(text)) {
      await this.prisma.whatsAppConversation.update({ where: { id: conversation.id }, data: { profileState: null } });
      reply = "Of course — a team member will message you here shortly.";
      flag = true;
    } else if ((inProfile || wantsProfile) && conversation.leadId) {
      reply = await this.profileTurn(conversation.id, conversation.leadId, firstName, inProfile ? (m.body ?? "") : null);
    } else if (m.type === "unsupported") {
      reply = "Sorry, that kind of message does not reach us on WhatsApp (for example a poll, a one-time photo or a call). Please type your message, or send it as a normal photo or PDF, and a team member will reply here shortly.";
      flag = true;
    } else if (m.type !== "text") {
      reply = "Thank you — we've received it. A team member will look at it and reply here shortly.";
      flag = true;
    } else if (/^(hi+|hello+|hey+|hlo|namaste|namaskar|good (morning|afternoon|evening))\b/.test(text)) {
      reply = `Hello${conversation.name ? ` ${conversation.name.split(" ")[0]}` : ""}! Welcome to ${company}. You can type:\n- *apply* — to share your loan details\n- *status* — to see where your loan file stands\n- *agent* — to talk to a team member\n- *help* — to see this list again`;
    } else if (["help", "menu", "commands"].includes(text)) {
      reply = "You can type:\n- *apply* — share your loan details\n- *status* — where your loan file stands\n- *agent* — talk to a team member\n- anything else, and a team member will reply";
    } else if (text === "status") {
      reply = await this.statusFor(phone);
    } else if (/^(agent|human|person|callback|call me|talk to)\b/.test(text)) {
      reply = "Of course — a team member will message you here shortly.";
      flag = true;
    } else {
      // The bot answers the commands above; anything else is for a person. It says so once, not on every message.
      const timeoutMs = this.settings.get<number>("whatsapp.sessionTimeoutMinutes") * 60_000;
      const recentBot = await this.prisma.whatsAppMessage.findFirst({
        where: { conversationId: conversation.id, sender: WhatsAppSender.BOT, createdAt: { gte: new Date(Date.now() - timeoutMs) } },
        select: { id: true },
      });
      if (!recentBot) reply = "Thanks for your message. A team member will reply here shortly. Meanwhile, type *status* to check your loan file.";
      flag = true;
    }

    if (flag) await this.flagForPerson(conversation, m.body ?? (m.type ? `(a ${m.type})` : ""));
    if (reply) {
      const sent = await this.say(phone, reply);
      if (sent) {
        await this.conversations.recordOutbound({ conversationId: conversation.id, sender: WhatsAppSender.BOT, type: "text", body: reply, waMessageId: sent.waMessageId });
      }
    }
  }

  /**
   * One turn of the loan profile interview. With no reply it starts (or resumes) and asks the next question;
   * with a reply it reads it against the question that was asked. Wording may come from the AI, but only a
   * valid answer from the form is ever stored.
   */
  private async profileTurn(conversationId: string, leadId: string, firstName: string | null, reply: string | null): Promise<string> {
    if (reply === null) {
      const q = await this.profile.question(leadId, firstName);
      if (!q) return "We already have all the details we need. A team member will get back to you shortly.";
      await this.prisma.whatsAppConversation.update({ where: { id: conversationId }, data: { profileState: "active" } });
      const intro = "Happy to help. I'll ask a few short questions so our experts can understand your requirement. You can type *stop* any time and continue later.\n\n";
      return intro + q.text;
    }
    const result = await this.profile.step(leadId, reply, { firstName });
    if (!result.nextKey) await this.prisma.whatsAppConversation.update({ where: { id: conversationId }, data: { profileState: null } });
    return result.reply;
  }

  /** Where this number's files stand. Only the stage is shared — nothing about amounts or other people. */
  private async statusFor(phone: string) {
    const applicants = await this.prisma.applicant.findMany({
      where: { phone, application: { archivedAt: null } },
      orderBy: { application: { createdAt: "desc" } },
      take: 3,
      select: { application: { select: { seq: true, createdAt: true, status: true, loanProduct: { select: { name: true } } } } },
    });
    if (applicants.length) {
      const lines = applicants.map(
        (a) => `- ${this.settings.applicationNo(a.application.seq, a.application.createdAt)} (${a.application.loanProduct.name}): ${STAGE_LABEL[a.application.status] ?? a.application.status}`,
      );
      return `Here is where your file stands:\n${lines.join("\n")}`;
    }
    const lead = await this.prisma.lead.findFirst({ where: { phone, archivedAt: null }, select: { id: true } });
    return lead
      ? "We have your enquiry and a team member will contact you soon. Type *agent* if you'd like us to message you now."
      : "I couldn't find a file for this number. Type *agent* and a team member will help.";
  }
}
