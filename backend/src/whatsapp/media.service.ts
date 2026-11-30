import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { EventsService } from "../events/events.service";
import { readIdText } from "../document-reader/id-ocr";
import { identifyDocument } from "./doc-identify";
import { randomUUID } from "crypto";
import { PrismaService } from "../prisma/prisma.service";
import { detectMedia, safeFileName } from "../documents/file-sniff";
import { StorageService } from "../documents/storage.service";
import { classifyDocument } from "../documents/document-kinds";
import { WHATSAPP_PROVIDER, type WhatsAppProvider } from "./whatsapp.provider";

// WhatsApp itself stops at about 16 MB for a video, so that is the most that can arrive.
const MAX_BYTES = 16 * 1024 * 1024;

export type SavedFile = { saved: true; fileName: string; locked?: boolean; kind?: string | null } | { saved: false; reason: "unsupported" | "too_large" | "failed" };

/** Whether a PDF cannot be opened without a password. Many bank PDFs are encrypted yet open freely, so it is really tried. */
async function needsPassword(data: Buffer): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pdfParse = require("pdf-parse/lib/pdf-parse.js") as (b: Buffer, o?: object) => Promise<unknown>;
    await pdfParse(data, { max: 1 });
    return false;
  } catch (e) {
    return (e as { name?: string })?.name === "PasswordException" || /password/i.test(String((e as Error)?.message ?? ""));
  }
}

/**
 * Keeps a file a customer sent on WhatsApp: fetched from Meta, checked by its contents (the same rule as staff uploads),
 * filed in the private bucket and listed on the lead. Reading it into the CAM happens afterwards, as for a file staff upload.
 */
@Injectable()
export class MediaService {
  private readonly log = new Logger("WhatsAppMedia");

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    @Inject(WHATSAPP_PROVIDER) private provider: WhatsAppProvider,
    @Optional() private events?: EventsService,
  ) {}

  /**
   * Keeps what a customer sent. It is listed on the lead (when the chat has one), copied into the application's documents (when
   * the lead or the chat has an application), and linked to the chat message so the inbox can show it. A chat with neither a
   * lead nor an application still keeps the file, under the chat itself.
   */
  async save(input: {
    leadId?: string | null;
    applicationId?: string | null;
    conversationId?: string | null;
    messageId?: string | null;
    mediaId: string;
    fileName?: string | null;
    caption?: string | null;
  }): Promise<SavedFile> {
    try {
      const { data } = await this.provider.downloadMedia(input.mediaId);
      if (data.length > MAX_BYTES) return { saved: false, reason: "too_large" };
      const detected = detectMedia(data);
      if (!detected) return { saved: false, reason: "unsupported" };

      // What it is, read from its words on our own server: a photo's name says nothing, so a recognised one is named for what it is.
      const words = await readIdText(data, detected.mime).catch(() => "");
      const kind = identifyDocument(words, input.fileName ?? "");
      const given = input.fileName || (kind ? `${kind} (WhatsApp ${new Date().toISOString().slice(0, 10)})${detected.extension}` : `whatsapp-${new Date().toISOString().slice(0, 10)}${detected.extension}`);
      const fileName = safeFileName(given, detected.extension);
      const caption = (input.caption || kind)?.slice(0, 500) || null;
      const size = (stored: { size: number } | undefined) => stored?.size ?? data.length;
      let shownKey: string | null = null;
      let leadFileId: string | undefined;

      if (input.leadId) {
        const objectKey = `whatsapp/${input.leadId}/${randomUUID()}${detected.extension}`;
        const stored = await this.storage.put(objectKey, data, detected.mime);
        const created = await this.prisma.leadFile.create({
          data: { leadId: input.leadId, fileName, objectKey, mimeType: detected.mime, sizeBytes: size(stored), source: "whatsapp", caption },
        });
        leadFileId = created?.id;
        shownKey = objectKey;
        // A customer sending a document moves "Not received" to "Some received"; staff still decide when it is complete.
        await this.prisma.lead.updateMany({ where: { id: input.leadId, documentsStatus: "NONE" }, data: { documentsStatus: "PARTIAL" } });
      }

      // The application the lead has, or the one the chat is about: the file goes into its documents as well, the same as the
      // files that were on the lead when the application was started.
      const applicationId = input.applicationId ?? (input.leadId ? ((await this.prisma.application.findUnique({ where: { leadId: input.leadId }, select: { id: true } }))?.id ?? null) : null);
      if (applicationId) {
        const objectKey = `applications/${applicationId}/${randomUUID()}${detected.extension}`;
        const stored = await this.storage.put(objectKey, data, detected.mime);
        await this.prisma.document.create({
          data: { applicationId, category: classifyDocument(fileName, caption), fileName, objectKey, mimeType: detected.mime, sizeBytes: size(stored) },
        });
        shownKey ??= objectKey;
      }

      if (!shownKey) {
        shownKey = `whatsapp/chats/${input.conversationId ?? "unknown"}/${randomUUID()}${detected.extension}`;
        await this.storage.put(shownKey, data, detected.mime);
      }
      if (input.messageId) {
        await this.prisma.whatsAppMessage.update({ where: { id: input.messageId }, data: { mediaKey: shownKey, mediaMime: detected.mime, mediaName: fileName } });
      }
      const locked = detected.mime === "application/pdf" && (await needsPassword(data));
      if (!locked && input.leadId) this.events?.emit("LEAD_FILE_ADDED", { leadId: input.leadId, fileId: leadFileId });
      return { saved: true, fileName, ...(kind && { kind }), ...(locked && { locked }) };
    } catch (err) {
      this.log.error(`Could not save a WhatsApp file: ${(err as Error).message}`);
      return { saved: false, reason: /too large|too big/i.test((err as Error).message) ? "too_large" : "failed" };
    }
  }
}
