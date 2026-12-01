import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { ChecklistService, resolveChecklistBucket } from "../checklist/checklist.service";
import { documentMessage, identifyDocument } from "./doc-identify";

/** How long after the last file before one message says what arrived and what is still wanted. */
const SETTLE_MS = 45_000;

const CONSTITUTION: [RegExp, string][] = [[/proprietor/i, "PROPRIETORSHIP"], [/llp/i, "LLP"], [/partner/i, "PARTNERSHIP"], [/private/i, "PRIVATE_LIMITED"]];

/**
 * Tells a WhatsApp customer which documents have arrived and which the loan still needs. Files usually come in a burst, so the
 * message waits until they stop coming and then speaks once for all of them.
 */
@Injectable()
export class DocumentAskService {
  private readonly log = new Logger("WhatsAppDocuments");
  private readonly waiting = new Map<string, { timer: ReturnType<typeof setTimeout>; arrived: (string | null)[] }>();

  constructor(
    private prisma: PrismaService,
    private checklist: ChecklistService,
  ) {}

  /** Notes one more file for this chat; `send` is called once, after the files stop coming. */
  arrived(conversationId: string, leadId: string, kind: string | null, send: (text: string) => Promise<void>) {
    const held = this.waiting.get(conversationId);
    if (held) clearTimeout(held.timer);
    const arrived = [...(held?.arrived ?? []), kind];
    const timer = setTimeout(() => {
      this.waiting.delete(conversationId);
      void this.message(leadId, arrived)
        .then((text) => (text ? send(text) : undefined))
        .catch((e: Error) => this.log.warn(`Could not tell the customer about their documents: ${e.message}`));
    }, SETTLE_MS);
    timer.unref?.();
    this.waiting.set(conversationId, { timer, arrived });
  }

  /** What to say about this lead's documents now. With nothing just arrived, it is the list of what is wanted. */
  async message(leadId: string, arrived: (string | null)[] = []): Promise<string | null> {
    const lead = await this.prisma.lead.findUnique({
      where: { id: leadId },
      select: { loanProductId: true, employmentType: true, answers: { select: { label: true, value: true } }, files: { select: { fileName: true, caption: true } } },
    });
    if (!lead) return null;
    const answer = (re: RegExp) => lead.answers.find((a) => re.test(a.label))?.value ?? "";
    const setUp = `${answer(/set up|business entity/i)} ${answer(/^you are$/i)}`;
    const bucket = resolveChecklistBucket({
      isNRI: /\bnri\b/i.test(answer(/^you are$/i)),
      employmentType: lead.employmentType,
      constitution: CONSTITUTION.find(([re]) => re.test(setUp))?.[1] ?? null,
    });
    const lines = lead.loanProductId ? (await this.checklist.itemsFor(lead.loanProductId, bucket)).map((i) => i.name) : [];
    const kinds = lead.files.map((f) => identifyDocument("", `${f.caption ?? ""} ${f.fileName}`)).filter((k): k is string => Boolean(k));
    // What was recognised from the words of the new files counts even when their names say nothing.
    const all = [...kinds, ...arrived.filter((k): k is string => Boolean(k))];
    return documentMessage(lines, all, arrived, answer(/preferred language/i) || "English") || null;
  }
}
