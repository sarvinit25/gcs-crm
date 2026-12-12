import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { createHash, randomUUID } from "crypto";
import { StorageService } from "../documents/storage.service";
import { SettingsService } from "../settings/settings.service";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.decorators";
import { detectFile, safeFileName } from "../documents/file-sniff";
import { LeadsService } from "../leads/leads.service";
import { parseLeadFile } from "../leads/lead-import";
import { isDocx, readDocx } from "./docx-text";
import { isXlsx, readXlsx } from "./xlsx-text";
import { bestLender, cleanPhone } from "./offer-extraction";
import { OfferReaderService, type OfferInput } from "./offer-reader.service";
import { CARDS_PROMPT, LEADS_PROMPT, cleanCards, cleanDetails, cleanLeads, cleanProducts, matchSegment, mergeSamePhone, type LeadDraft } from "./offer-import";

type UploadedFile = { buffer: Buffer; originalname: string; size: number };
const READABLE = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const TODAY = () => new Date().toISOString().slice(0, 10);

/** Uploads on the Lender offers page that are not offers: lists of people to call, and visiting cards. */
@Injectable()
export class OfferImportService {
  constructor(private prisma: PrismaService, private reader: OfferReaderService, private leads: LeadsService, private settings: SettingsService, private storage: StorageService) {}

