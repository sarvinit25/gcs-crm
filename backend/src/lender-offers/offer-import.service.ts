import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.decorators";
import { detectFile } from "../documents/file-sniff";
import { LeadsService } from "../leads/leads.service";
import { parseLeadFile } from "../leads/lead-import";
import { isDocx, readDocx } from "./docx-text";
import { isXlsx, readXlsx } from "./xlsx-text";
import { bestLender, cleanPhone } from "./offer-extraction";
import { OfferReaderService, type OfferInput } from "./offer-reader.service";
import { CARDS_PROMPT, LEADS_PROMPT, cleanCards, cleanLeads, type LeadDraft } from "./offer-import";

type UploadedFile = { buffer: Buffer; originalname: string; size: number };
const READABLE = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const TODAY = () => new Date().toISOString().slice(0, 10);

/** Uploads on the Lender offers page that are not offers: lists of people to call, and visiting cards. */
@Injectable()
export class OfferImportService {
  constructor(private prisma: PrismaService, private reader: OfferReaderService, private leads: LeadsService) {}

  private async inputs(files: UploadedFile[], text?: string) {
    if (!files.length && !text?.trim()) throw new BadRequestException("Choose a picture, PDF or file, or paste the text.");
    if (files.length > 20) throw new BadRequestException("Send at most 20 files at a time.");
    const out: { name: string; input: OfferInput; file?: UploadedFile }[] = [];
    for (const f of files) {
      if (isDocx(f.buffer)) {
        const d = readDocx(f.buffer);
        out.push({ name: f.originalname, input: { text: d.text || undefined, images: d.images }, file: f });
      } else if (isXlsx(f.buffer)) {
        out.push({ name: f.originalname, input: { text: readXlsx(f.buffer) }, file: f });
      } else {
        const d = detectFile(f.buffer);
        if (!d || !READABLE.has(d.mime)) throw new BadRequestException(`${f.originalname}: only PDF, Word, Excel, JPG, PNG or WebP can be read.`);
        out.push({ name: f.originalname, input: { file: { buffer: f.buffer, mime: d.mime, name: f.originalname } } });
      }
    }
    if (text?.trim()) out.push({ name: "Pasted text", input: { text } });
    return out;
  }

  /** Reads people out of the upload and adds them as leads. Phones already in the CRM are skipped, never doubled. */
  async importLeads(files: UploadedFile[], text: string | undefined, user: AuthUser, ip: string) {
    const rows: LeadDraft[] = [];
    for (const item of await this.inputs(files, text)) {
      // A spreadsheet laid out as the lead template is read here, without sending anyone's details to the AI.
      if (item.file && isXlsx(item.file.buffer)) {
        const local = await parseLeadFile(item.file.buffer, item.name).catch(() => null);
        if (local?.rows.length) {
          rows.push(...local.rows.map((r) => ({ name: r.name, phone: r.phone, email: r.email, city: r.city, amount: r.amount, notes: r.notes })));
          continue;
        }
      }
      rows.push(...cleanLeads(await this.reader.readPlain(LEADS_PROMPT, item.input)));
    }
    if (!rows.length) throw new BadRequestException("No names with phone numbers were found in that. Check it is a list of people, or choose another type.");
    const result = await this.leads.bulkCreate({ rows: rows.slice(0, 500).map((r) => ({ ...r, channel: "Lender offers upload" })) } as never, user, ip);
    return { mode: "leads" as const, found: rows.length, ...result };
  }

  /** Reads visiting cards and files each person as a relationship manager under the lender named on the card. */
  async importCards(files: UploadedFile[], text: string | undefined, user: AuthUser) {
    void user;
    const lenders = await this.prisma.lender.findMany({ where: { hiddenAt: null }, select: { id: true, name: true, shortName: true } });
    const cards = [];
    for (const item of await this.inputs(files, text)) cards.push(...cleanCards(await this.reader.readPlain(CARDS_PROMPT, item.input)));
    if (!cards.length) throw new BadRequestException("No visiting card was found in that. Send a clear photo of the card.");

    const results: { name: string; company: string | null; lender: string | null; status: "added" | "updated" | "no-lender" }[] = [];
    for (const c of cards) {
      const lender = bestLender(c.company, lenders);
      if (!lender) {
        results.push({ name: c.name, company: c.company, lender: null, status: "no-lender" });
        continue;
      }
      const have = await this.prisma.lenderContact.findMany({ where: { lenderId: lender.id }, select: { id: true, phone: true, email: true, designation: true, city: true } });
      const known = have.find((h) => (c.phone && cleanPhone(h.phone) === c.phone) || (c.email && h.email?.toLowerCase() === c.email));
      if (known) {
        const data: Record<string, string> = {};
        if (!known.designation && c.designation) data.designation = c.designation;
        if (!known.email && c.email) data.email = c.email;
        if (!known.city && c.city) data.city = c.city;
        if (Object.keys(data).length) await this.prisma.lenderContact.update({ where: { id: known.id }, data });
        results.push({ name: c.name, company: c.company, lender: lender.name, status: "updated" });
        continue;
      }
      await this.prisma.lenderContact.create({
        data: { lenderId: lender.id, name: c.name, designation: c.designation, phone: c.phone, altPhone: c.altPhone, email: c.email, city: c.city, segments: [], kind: "RELATIONSHIP", notes: `From a visiting card on ${TODAY()}` },
      });
      results.push({ name: c.name, company: c.company, lender: lender.name, status: "added" });
    }
    return { mode: "cards" as const, found: cards.length, results };
  }
}
