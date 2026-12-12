import { wordClauses } from "../common/word-search";
import { cleanDetails, plainNumber, shownDetails, type LineDetails } from "./line-details";
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { AuditAction, Prisma } from "@prisma/client";
import ExcelJS from "exceljs";
import { AuditService } from "../audit/audit.service";
import type { AuthUser } from "../auth/auth.decorators";
import { PrismaService } from "../prisma/prisma.service";
import { SettingsService } from "../settings/settings.service";
import { markClaimed, mirrorPayment, unmirrorPayment } from "./invoice-links";
import { lineAmount, rupeesInWords, sameState, totals, type LineInput } from "./invoice-calc";

export const SETTINGS_KEY = "invoice.settings";

/** What an invoice carries about GCS itself, and the tax rates it starts with. Every one can be changed on the Invoices page. */
export type InvoiceSettings = {
  companyName: string;
  gstin: string;
  pan: string;
  stateCode: string;
  address: string;
  email: string;
  phone: string;
  sacCode: string;
  /** The tax on one invoice: CGST and SGST are charged within the state, IGST across states. gstRate is the total charged (the IGST rate). */
  gstRate: number;
  cgstRate: number;
  sgstRate: number;
  tdsRate: number;
  prefix: string;
  nextNumber: number;
  bankDetails: string;
  footer: string;
};

export const DEFAULT_SETTINGS: InvoiceSettings = {
  companyName: "GROWTH CAPITAL SERVICES",
  gstin: "27AAQFG9813K1ZQ",
  pan: "AAQFG9813K",
  stateCode: "27",
  address: "",
  email: "",
  phone: "",
  sacCode: "997119",
  gstRate: 18,
  cgstRate: 9,
  sgstRate: 9,
  tdsRate: 2,
  prefix: "GCS-",
  nextNumber: 2610,
  bankDetails: "",
  footer: "This is a computer generated invoice.",
};

const str = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

export function cleanSettings(raw: unknown): InvoiceSettings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  return {
    companyName: str(o.companyName, 120) || d.companyName,
    gstin: str(o.gstin, 20).toUpperCase() || d.gstin,
    pan: str(o.pan, 12).toUpperCase() || d.pan,
    stateCode: str(o.stateCode, 2) || d.stateCode,
    address: str(o.address, 400),
    email: str(o.email, 120),
    phone: str(o.phone, 40),
    sacCode: str(o.sacCode, 12) || d.sacCode,
    gstRate: Math.min(100, Math.max(0, num(o.igstRate, num(o.gstRate, d.gstRate)))),
    cgstRate: Math.min(100, Math.max(0, num(o.cgstRate, d.cgstRate))),
    sgstRate: Math.min(100, Math.max(0, num(o.sgstRate, d.sgstRate))),
    tdsRate: Math.min(100, Math.max(0, num(o.tdsRate, d.tdsRate))),
    prefix: str(o.prefix, 12),
    nextNumber: Math.max(1, Math.floor(num(o.nextNumber, d.nextNumber))),
    bankDetails: str(o.bankDetails, 500),
    footer: str(o.footer, 300),
  };
}

export type InvoiceInput = {
  direction?: string;
  number?: string;
  invoiceDate?: string;
  dueDate?: string | null;
  partyName?: string;
  partyGstin?: string;
  partyPan?: string;
  partyStateCode?: string;
  partyAddress?: string;
  lenderId?: string | null;
  partnerId?: string | null;
  sacCode?: string;
  reverseCharge?: boolean;
  gstRate?: number;
  tdsRate?: number;
  notes?: string;
  lines?: LineInput[];
};

const day = (v: string | undefined | null) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? new Date(`${v.slice(0, 10)}T00:00:00Z`) : null);