  /**
   * Keeps the upload so it appears under "Recent readings" and can be opened again, the way a lender's flyer can. The same file
   * sent twice stays one entry. Failing to keep it never loses the reading.
   */
  private async record(item: { name: string; input: OfferInput; file?: UploadedFile }, kind: "LEADS" | "VISITING_CARD", names: string[], actor?: AuthUser): Promise<string | null> {
    try {
      const pasted = item.file ? undefined : item.input.text?.slice(0, 20_000);
      // the kind is part of the fingerprint, so this never counts as an earlier reading of a lender's offer
      const contentHash = `${kind}:${createHash("sha256").update(item.file?.buffer ?? pasted ?? "").digest("hex")}`;
      const same = await this.prisma.lenderOffer.findFirst({ where: { contentHash }, select: { id: true } });
      if (same) return same.id;
      let file: { objectKey: string; mimeType: string; sizeBytes: number; fileName: string } | undefined;
      if (item.file) {
        const word = isDocx(item.file.buffer);
        const sheet = !word && isXlsx(item.file.buffer);
        const type = word
          ? { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", extension: ".docx" }
          : sheet ? { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", extension: ".xlsx" } : detectFile(item.file.buffer);
        if (type) {
          const objectKey = `lender-offers/${randomUUID()}${type.extension}`;
          await this.storage.put(objectKey, item.file.buffer, type.mime);
          file = { objectKey, mimeType: type.mime, sizeBytes: item.file.size, fileName: safeFileName(item.file.originalname, type.extension) };
        }
      }
      const shown = names.filter(Boolean).slice(0, 4).join(", ");
      const summary = `${names.length} ${kind === "LEADS" ? (names.length === 1 ? "person" : "people") : names.length === 1 ? "card" : "cards"}${shown ? `: ${shown}${names.length > 4 ? "…" : ""}` : ""}`;
      const row = await this.prisma.lenderOffer.create({
        data: { source: item.file ? "upload" : "paste", ...file, rawText: pasted, contentHash, kind, summary, status: "READ", extracted: { kind, summary, lenderName: null, offers: [], contacts: [] }, createdById: actor?.id, createdByName: actor?.name },
      });
      return row.id;
    } catch (err) {
      new Logger("OfferImport").warn(`An upload was read but not kept: ${(err as Error).message}`);
      return null;
    }
  }

  /** Marks readings as added once their people or cards have been saved. */
  private async added(readings: unknown) {
    const ids = (Array.isArray(readings) ? readings : []).filter((x): x is string => typeof x === "string").slice(0, 20);
    if (ids.length) await this.prisma.lenderOffer.updateMany({ where: { id: { in: ids }, status: "READ" }, data: { status: "APPLIED" } });
  }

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

  /** Reads the people out of the upload and shows them. Nothing is added until someone ticks them and saves. */
  async previewLeads(files: UploadedFile[], text: string | undefined, actor?: AuthUser) {
    const rows: LeadDraft[] = [];
    const readings: string[] = [];
    for (const item of await this.inputs(files, text)) {
      // A spreadsheet laid out as the lead template is read here, without sending anyone's details to the AI.
      if (item.file && isXlsx(item.file.buffer)) {
        const local = await parseLeadFile(item.file.buffer, item.name).catch(() => null);
        if (local?.rows.length) {
          const kept = await this.record(item, "LEADS", local.rows.map((r) => r.name), actor);
          if (kept) readings.push(kept);
          rows.push(...local.rows.map((r) => ({ name: r.name, phone: r.phone, email: r.email, city: r.city, product: r.product, amount: r.amount, notes: r.notes })));
          continue;
        }
      }
      const found = cleanLeads(await this.reader.readPlain(LEADS_PROMPT, item.input));
      rows.push(...found);
      const kept = found.length ? await this.record(item, "LEADS", found.map((r) => r.name), actor) : null;
      if (kept) readings.push(kept);
    }
    if (!rows.length) throw new BadRequestException("No people were found in that. Check it holds names or phone numbers, or choose another type.");
    const people = [];
    for (const r of mergeSamePhone(rows).slice(0, 200)) {
      let phone = cleanPhone(r.phone) ?? r.phone;
      let existing = phone ? await this.prisma.lead.findFirst({ where: { phone }, select: { id: true, name: true, leadNo: true } }) : null;
      // A file with no phone (a credit memo) is matched to the one lead of that exact name, so its details land on that lead.
      if (!phone && r.name.trim().length > 3) {
        const same = await this.prisma.lead.findMany({ where: { name: { equals: r.name.trim(), mode: "insensitive" } }, select: { id: true, name: true, leadNo: true, phone: true }, take: 2 });
        if (same.length === 1) {
          phone = same[0]!.phone;
          existing = { id: same[0]!.id, name: same[0]!.name, leadNo: same[0]!.leadNo };
        }
      }
      people.push({ ...r, phone, details: r.details ?? [], existing });
    }
    return { mode: "leads" as const, found: rows.length, people, readings };
  }

  /** Adds the ticked people. Someone whose phone is already a lead gets the new details on that lead, never a second one. */
  async saveLeads(input: unknown, user: AuthUser, ip: string, readings?: unknown, source?: unknown) {
    const list = (Array.isArray(input) ? input : []).slice(0, 200) as Record<string, unknown>[];
    if (!list.length) throw new BadRequestException("Tick at least one person.");
    const products = await this.prisma.loanProduct.findMany({ select: { slug: true, name: true } });
    const known = new Set(products.flatMap((p) => [p.slug.toLowerCase(), p.name.toLowerCase()]));
    const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
    // who gave these leads: it becomes the lead source of the new ones, and is noted on those already in the CRM
    const from = str(source, 60);
    const results: { name: string; status: "created" | "updated" | "skipped"; leadId?: string; message?: string }[] = [];

    for (const p of list) {
      const name = str(p.name, 120);
      const phone = cleanPhone(str(p.phone, 30)) ?? "";
      if (name.length < 2 || !phone) {
        results.push({ name: name || "(no name)", status: "skipped", message: "Needs a name and a 10-digit mobile number" });
        continue;
      }
      const email = str(p.email, 200).toLowerCase() || undefined;
      const city = str(p.city, 80) || undefined;
      const amount = typeof p.amount === "number" && p.amount > 0 && p.amount < 1e11 ? p.amount : undefined;
      const product = str(p.product, 80);
      const details = cleanDetails(p.details);
      if (product && !known.has(product.toLowerCase())) details.push({ label: "Loan asked", value: product });
      const notes = str(p.notes, 500) || undefined;

      let lead = await this.prisma.lead.findFirst({ where: { phone }, select: { id: true, email: true, city: true, amount: true, channel: true } });
      const had = Boolean(lead);
      if (lead) {
        await this.prisma.lead.update({ where: { id: lead.id }, data: { ...(!lead.email && email && { email }), ...(!lead.city && city && { city }), ...(lead.amount === null && amount && { amount }), ...(from && (!lead.channel || lead.channel === "OCR upload") && { channel: from }) } });
        if (notes) details.push({ label: "Note from upload", value: notes });
      } else {
        const made = await this.leads.bulkCreate({ rows: [{ name, phone, email, city, amount, notes, product: product && known.has(product.toLowerCase()) ? product : undefined, channel: from || "OCR upload" }] } as never, user, ip);
        lead = made.created ? await this.prisma.lead.findFirst({ where: { phone }, select: { id: true, email: true, city: true, amount: true, channel: true } }) : null;
        if (!lead) {
          results.push({ name, status: "skipped", message: made.results[0]?.message ?? "Could not be added" });
          continue;
        }
      }
      if (from) details.push({ label: "Given by", value: from });
      for (const d of details) {
        const key = `ocr-${d.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60)}`;
        const data = { stage: "ocr", label: d.label, value: d.value };
        await this.prisma.leadAnswer.upsert({ where: { leadId_key: { leadId: lead.id, key } }, create: { leadId: lead.id, key, ...data }, update: data });
      }
      results.push({ name, status: had ? "updated" : "created", leadId: lead.id });
    }
    if (results.some((r) => r.status !== "skipped")) await this.added(readings);
    return { results };
  }

  /** Reads visiting cards and shows them with the lender each seems to belong to. Nothing is saved until someone checks them. */
  async previewCards(files: UploadedFile[], text: string | undefined, actor?: AuthUser) {
    const lenders = await this.prisma.lender.findMany({ where: { hiddenAt: null }, select: { id: true, name: true, shortName: true, branchAddress: true, branchCity: true }, orderBy: { name: "asc" } });
    const cards = [];
    const readings: string[] = [];
    for (const item of await this.inputs(files, text)) {
      const found = cleanCards(await this.reader.readPlain(CARDS_PROMPT, item.input));
      cards.push(...found);
      const kept = found.length ? await this.record(item, "VISITING_CARD", found.map((c) => c.name ?? ""), actor) : null;
      if (kept) readings.push(kept);
    }
    if (!cards.length) throw new BadRequestException("No visiting card was found in that. Send a clear photo of the card.");
    return {
      mode: "cards" as const,
      readings,
      found: cards.length,
      cards: cards.map((card) => {
        const lender = bestLender(card.company, lenders);
        const place = `${card.branch ?? ""} ${card.city ?? ""} ${card.branchAddress ?? ""}`.toLowerCase();
        // The business address and the branch's own address come from the lender's record when the card does not print them.
        const sameBranch = Boolean(lender?.branchCity && place.includes(lender.branchCity.toLowerCase()));
        return {
          ...card,
          lenderId: lender?.id ?? "",
          products: card.products,
          address: card.address ?? lender?.branchAddress ?? null,
          branchAddress: card.branchAddress ?? (card.branch && sameBranch ? lender?.branchAddress ?? null : null),
        };
      }),
      lenders: lenders.map((l) => ({ id: l.id, name: l.name })),
    };
  }

  /** Files each ticked card as a relationship manager under the chosen lender. Someone already there only has blanks filled. */
  async saveCards(input: unknown, readings?: unknown) {
    const list = (Array.isArray(input) ? input : []).slice(0, 100) as Record<string, unknown>[];
    if (!list.length) throw new BadRequestException("Tick at least one card.");
    const lenders = await this.prisma.lender.findMany({ where: { hiddenAt: null }, select: { id: true, name: true } });
    const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
    const results: { name: string; lender: string | null; status: "added" | "updated" | "skipped"; message?: string }[] = [];

    for (const raw of list) {
      const name = str(raw.name, 120);
      const lender = lenders.find((l) => l.id === raw.lenderId);
      if (!name || !lender) {
        results.push({ name: name ?? "(no name)", lender: null, status: "skipped", message: !name ? "Needs a name" : "Choose the lender" });
        continue;
      }
      const c = {
        designation: str(raw.designation, 120),
        phone: cleanPhone(str(raw.phone, 30)) ?? str(raw.phone, 30),
        altPhone: cleanPhone(str(raw.altPhone, 30)) ?? str(raw.altPhone, 30),
        email: str(raw.email, 200)?.toLowerCase() ?? null,
        city: str(raw.city, 80),
        branch: str(raw.branch, 120),
      };
      const segs = this.settings.get<string[]>("lenders.segments");
      const products = cleanProducts(Array.isArray(raw.products) ? raw.products : raw.product);
      // A product on the usual list is filed under that name; one typed by hand is kept as typed.
      const wanted = [...new Set(products.map((p) => matchSegment(p, segs) ?? p))];
      const more = [["Products", products.join(", ") || null], ["Address", str(raw.address, 300)], ["Branch address", str(raw.branchAddress, 300)]].filter((x): x is [string, string] => Boolean(x[1]));
      const have = await this.prisma.lenderContact.findMany({ where: { lenderId: lender.id }, select: { id: true, phone: true, altPhone: true, email: true, designation: true, city: true, branch: true, segments: true, details: true } });
      const known = have.find((h) => (c.phone && cleanPhone(h.phone) === c.phone) || (c.email && h.email?.toLowerCase() === c.email));
      if (known) {
        const data: Record<string, string> = {};
        for (const k of ["designation", "email", "city", "altPhone"] as const) if (!known[k] && c[k]) data[k] = c[k]!;
        if (!known.branch && c.branch) data.branch = c.branch;
        const old = (known.details ?? {}) as Record<string, string>;
        const add = Object.fromEntries(more.filter(([k]) => !old[k]));
        const extra = wanted.filter((w) => !known.segments.some((x) => x.toLowerCase() === w.toLowerCase()));
        const segments = extra.length ? [...known.segments, ...extra].slice(0, 10) : undefined;
        if (Object.keys(data).length || Object.keys(add).length || segments) await this.prisma.lenderContact.update({ where: { id: known.id }, data: { ...data, ...(segments && { segments }), ...(Object.keys(add).length && { details: { ...old, ...add } }) } });
        results.push({ name, lender: lender.name, status: "updated" });
        continue;
      }
      await this.prisma.lenderContact.create({ data: { lenderId: lender.id, name, ...c, segments: wanted, ...(more.length && { details: Object.fromEntries(more) }), kind: "RELATIONSHIP", notes: `From a visiting card on ${TODAY()}` } });
      results.push({ name, lender: lender.name, status: "added" });
    }
    if (results.some((r) => r.status !== "skipped")) await this.added(readings);
    return { results };
  }
}
