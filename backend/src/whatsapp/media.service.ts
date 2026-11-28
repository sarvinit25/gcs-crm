import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { EventsService } from "../events/events.service";
import { readIdText } from "../document-reader/id-ocr";
import { identifyDocument } from "./doc-identify";
import { randomUUID } from "crypto";
import { PrismaService } from "../prisma/prisma.service";
import { detectMedia, safeFileName } from "../documents/file-sniff";
import { StorageService } from "../documents/storage.service";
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

  async save(input: { leadId: string; mediaId: string; fileName?: string | null; caption?: string | null }): Promise<SavedFile> {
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
      const objectKey = `whatsapp/${input.leadId}/${randomUUID()}${detected.extension}`;
      const stored = await this.storage.put(objectKey, data, detected.mime);
      const created = await this.prisma.leadFile.create({
        data: { leadId: input.leadId, fileName, objectKey, mimeType: detected.mime, sizeBytes: stored?.size ?? data.length, source: "whatsapp", caption: (input.caption || kind)?.slice(0, 500) || null },
      });
      // A customer sending a document moves "Not received" to "Some received"; staff still decide when it is complete.
      await this.prisma.lead.updateMany({ where: { id: input.leadId, documentsStatus: "NONE" }, data: { documentsStatus: "PARTIAL" } });
      const locked = detected.mime === "application/pdf" && (await needsPassword(data));
      if (!locked) this.events?.emit("LEAD_FILE_ADDED", { leadId: input.leadId, fileId: created?.id });
      return { saved: true, fileName, ...(kind && { kind }), ...(locked && { locked }) };
    } catch (err) {
      this.log.error(`Could not save a WhatsApp file: ${(err as Error).message}`);
      return { saved: false, reason: /too large|too big/i.test((err as Error).message) ? "too_large" : "failed" };
    }
  }
}