@Injectable()
export class InvoicesService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private appSettings?: SettingsService,
  ) {}

  async settings(): Promise<InvoiceSettings> {
    return cleanSettings((await this.prisma.setting.findUnique({ where: { key: SETTINGS_KEY } }))?.value);
  }

  async saveSettings(raw: unknown, actor: AuthUser, ip?: string) {
    const next = cleanSettings(raw);
    const value = next as unknown as Prisma.InputJsonValue;
    await this.prisma.setting.upsert({ where: { key: SETTINGS_KEY }, create: { key: SETTINGS_KEY, value }, update: { value } });
    await this.audit.record({ actor, action: AuditAction.UPDATE, entity: "Setting", entityId: SETTINGS_KEY, entityLabel: "Invoice settings saved", ip });
    return next;
  }

  private shape(i: Prisma.InvoiceGetPayload<{ include: { lines: true; payments: true } }>) {
    const paid = i.payments.reduce((s, p) => s + Number(p.amount), 0);
    const net = Number(i.net);
    return {
      id: i.id, direction: i.direction, number: i.number, status: i.status, invoiceDate: i.invoiceDate, dueDate: i.dueDate,
      partyName: i.partyName, partyGstin: i.partyGstin, partyPan: i.partyPan, partyStateCode: i.partyStateCode, partyAddress: i.partyAddress,
      lenderId: i.lenderId, partnerId: i.partnerId, sacCode: i.sacCode, reverseCharge: i.reverseCharge,
      gstRate: Number(i.gstRate), tdsRate: Number(i.tdsRate),
      subtotal: Number(i.subtotal), cgst: Number(i.cgst), sgst: Number(i.sgst), igst: Number(i.igst), total: Number(i.total), tds: Number(i.tds), net,
      notes: i.notes, createdAt: i.createdAt,
      paid: Math.round(paid * 100) / 100,
      pending: i.status === "CANCELLED" ? 0 : Math.max(0, Math.round((net - paid) * 100) / 100),
      payState: i.status === "DRAFT" ? "Draft" : i.status === "CANCELLED" ? "Cancelled" : paid <= 0 ? "Pending" : paid + 0.005 >= net ? "Paid" : "Part paid",
      lines: i.lines.map((l) => ({ id: l.id, srNo: l.srNo, commissionId: l.commissionId ?? null, splitId: l.splitId ?? null, billNo: l.billNo ?? null, details: (l.details ?? null) as Record<string, string> | null, description: l.description, loanAmount: l.loanAmount === null ? null : Number(l.loanAmount), ratePercent: l.ratePercent === null ? null : Number(l.ratePercent), amount: Number(l.amount) })),
      payments: i.payments.map((p) => ({ id: p.id, amount: Number(p.amount), paidOn: p.paidOn, mode: p.mode, reference: p.reference, note: p.note })),
    };
  }

  private async sums(input: InvoiceInput, base: InvoiceSettings) {
    const lines = (input.lines ?? []).filter((l) => str(l.description) || Number(l.amount) || (l.loanAmount && l.ratePercent));
    if (!lines.length) throw new BadRequestException("Add at least one line.");
    const gstRate = input.gstRate ?? base.gstRate;
    const tdsRate = input.tdsRate ?? base.tdsRate;
    const sums = totals({ lines, sameState: sameState(base.stateCode || base.gstin, input.partyStateCode || input.partyGstin), gstRate, tdsRate, reverseCharge: Boolean(input.reverseCharge), cgstShare: base.cgstRate + base.sgstRate > 0 ? base.cgstRate / (base.cgstRate + base.sgstRate) : 0.5 });
    return { lines, gstRate, tdsRate, sums };
  }

  private lineRows(lines: LineInput[]) {
    return lines.map((l, i) => ({
      srNo: i + 1,
      commissionId: l.commissionId || null,
      splitId: l.splitId || null,
      billNo: str(l.billNo, 60) || null,
      details: cleanDetails(l.details) ?? Prisma.JsonNull,
      description: str(l.description, 300) || `Item ${i + 1}`,
      loanAmount: l.loanAmount ? new Prisma.Decimal(l.loanAmount) : null,
      ratePercent: l.ratePercent ? new Prisma.Decimal(l.ratePercent) : null,
      amount: new Prisma.Decimal(lineAmount(l)),
    }));
  }

  async create(input: InvoiceInput, actor: AuthUser, ip?: string) {
    const direction = input.direction === "RECEIVED" ? "RECEIVED" : "RAISED";
    const party = str(input.partyName, 160);
    if (!party) throw new BadRequestException("Say who the invoice is for.");
    const date = day(input.invoiceDate);
    if (!date) throw new BadRequestException("Choose the invoice date.");
    const number = direction === "RECEIVED" ? str(input.number, 60) : "";
    if (direction === "RECEIVED" && !number) throw new BadRequestException("Enter the number on the bill you received.");
    const base = await this.settings();
    const { lines, gstRate, tdsRate, sums } = await this.sums(input, base);
    try {
      const created = await this.prisma.invoice.create({
        data: {
          direction, number: number || null, status: direction === "RECEIVED" ? "ISSUED" : "DRAFT", invoiceDate: date, dueDate: day(input.dueDate),
          partyName: party, partyGstin: str(input.partyGstin, 20).toUpperCase() || null, partyPan: str(input.partyPan, 12).toUpperCase() || null,
          partyStateCode: str(input.partyStateCode, 2) || null, partyAddress: str(input.partyAddress, 400) || null,
          lenderId: input.lenderId || null, partnerId: input.partnerId || null,
          sacCode: str(input.sacCode, 12) || base.sacCode, reverseCharge: Boolean(input.reverseCharge), gstRate, tdsRate,
          ...sums, notes: str(input.notes, 1000) || null, createdById: actor.id,
          lines: { create: this.lineRows(lines) },
        },
        include: { lines: true, payments: true },
      });
      await this.audit.record({ actor, action: AuditAction.CREATE, entity: "Invoice", entityId: created.id, entityLabel: `${direction === "RAISED" ? "Invoice drafted" : "Bill recorded"}: ${party}`.slice(0, 190), ip });
      return this.shape(created);
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new BadRequestException("That number is already used.");
      throw e;
    }
  }

  private async editable(id: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { id }, include: { payments: true } });
    if (!inv) throw new NotFoundException("Invoice not found");
    if (inv.status === "CANCELLED") throw new BadRequestException("A cancelled invoice cannot be changed.");
    if (inv.direction === "RAISED" && inv.status !== "DRAFT") throw new BadRequestException("An issued invoice cannot be edited. Cancel it and make a new one.");
    if (inv.direction === "RECEIVED" && inv.payments.length) throw new BadRequestException("This bill already has payments. Remove them before changing it.");
    return inv;
  }

  async update(id: string, input: InvoiceInput, actor: AuthUser, ip?: string) {
    const inv = await this.editable(id);
    const base = await this.settings();
    const { lines, gstRate, tdsRate, sums } = await this.sums(input, base);
    const date = day(input.invoiceDate) ?? inv.invoiceDate;
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.invoiceLine.deleteMany({ where: { invoiceId: id } });
      return tx.invoice.update({
        where: { id },
        data: {
          ...(inv.direction === "RECEIVED" && input.number ? { number: str(input.number, 60) } : {}),
          invoiceDate: date, dueDate: day(input.dueDate), partyName: str(input.partyName, 160) || inv.partyName,
          partyGstin: str(input.partyGstin, 20).toUpperCase() || null, partyPan: str(input.partyPan, 12).toUpperCase() || null,
          partyStateCode: str(input.partyStateCode, 2) || null, partyAddress: str(input.partyAddress, 400) || null,
          lenderId: input.lenderId || null, partnerId: input.partnerId || null,
          sacCode: str(input.sacCode, 12) || base.sacCode, reverseCharge: Boolean(input.reverseCharge), gstRate, tdsRate,
          ...sums, notes: str(input.notes, 1000) || null,
          lines: { create: this.lineRows(lines) },
        },
        include: { lines: true, payments: true },
      });
    });
    await this.audit.record({ actor, action: AuditAction.UPDATE, entity: "Invoice", entityId: id, entityLabel: `Invoice changed: ${updated.partyName}`.slice(0, 190), ip });
    return this.shape(updated);
  }

  /** Gives a draft its number, in sequence, and makes it final. Two people issuing at once get two different numbers. */
  async issue(id: string, actor: AuthUser, ip?: string) {
    const issued = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('invoice-number'))`;
      const inv = await tx.invoice.findUnique({ where: { id } });
      if (!inv) throw new NotFoundException("Invoice not found");
      if (inv.direction !== "RAISED" || inv.status !== "DRAFT") throw new BadRequestException("Only a draft can be issued.");
      const row = await tx.setting.findUnique({ where: { key: SETTINGS_KEY } });
      const s = cleanSettings(row?.value);
      let n = s.nextNumber;
      let number = `${s.prefix}${n}`;
      // skip any number already used, whatever the counter says
      while (await tx.invoice.findFirst({ where: { direction: "RAISED", number }, select: { id: true } })) number = `${s.prefix}${++n}`;
      const value = { ...s, nextNumber: n + 1 } as unknown as Prisma.InputJsonValue;
      await tx.setting.upsert({ where: { key: SETTINGS_KEY }, create: { key: SETTINGS_KEY, value }, update: { value } });
      const done = await tx.invoice.update({ where: { id }, data: { number, status: "ISSUED" }, include: { lines: true, payments: true } });
      await markClaimed(tx, id, number);
      return done;
    });
    await this.audit.record({ actor, action: AuditAction.UPDATE, entity: "Invoice", entityId: id, entityLabel: `Invoice ${issued.number} issued to ${issued.partyName}`.slice(0, 190), ip });
    return this.shape(issued);
  }

  async cancel(id: string, reason: string | undefined, actor: AuthUser, ip?: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { id }, include: { payments: true } });
    if (!inv) throw new NotFoundException("Invoice not found");
    if (inv.status === "CANCELLED") throw new BadRequestException("Already cancelled.");
    if (inv.payments.length) throw new BadRequestException("Remove the payments first.");
    const note = str(reason, 300);
    const updated = await this.prisma.invoice.update({
      where: { id },
      data: { status: "CANCELLED", notes: [inv.notes, note ? `Cancelled: ${note}` : "Cancelled"].filter(Boolean).join("\n") },
      include: { lines: true, payments: true },
    });
    await this.audit.record({ actor, action: AuditAction.UPDATE, entity: "Invoice", entityId: id, entityLabel: `Invoice ${inv.number ?? "draft"} cancelled`.slice(0, 190), ip });
    return this.shape(updated);
  }

  /** A draft that was never issued can simply be deleted: it has no number to keep. */
  async removeDraft(id: string, actor: AuthUser, ip?: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { id } });
    if (!inv) throw new NotFoundException("Invoice not found");
    if (inv.status !== "DRAFT") throw new BadRequestException("Only a draft can be deleted. Cancel an issued invoice instead.");
    await this.prisma.invoice.delete({ where: { id } });
    await this.audit.record({ actor, action: AuditAction.DELETE, entity: "Invoice", entityId: id, entityLabel: `Draft for ${inv.partyName} deleted`.slice(0, 190), ip });
    return { ok: true };
  }

  async addPayment(id: string, input: { amount?: number; paidOn?: string; mode?: string; reference?: string; note?: string }, actor: AuthUser, ip?: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { id }, include: { payments: true } });
    if (!inv) throw new NotFoundException("Invoice not found");
    if (inv.status !== "ISSUED") throw new BadRequestException("Payments can be recorded on an issued invoice only.");
    const amount = Math.round(Number(input.amount) * 100) / 100;
    if (!(amount > 0)) throw new BadRequestException("Enter the amount.");
    const left = Number(inv.net) - inv.payments.reduce((s, p) => s + Number(p.amount), 0);
    if (amount > left + 0.005) throw new BadRequestException(`Only ₹${Math.max(0, Math.round(left * 100) / 100)} is left on this invoice.`);
    const paidOn = day(input.paidOn);
    if (!paidOn) throw new BadRequestException("Choose the date of payment.");
    // The payment is also entered on the commission, or on the person's share, that the invoice bills.
    await this.prisma.$transaction(async (tx) => {
      const reference = str(input.reference, 80) || null;
      const pay = await tx.invoicePayment.create({ data: { invoiceId: id, amount: new Prisma.Decimal(amount), paidOn, mode: str(input.mode, 40) || null, reference, note: str(input.note, 300) || null, createdById: actor.id } });
      await mirrorPayment(tx, inv, { id: pay.id, amount, paidOn, reference });
    });
    await this.audit.record({ actor, action: AuditAction.CREATE, entity: "Invoice", entityId: id, entityLabel: `Payment of ₹${amount} recorded on ${inv.number ?? "invoice"}`.slice(0, 190), ip });
    return this.one(id);
  }

  async removePayment(id: string, paymentId: string, actor: AuthUser, ip?: string) {
    const p = await this.prisma.invoicePayment.findFirst({ where: { id: paymentId, invoiceId: id } });
    if (!p) throw new NotFoundException("Payment not found");
    await this.prisma.$transaction(async (tx) => {
      await unmirrorPayment(tx, paymentId);
      await tx.invoicePayment.delete({ where: { id: paymentId } });
    });
    await this.audit.record({ actor, action: AuditAction.DELETE, entity: "Invoice", entityId: id, entityLabel: `Payment of ₹${Number(p.amount)} removed`.slice(0, 190), ip });
    return this.one(id);
  }

  private applicationNo(a: { seq: number; createdAt: Date }) {
    return this.appSettings ? this.appSettings.applicationNo(a.seq, a.createdAt) : `#${a.seq}`;
  }

  /** What has not been billed yet: commissions with no invoice raised, and agent shares with no bill recorded. */
  async unbilled() {
    const used = await this.prisma.invoiceLine.findMany({
      where: { OR: [{ commissionId: { not: null } }, { splitId: { not: null } }], invoice: { status: { not: "CANCELLED" } } },
      select: { commissionId: true, splitId: true, invoice: { select: { direction: true } } },
    });
    const billedC = used.filter((u) => u.commissionId && u.invoice.direction === "RAISED").map((u) => u.commissionId!);
    const billedS = used.filter((u) => u.splitId && u.invoice.direction === "RECEIVED").map((u) => u.splitId!);
    const app = { select: { seq: true, createdAt: true, loanProduct: { select: { name: true } }, lender: { select: { id: true, name: true } }, applicants: { where: { isPrimary: true }, take: 1, select: { name: true } } } };
    const [commissions, splits] = await Promise.all([
      this.prisma.commission.findMany({ where: { id: { notIn: billedC } }, orderBy: { createdAt: "desc" }, take: 500, include: { disbursement: { select: { amount: true, disbursedAt: true, application: app } } } }),
      this.prisma.commissionSplit.findMany({ where: { id: { notIn: billedS }, sourcingPartnerId: { not: null } }, orderBy: { id: "desc" }, take: 500, include: { sourcingPartner: { select: { id: true, name: true, firm: true } }, commission: { include: { disbursement: { select: { application: app } } } } } }),
    ]);
    const r = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;
    return {
      commissions: commissions.map((c) => {
        const a = c.disbursement.application;
        return {
          commissionId: c.id, applicationNo: this.applicationNo(a), applicant: a.applicants[0]?.name ?? null, lender: a.lender?.name ?? null,
          payer: c.corporateDsa?.trim() || a.lender?.name || "No lender on the file", viaDsa: Boolean(c.corporateDsa?.trim()), product: a.loanProduct?.name ?? null,
          disbursed: r(c.disbursement.amount), disbursedAt: c.disbursement.disbursedAt, commission: r(c.grossAmount), gst: r((Number(c.grossAmount) * Number(c.gstRate)) / 100), tds: r((Number(c.grossAmount) * Number(c.tdsRate)) / 100), status: c.status,
        };
      }),
      splits: splits.map((s) => {
        const a = s.commission.disbursement.application;
        return {
          splitId: s.id, partnerId: s.sourcingPartner!.id, payee: s.sourcingPartner!.firm || s.sourcingPartner!.name, role: s.stakeholderRole,
          applicationNo: this.applicationNo(a), applicant: a.applicants[0]?.name ?? null, amount: r(s.amount), tds: r(s.tdsAmount), net: r(Number(s.amount) - Number(s.tdsAmount)), status: s.status,
        };
      }),
    };
  }

  private async knownParty(name: string, direction: string) {
    return this.prisma.invoice.findFirst({ where: { direction, partyName: { equals: name, mode: "insensitive" } }, orderBy: { createdAt: "desc" }, select: { partyGstin: true, partyPan: true, partyStateCode: true, partyAddress: true } });
  }

  /** A draft invoice made from commissions: the payer, the lines and the tax rates come from them, so nothing is typed again. */
  async fromCommissions(ids: string[], actor: AuthUser, ip?: string) {
    const wanted = [...new Set(ids ?? [])];
    if (!wanted.length) throw new BadRequestException("Tick the commissions to bill.");
    const found = await this.prisma.commission.findMany({
      where: { id: { in: wanted } },
      include: { disbursement: { include: { application: { include: { lender: true, loanProduct: true, sanction: true, applicants: { where: { isPrimary: true }, take: 1 } } } } } },
    });
    if (found.length !== wanted.length) throw new NotFoundException("A commission was not found");
    const taken = await this.prisma.invoiceLine.findFirst({ where: { commissionId: { in: wanted }, invoice: { direction: "RAISED", status: { not: "CANCELLED" } } }, include: { invoice: { select: { number: true } } } });
    if (taken) throw new BadRequestException(`One of these is already on invoice ${taken.invoice.number ?? "(draft)"}.`);
    const payerOf = (c: (typeof found)[number]) => c.corporateDsa?.trim() || c.disbursement.application.lender?.name || "";
    const payers = new Set(found.map((c) => payerOf(c).toLowerCase()));
    if (payers.size > 1) throw new BadRequestException("Tick commissions paid by the same lender or Corporate DSA: one invoice goes to one payer.");
    const payer = payerOf(found[0]);
    if (!payer) throw new BadRequestException("These files have no lender. Add the Corporate DSA or lender first.");
    const known = await this.knownParty(payer, "RAISED");
    const first = found[0];
    const lender = first.corporateDsa?.trim() ? null : first.disbursement.application.lender;
    const lines = found.map((c) => {
      const a = c.disbursement.application;
      return {
        commissionId: c.id,
        description: [this.applicationNo(a), a.applicants[0]?.name, a.loanProduct?.name].filter(Boolean).join(" - "),
        loanAmount: Number(c.disbursement.amount),
        ratePercent: Number(c.grossRate),
        amount: Number(c.grossAmount),
        details: {
          ...(a.loanProduct?.name && { product: a.loanProduct.name }),
          ...(a.sanction?.sanctionedAmount != null && { sanction: String(a.sanction.sanctionedAmount) }),
          disburseDate: c.disbursement.disbursedAt.toISOString().slice(0, 10),
          ...(a.lender?.name && c.corporateDsa?.trim() && { organisation: a.lender.name }),
        },
      };
    });
    // A flat-sum commission has no rate on the payout; bill the amount itself.
    const fixed = lines.map((l) => (Math.abs((l.loanAmount * l.ratePercent) / 100 - l.amount) > 0.02 ? { ...l, loanAmount: null, ratePercent: null } : l));
    return this.create(
      {
        direction: "RAISED", invoiceDate: new Date().toISOString().slice(0, 10), partyName: payer, partyGstin: known?.partyGstin ?? "", partyPan: known?.partyPan ?? "",
        partyStateCode: known?.partyStateCode ?? "", partyAddress: known?.partyAddress ?? "", lenderId: lender?.id ?? null,
        gstRate: Number(first.gstRate), tdsRate: Number(first.tdsRate), lines: fixed,
      },
      actor,
      ip,
    );
  }

  /** A bill received from an agent, freelancer or Sub-DSA, made from their shares on commissions. */
  async fromSplits(ids: string[], number: string, invoiceDate: string | undefined, actor: AuthUser, ip?: string) {
    const wanted = [...new Set(ids ?? [])];
    if (!wanted.length) throw new BadRequestException("Tick the shares this bill is for.");
    if (!str(number, 60)) throw new BadRequestException("Enter the number on the bill you received.");
    const found = await this.prisma.commissionSplit.findMany({
      where: { id: { in: wanted } },
      include: { sourcingPartner: true, commission: { include: { disbursement: { include: { application: { include: { applicants: { where: { isPrimary: true }, take: 1 } } } } } } } },
    });
    if (found.length !== wanted.length) throw new NotFoundException("A share was not found");
    if (found.some((s) => !s.sourcingPartner)) throw new BadRequestException("Only a partner, freelancer or Sub-DSA sends a bill. Staff pay is not billed.");
    if (new Set(found.map((s) => s.sourcingPartnerId)).size > 1) throw new BadRequestException("Tick the shares of one person: one bill is from one person.");
    const taken = await this.prisma.invoiceLine.findFirst({ where: { splitId: { in: wanted }, invoice: { direction: "RECEIVED", status: { not: "CANCELLED" } } }, include: { invoice: { select: { number: true } } } });
    if (taken) throw new BadRequestException(`One of these is already on bill ${taken.invoice.number}.`);
    const p = found[0].sourcingPartner!;
    const base = await this.settings();
    return this.create(
      {
        direction: "RECEIVED", number, invoiceDate: invoiceDate || new Date().toISOString().slice(0, 10), partyName: p.firm || p.name, partyGstin: p.gstin ?? "", partyPan: p.pan ?? "",
        partyStateCode: p.gstin ? p.gstin.slice(0, 2) : "", partyAddress: p.address ?? "", partnerId: p.id,
        gstRate: p.gstin ? base.gstRate : 0, tdsRate: Number(found[0].tdsRate),
        lines: found.map((s) => {
          const a = s.commission.disbursement.application;
          return { splitId: s.id, description: [this.applicationNo(a), a.applicants[0]?.name, s.stakeholderRole].filter(Boolean).join(" - "), amount: Number(s.amount) };
        }),
      },
      actor,
      ip,
    );
  }

  async one(id: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { id }, include: { lines: { orderBy: { srNo: "asc" } }, payments: { orderBy: { paidOn: "asc" } } } });
    if (!inv) throw new NotFoundException("Invoice not found");
    return { ...this.shape(inv), company: await this.settings(), words: rupeesInWords(Number(inv.net)), totalWords: rupeesInWords(Number(inv.total)) };
  }

  async list(direction: string, search?: string, month?: string) {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month ?? "");
    const where: Prisma.InvoiceWhereInput = {
      direction: direction === "RECEIVED" ? "RECEIVED" : "RAISED",
      ...(m ? { invoiceDate: { gte: new Date(`${m[1]}-${m[2]}-01T00:00:00Z`), lt: new Date(Date.UTC(Number(m[1]), Number(m[2]), 1)) } } : {}),
      ...(search?.trim() ? { AND: wordClauses(search, (w) => [{ partyName: { contains: w, mode: "insensitive" as const } }, { number: { contains: w, mode: "insensitive" as const } }, { partyGstin: { contains: w, mode: "insensitive" as const } }]) } : {}),
    };
    const rows = await this.prisma.invoice.findMany({ where, orderBy: [{ invoiceDate: "desc" }, { createdAt: "desc" }], take: 500, include: { lines: true, payments: true } });
    const items = rows.map((r) => this.shape(r)).map(({ lines, payments, ...rest }) => ({ ...rest, lineCount: lines.length, paymentCount: payments.length }));
    const live = items.filter((i) => i.status === "ISSUED");
    const sum = (f: (i: (typeof items)[number]) => number) => Math.round(live.reduce((s, i) => s + f(i), 0) * 100) / 100;
    return { items, summary: { count: live.length, billed: sum((i) => i.total), tds: sum((i) => i.tds), net: sum((i) => i.net), paid: sum((i) => i.paid), pending: sum((i) => i.pending) } };
  }

  /** Parties used before, to fill in the form again without retyping. */
  async parties(direction: string) {
    const rows = await this.prisma.invoice.findMany({
      where: { direction: direction === "RECEIVED" ? "RECEIVED" : "RAISED" },
      orderBy: { createdAt: "desc" },
      take: 300,
      select: { partyName: true, partyGstin: true, partyPan: true, partyStateCode: true, partyAddress: true, lenderId: true, partnerId: true },
    });
    const seen = new Set<string>();
    return rows.filter((r) => !seen.has(r.partyName.toLowerCase()) && seen.add(r.partyName.toLowerCase()));
  }

  /** All the invoices of the list on screen in one sheet, a row for each customer line, laid out like the Disbursement MIS the team keeps. */
  async misExcel(direction: string, search?: string, month?: string) {
    const { items } = await this.list(direction, search, month);
    const full = await Promise.all(items.filter((i) => i.status !== "CANCELLED").map((i) => this.one(i.id)));
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Disb MIS");
    // The columns of the Disb MIS sheet, in its order, then the rest of what is on the invoice form.
    const heads = [
      "SR NO.", "GCS Invoice No.", "Invoice / Bill Date", "ORGANISATION / Company Name", "Customer Name", "Designation", "PRODUCT", "Scheme", "Mobile No", "EMI", "Approved / Sanction", "Disbursement Amt", "Finance Institution", "DSA Name", "Finance GST NO", "Branch", "Status", "Disburse Date", "Remarks", "ROI", "Payout Grid %", "Net Payout Grid", "PF Short Fall", "Taxable Value", "CGST", "SGST", "IGST", "TOTAL Invoice Value", "TDS", "Amount Received in Bank", "Pending",
      "Invoice No.", "Bill No.", "Invoice Status", "Due Date", "Party PAN", "Party State Code", "Party Address", "SAC", "GST %", "TDS %", "Reverse Charge", "Net Receivable", "Payment Date(s)", "Payment Mode", "Payment Reference", "Receipt Note", "Invoice Notes",
    ];
    ws.addRow(heads).eachCell((c) => { c.font = { bold: true }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF7" } }; c.alignment = { wrapText: true, vertical: "middle" }; });
    const wide: Record<number, number> = { 4: 30, 5: 34, 13: 26, 19: 60, 38: 40, 47: 50, 48: 40 };
    ws.columns = heads.map((_, i) => ({ width: wide[i + 1] ?? 16 }));
    let sr = 0;
    const r2 = (x: number) => Math.round(x * 100) / 100;
    const day = (v: string | undefined) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v) : (v ?? ""));
    const shortDate = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit", timeZone: "UTC" });
    for (const inv of full) {
      inv.lines.forEach((l, idx) => {
        const d = (l.details ?? {}) as LineDetails;
        const share = inv.subtotal ? Number(l.amount) / inv.subtotal : 0;
        const taxable = Number(l.amount);
        const cgst = r2(inv.cgst * share), sgst = r2(inv.sgst * share), igst = r2(inv.igst * share), tds = r2(inv.tds * share);
        const total = r2(taxable + cgst + sgst + igst);
        const first = idx === 0;
        const disb = l.loanAmount == null ? null : Number(l.loanAmount);
        const roi = plainNumber(d.roi);
        const receipts = inv.payments.map((p) => `Rs ${p.amount.toLocaleString("en-IN")} received on ${shortDate(p.paidOn)}${[p.mode, p.reference].filter(Boolean).length ? ` (${[p.mode, p.reference].filter(Boolean).join(", ")})` : ""}`).join("; ");
        ws.addRow([
          ++sr, l.billNo || (inv.number ?? "Draft"), inv.invoiceDate, d.organisation ?? "", l.description, d.designation ?? "", d.product ?? "", d.scheme ?? "", d.mobile ?? "", plainNumber(d.emi) ?? d.emi ?? "", plainNumber(d.sanction) ?? d.sanction ?? "", disb, inv.partyName, d.dsaName ?? "", inv.partyGstin ?? "", d.branch ?? "", d.status ?? "", day(d.disburseDate), d.remarks ?? "", roi === null ? "" : roi / 100, l.ratePercent == null ? null : Number(l.ratePercent) / 100, disb ? r2(taxable / disb * 10000) / 10000 : null, plainNumber(d.pfShortfall) ?? d.pfShortfall ?? "", taxable, cgst, sgst, igst, total, tds, first ? inv.paid : null, first ? inv.pending : null,
          inv.number ?? "Draft", l.billNo ?? "", inv.status, inv.dueDate ?? null, inv.partyPan ?? "", inv.partyStateCode ?? "", inv.partyAddress ?? "", inv.sacCode ?? "", Number(inv.gstRate), Number(inv.tdsRate), inv.reverseCharge ? "Yes" : "No",
          first ? inv.net : null, first ? inv.payments.map((p) => new Date(p.paidOn).toISOString().slice(0, 10)).join(", ") : "", first ? inv.payments.map((p) => p.mode ?? "").filter(Boolean).join(", ") : "", first ? inv.payments.map((p) => p.reference ?? "").filter(Boolean).join(", ") : "", first ? receipts : "", first ? inv.notes ?? "" : "",
        ]);
      });
    }
    const last = ws.rowCount;
    const sumCols = [12, 24, 25, 26, 27, 28, 29, 30, 31];
    const totalRow = ws.addRow(heads.map((_, i) => {
      const c = i + 1;
      const letter = ws.getColumn(c).letter;
      if (c === 5) return "TOTAL";
      if (c === 22) return { formula: `IFERROR(X${last + 1}/L${last + 1},"")` };
      return sumCols.includes(c) ? { formula: `SUM(${letter}2:${letter}${last})` } : "";
    }));
    totalRow.font = { bold: true };
    for (const c of [3, 18, 35]) ws.getColumn(c).numFmt = "dd-mmm-yy";
    for (const c of [20, 21, 22]) ws.getColumn(c).numFmt = "0.00%";
    for (const c of [10, 11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 43]) ws.getColumn(c).numFmt = "#,##0.00";
    ws.views = [{ state: "frozen", ySplit: 1 }];
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    return { buffer, fileName: `Disb MIS - ${month || "all"}.xlsx` };
  }

  /** The invoice as an Excel sheet laid out like a printed tax invoice. */
  async excel(id: string) {
    const inv = await this.one(id);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Invoice", { pageSetup: { paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, orientation: "portrait" } });
    ws.columns = [{ width: 7 }, { width: 46 }, { width: 16 }, { width: 11 }, { width: 16 }];
    const bold = { bold: true };
    const thin = { style: "thin" as const };
    const money = '#,##0.00';
    const put = (r: number, c: number, v: ExcelJS.CellValue, f?: Partial<ExcelJS.Style>) => {
      const cell = ws.getCell(r, c);
      cell.value = v;
      if (f) Object.assign(cell, { style: { ...cell.style, ...f } });
      return cell;
    };
    const title = inv.direction === "RAISED" ? (inv.reverseCharge ? "TAX INVOICE (REVERSE CHARGE)" : "TAX INVOICE") : "BILL RECEIVED";
    ws.mergeCells("A1:E1");
    put(1, 1, inv.company.companyName, { font: { bold: true, size: 16 }, alignment: { horizontal: "center" } });
    ws.mergeCells("A2:E2");
    put(2, 1, [inv.company.address, inv.company.phone, inv.company.email].filter(Boolean).join(" | "), { alignment: { horizontal: "center", wrapText: true } });
    ws.mergeCells("A3:E3");
    put(3, 1, `GSTIN: ${inv.company.gstin}   PAN: ${inv.company.pan}`, { alignment: { horizontal: "center" } });
    ws.mergeCells("A5:E5");
    put(5, 1, title, { font: { bold: true, size: 13 }, alignment: { horizontal: "center" }, fill: { type: "pattern", pattern: "solid", fgColor: { argb: "FF1B3A5C" } } }).font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
    put(7, 1, "Invoice No.", { font: bold }); put(7, 2, inv.number ?? "(draft)");
    put(7, 4, "Date", { font: bold }); put(7, 5, inv.invoiceDate ? new Date(inv.invoiceDate).toISOString().slice(0, 10) : "");
    put(8, 1, "SAC", { font: bold }); put(8, 2, inv.sacCode ?? "");
    put(8, 4, "Due", { font: bold }); put(8, 5, inv.dueDate ? new Date(inv.dueDate).toISOString().slice(0, 10) : "");
    put(10, 1, inv.direction === "RAISED" ? "Bill to" : "Billed by", { font: bold });
    put(10, 2, inv.partyName, { font: bold });
    put(11, 2, inv.partyAddress ?? "");
    put(12, 2, [inv.partyGstin ? `GSTIN: ${inv.partyGstin}` : "", inv.partyPan ? `PAN: ${inv.partyPan}` : "", inv.partyStateCode ? `State code: ${inv.partyStateCode}` : ""].filter(Boolean).join("   "));
    const head = 14;
    ["Sr.", "Particulars", "Loan amount", "Rate %", "Amount (Rs.)"].forEach((h, i) => {
      const c = put(head, i + 1, h, { font: { bold: true, color: { argb: "FFFFFFFF" } }, fill: { type: "pattern", pattern: "solid", fgColor: { argb: "FF1B3A5C" } }, alignment: { horizontal: "center" } });
      c.border = { top: thin, bottom: thin, left: thin, right: thin };
    });
    let r = head + 1;
    for (const l of inv.lines) {
      put(r, 1, l.srNo, { alignment: { horizontal: "center" } });
      put(r, 2, [l.billNo ? `Bill no. ${l.billNo} - ${l.description}` : l.description, ...shownDetails(l.details as LineDetails | null)].join("\n"), { alignment: { wrapText: true, vertical: "top" } });
      if (l.loanAmount !== null) put(r, 3, l.loanAmount, { numFmt: money });
      if (l.ratePercent !== null) put(r, 4, l.ratePercent);
      put(r, 5, l.amount, { numFmt: money });
      for (let c = 1; c <= 5; c++) ws.getCell(r, c).border = { top: thin, bottom: thin, left: thin, right: thin };
      r++;
    }
    r++;
    const row = (label: string, value: number, strong = false) => {
      ws.mergeCells(r, 1, r, 4);
      put(r, 1, label, { font: strong ? bold : {}, alignment: { horizontal: "right" } });
      put(r, 5, value, { numFmt: money, font: strong ? bold : {} });
      r++;
    };
    row("Total before GST", inv.subtotal);
    if (inv.cgst || inv.sgst) { row(`CGST ${inv.gstRate / 2}%`, inv.cgst); row(`SGST ${inv.gstRate / 2}%`, inv.sgst); }
    if (inv.igst) row(`IGST ${inv.gstRate}%`, inv.igst);
    row("Invoice total", inv.total, true);
    if (inv.tds) row(`Less TDS ${inv.tdsRate}%`, -inv.tds);
    row("Amount payable", inv.net, true);
    r++;
    ws.mergeCells(r, 1, r, 5);
    put(r, 1, inv.words, { font: { italic: true }, alignment: { wrapText: true } });
    r += 2;
    if (inv.company.bankDetails && inv.direction === "RAISED") {
      ws.mergeCells(r, 1, r, 5);
      put(r, 1, `Bank details: ${inv.company.bankDetails}`, { alignment: { wrapText: true } });
      ws.getRow(r).height = 32;
      r += 2;
    }
    if (inv.notes) { ws.mergeCells(r, 1, r, 5); put(r, 1, inv.notes, { alignment: { wrapText: true } }); r += 2; }
    ws.mergeCells(r, 1, r, 5);
    put(r, 1, inv.company.footer, { font: { italic: true, size: 9 }, alignment: { horizontal: "center" } });
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    return { buffer, fileName: `${inv.number ?? "invoice"} - ${inv.partyName}`.replace(/[^A-Za-z0-9 ._-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) + ".xlsx" };
  }
}
