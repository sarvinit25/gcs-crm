import { wordClauses } from "../common/word-search";
import { StorageService } from "../documents/storage.service";
import { detectFile, safeFileName } from "../documents/file-sniff";
import { randomUUID } from "crypto";
import { otherNote } from "../common/other-note";
import { EventsService } from "../events/events.service";
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { AuditAction, PayoutStatus, Prisma, Role } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { SettingsService } from "../settings/settings.service";
import type { AuthUser } from "../auth/auth.decorators";
import { rangeFilter, resolveRange } from "../common/date.util";
import {
  ClaimCommissionDto,
  CommissionExtraInputDto,
  CreateCommissionDto,
  ListCommissionsQuery,
  ReceiveCommissionDto,
  ReceiveGstDto,
  UpdateCommissionDetailsDto,
  UpdateCommissionDto,
  UpdateExtraDto,
  UpdateSplitDto,
  PaySplitDto,
} from "./dto/commission.dto";
import { percentOf, round2 } from "../common/loan-math";
import { commissionOverview, type OverviewRow } from "./commission-overview";
import { gstOf, reportRow, reportTotals } from "./commission-report";

const SPLIT_INCLUDE = {
  user: { select: { id: true, name: true } },
  sourcingPartner: { select: { id: true, name: true } },
  payments: { orderBy: { paidAt: "asc" as const } },
};

const COMMISSION_INCLUDE = { splits: { include: SPLIT_INCLUDE }, extras: true, receipts: { orderBy: { receivedAt: "asc" as const } } };

const APPLICATION_SUMMARY = {
  select: {
    id: true,
    seq: true,
    createdAt: true,
    status: true,
    loanProduct: { select: { id: true, name: true } },
    lender: { select: { id: true, name: true } },
    owner: { select: { id: true, name: true } },
    applicants: { where: { isPrimary: true }, take: 1, select: { name: true } },
  },
};

@Injectable()
export class CommissionsService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private settings: SettingsService,
    private events?: EventsService,
    private storage?: StorageService,
  ) {}

  private scopeFor(user: AuthUser): Prisma.ApplicationWhereInput {
    return user.role === Role.ADVISOR ? { ownerId: user.id } : {};
  }

  private applicationNo(app: { seq: number; createdAt: Date }) {
    return this.settings.applicationNo(app.seq, app.createdAt);
  }

  async getForDisbursement(disbursementId: string, user: AuthUser) {
    const disbursement = await this.prisma.disbursement.findFirst({
      where: { id: disbursementId, application: this.scopeFor(user) },
      select: { id: true },
    });
    if (!disbursement) throw new NotFoundException("Disbursement not found");

    return this.prisma.commission.findUnique({
      where: { disbursementId },
      include: COMMISSION_INCLUDE,
    });
  }

  async createForDisbursement(
    disbursementId: string,
    dto: CreateCommissionDto,
    user: AuthUser,
    ip?: string,
  ) {
    const disbursement = await this.prisma.disbursement.findFirst({
      where: { id: disbursementId, application: this.scopeFor(user) },
      include: {
        application: { select: { id: true, seq: true, createdAt: true } },
        commission: { select: { id: true } },
      },
    });
    if (!disbursement) throw new NotFoundException("Disbursement not found");
    if (disbursement.commission) {
      throw new BadRequestException("A commission is already recorded against this payout");
    }

    const payout = Number(disbursement.amount);

    // The lender's commission is quoted either as a rate on the payout or as a flat sum.
    if (dto.grossRate === undefined && dto.grossAmount === undefined) {
      throw new BadRequestException("Give the commission as a rate or as an amount");
    }
    const grossAmount = round2(dto.grossAmount ?? payout * ((dto.grossRate as number) / 100));
    if (grossAmount > payout) {
      throw new BadRequestException("The commission can't be more than the amount disbursed");
    }
    const grossRate = dto.grossRate ?? percentOf(grossAmount, payout);

    const splitsInput = dto.splits ?? [];
    let splitTotal = 0;
    const splitRows = splitsInput.map((split) => {
      if (!split.userId && !split.sourcingPartnerId) {
        throw new BadRequestException("Each split needs a staff member or a sourcing partner");
      }
      if (split.userId && split.sourcingPartnerId) {
        throw new BadRequestException("A split can't be both a staff member and a sourcing partner");
      }
      if (split.sharePercent === undefined && split.amount === undefined) {
        throw new BadRequestException("Each split needs a share or an amount");
      }
      const amount = round2(split.amount ?? grossAmount * ((split.sharePercent as number) / 100));
      splitTotal += amount;
      return {
        userId: split.userId,
        sourcingPartnerId: split.sourcingPartnerId,
        stakeholderRole: split.stakeholderRole,
        tdsRate: split.tdsRate ?? 0,
        tdsAmount: round2((amount * (split.tdsRate ?? 0)) / 100),
        remarks: split.remarks?.trim() || null,
        sharePercent: split.sharePercent ?? percentOf(amount, grossAmount),
        amount,
      };
    });
    // A cent of rounding is not an overpayment.
    if (splitTotal > grossAmount + 0.01) {
      throw new BadRequestException("Splits can't add up to more than the commission");
    }

    const commission = await this.prisma.$transaction(async (tx) => {
      const created = await tx.commission.create({
        data: {
          disbursementId,
          grossRate,
          grossAmount,
          receivedAt: dto.receivedAt,
          corporateDsa: dto.corporateDsa?.trim() || null,
          bankRate: dto.bankRate ?? (dto.bankAmount !== undefined ? percentOf(dto.bankAmount, payout) : null),
          bankAmount: dto.bankAmount ?? (dto.bankRate !== undefined ? round2(payout * (dto.bankRate / 100)) : null),
          ...(dto.gstRate !== undefined && { gstRate: dto.gstRate }),
          ...(dto.tdsRate !== undefined && { tdsRate: dto.tdsRate }),
        },
      });

      if (splitRows.length) {
        await tx.commissionSplit.createMany({
          data: splitRows.map((row) => ({ commissionId: created.id, ...row })),
        });
      }
      if (dto.extras?.length) {
        await tx.commissionExtra.createMany({
          data: dto.extras.map((extra) => ({ commissionId: created.id, ...extra, sourceOther: otherNote(extra.source, extra.sourceOther) })),
        });
      }

      return tx.commission.findUniqueOrThrow({
        where: { id: created.id },
        include: COMMISSION_INCLUDE,
      });
    });

    await this.audit.record({
      actor: user,
      action: AuditAction.CREATE,
      entity: "Commission",
      entityId: commission.id,
      entityLabel: this.applicationNo(disbursement.application),
      changes: {
        grossRate: { from: null, to: grossRate },
        grossAmount: { from: null, to: grossAmount },
      },
      ip,
    });

    this.events?.emit("COMMISSION_CREATED", { commissionId: commission.id });
    return commission;
  }

  async updateStatus(id: string, dto: UpdateCommissionDto, user: AuthUser, ip?: string) {
    const commission = await this.prisma.commission.findFirst({
      where: { id, disbursement: { application: this.scopeFor(user) } },
      include: { disbursement: { include: { application: { select: { seq: true, createdAt: true } } } } },
    });
    if (!commission) throw new NotFoundException("Commission not found");

    const updated = await this.prisma.commission.update({
      where: { id },
      data: {
        ...(dto.status && { status: dto.status }),
        ...(dto.status === PayoutStatus.CLAIMED && !commission.claimedAt && { claimedAt: new Date() }),
        ...(dto.receivedAt !== undefined && { receivedAt: dto.receivedAt }),
      },
      include: COMMISSION_INCLUDE,
    });

    await this.audit.recordUpdate({
      actor: user,
      entity: "Commission",
      entityId: id,
      entityLabel: this.applicationNo(commission.disbursement.application),
      changes: {
        ...(dto.status && { status: { from: commission.status, to: dto.status } }),
      },
      ip,
    });

    if (dto.status && dto.status !== commission.status) this.events?.emit("COMMISSION_STATUS", { commissionId: id });
    return updated;
  }

  private async loadForLifecycle(id: string, user: AuthUser) {
    const commission = await this.prisma.commission.findFirst({
      where: { id, disbursement: { application: this.scopeFor(user) } },
      include: { disbursement: { include: { application: { select: { seq: true, createdAt: true } } } } },
    });
    if (!commission) throw new NotFoundException("Commission not found");
    return commission;
  }

  /** The lender has been asked for the money — it is now owed, not merely due. */
  async claim(id: string, dto: ClaimCommissionDto, user: AuthUser, ip?: string) {
    const commission = await this.loadForLifecycle(id, user);
    if (commission.status !== PayoutStatus.PENDING) {
      throw new BadRequestException(
        commission.status === PayoutStatus.CLAIMED
          ? "This commission has already been claimed"
          : "Only a commission that is still due can be claimed",
      );
    }

    const updated = await this.prisma.commission.update({
      where: { id },
      data: {
        status: PayoutStatus.CLAIMED,
        claimedAt: dto.claimedAt ?? new Date(),
        claimNote: dto.note,
      },
      include: COMMISSION_INCLUDE,
    });

    await this.audit.recordUpdate({
      actor: user,
      entity: "Commission",
      entityId: id,
      entityLabel: this.applicationNo(commission.disbursement.application),
      changes: { status: { from: commission.status, to: PayoutStatus.CLAIMED } },
      ip,
    });
    this.events?.emit("COMMISSION_STATUS", { commissionId: id });
    return updated;
  }

  /**
   * Money from the lender has landed. Amounts add up across receipts, so a
   * lender that pays in parts moves the commission to PARTIAL until the last
   * rupee arrives.
   */
  async receive(id: string, dto: ReceiveCommissionDto, user: AuthUser, ip?: string) {
    const commission = await this.loadForLifecycle(id, user);
    if (commission.status === PayoutStatus.PAID) {
      throw new BadRequestException("This commission has already been received in full");
    }

    const gross = Number(commission.grossAmount);
    const already = Number(commission.receivedAmount ?? 0);
    const outstanding = round2(gross - already);
    const amount = round2(dto.amount ?? outstanding);
    if (amount > outstanding + 0.01) {
      throw new BadRequestException(
        `Only ${outstanding.toFixed(2)} is still outstanding on this commission`,
      );
    }
    // The payer may have held back TDS out of this amount; the rest, and any GST, is what reached the bank.
    const tds = round2(dto.tds ?? 0);
    if (tds > amount + 0.01) throw new BadRequestException("The TDS can't be more than the amount received");
    const gst = round2(dto.gst ?? 0);
    const gstDue = gstOf(commission.grossAmount, commission.gstRate);
    const gstIn = Number(commission.gstReceivedAmount);
    if (gst > round2(gstDue - gstIn) + 0.01) throw new BadRequestException(`Only ${round2(gstDue - gstIn).toFixed(2)} of GST is still to come`);
    const total = round2(already + amount);
    const settled = total >= gross - 0.01;
    const status = settled ? PayoutStatus.PAID : PayoutStatus.PARTIAL;

    const updated = await this.prisma.commission.update({
      where: { id },
      data: {
        status,
        receivedAmount: total,
        receivedAt: dto.receivedAt ?? new Date(),
        tdsDeducted: round2(Number(commission.tdsDeducted) + tds),
        ...(gst > 0 && { gstReceivedAmount: round2(gstIn + gst), gstReceivedAt: dto.receivedAt ?? new Date() }),
        receipts: { create: { amount, tds, gst, receivedAt: dto.receivedAt ?? new Date(), reference: dto.reference || null } },
        ...(dto.reference && { receivedRef: dto.reference }),
      },
      include: COMMISSION_INCLUDE,
    });

    await this.audit.recordUpdate({
      actor: user,
      entity: "Commission",
      entityId: id,
      entityLabel: this.applicationNo(commission.disbursement.application),
      changes: {
        status: { from: commission.status, to: status },
        receivedAmount: { from: already, to: total },
      },
      ip,
    });
    this.events?.emit("COMMISSION_STATUS", { commissionId: id });
    return updated;
  }

  /** The GST on a commission, received on its own: a Corporate DSA pays it a month later, after GCS has paid it on the portal and sent the B2B invoice. */
  async receiveGst(id: string, dto: ReceiveGstDto, user: AuthUser, ip?: string) {
    const commission = await this.loadForLifecycle(id, user);
    const due = gstOf(commission.grossAmount, commission.gstRate);
    const already = Number(commission.gstReceivedAmount);
    const outstanding = round2(due - already);
    const amount = dto.amount === undefined ? 0 : round2(dto.amount);
    if (amount > outstanding + 0.01) throw new BadRequestException(`Only ${outstanding.toFixed(2)} of GST is still to come`);
    const receivedAt = dto.receivedAt ?? new Date();
    const updated = await this.prisma.commission.update({
      where: { id },
      data: {
        ...(dto.portalPaidAt !== undefined && { gstPortalPaidAt: dto.portalPaidAt }),
        ...(dto.b2bInvoiceAt !== undefined && { b2bInvoiceAt: dto.b2bInvoiceAt }),
        ...(amount > 0 && {
          gstReceivedAmount: round2(already + amount),
          gstReceivedAt: receivedAt,
          ...(dto.reference && { gstRef: dto.reference }),
          receipts: { create: { amount: 0, gst: amount, receivedAt, reference: dto.reference || null } },
        }),
      },
      include: COMMISSION_INCLUDE,
    });
    await this.audit.recordUpdate({
      actor: user,
      entity: "Commission",
      entityId: id,
      entityLabel: this.applicationNo(commission.disbursement.application),
      changes: { gstReceived: { from: already, to: round2(already + amount) } },
      ip,
    });
    return updated;
  }

  /** Who pays GCS, the bank's own rate and the GST and TDS rates for this commission. */
  async updateDetails(id: string, dto: UpdateCommissionDetailsDto, user: AuthUser, ip?: string) {
    const commission = await this.loadForLifecycle(id, user);
    const payout = Number(commission.disbursement.amount);
    const bankAmount = dto.bankAmount ?? (dto.bankRate !== undefined ? round2(payout * (dto.bankRate / 100)) : undefined);
    const bankRate = dto.bankRate ?? (dto.bankAmount !== undefined ? percentOf(dto.bankAmount, payout) : undefined);
    const updated = await this.prisma.commission.update({
      where: { id },
      data: {
        ...(dto.corporateDsa !== undefined && { corporateDsa: dto.corporateDsa.trim() || null }),
        ...(bankRate !== undefined && { bankRate }),
        ...(bankAmount !== undefined && { bankAmount }),
        ...(dto.gstRate !== undefined && { gstRate: dto.gstRate }),
        ...(dto.tdsRate !== undefined && { tdsRate: dto.tdsRate }),
        ...(dto.gstPortalPaidAt !== undefined && { gstPortalPaidAt: dto.gstPortalPaidAt }),
        ...(dto.b2bInvoiceAt !== undefined && { b2bInvoiceAt: dto.b2bInvoiceAt }),
      },
      include: COMMISSION_INCLUDE,
    });
    await this.audit.recordUpdate({
      actor: user,
      entity: "Commission",
      entityId: id,
      entityLabel: this.applicationNo(commission.disbursement.application),
      changes: {
        ...(dto.corporateDsa !== undefined && { corporateDsa: { from: commission.corporateDsa, to: dto.corporateDsa.trim() || null } }),
        ...(dto.gstRate !== undefined && { gstRate: { from: commission.gstRate.toString(), to: dto.gstRate } }),
        ...(dto.tdsRate !== undefined && { tdsRate: { from: commission.tdsRate.toString(), to: dto.tdsRate } }),
      },
      ip,
    });
    return updated;
  }

  async addExtra(id: string, dto: CommissionExtraInputDto, user: AuthUser, ip?: string) {
    const commission = await this.loadForLifecycle(id, user);
    const extra = await this.prisma.commissionExtra.create({ data: { commissionId: id, ...dto, sourceOther: otherNote(dto.source, dto.sourceOther) } });

    await this.audit.recordUpdate({
      actor: user,
      entity: "Commission",
      entityId: id,
      entityLabel: this.applicationNo(commission.disbursement.application),
      changes: { [`extra ${dto.source}`]: { from: null, to: dto.amount } },
      ip,
    });
    return extra;
  }

  async updateExtra(id: string, extraId: string, dto: UpdateExtraDto, user: AuthUser, ip?: string) {
    const commission = await this.loadForLifecycle(id, user);
    const extra = await this.prisma.commissionExtra.findFirst({ where: { id: extraId, commissionId: id } });
    if (!extra) throw new NotFoundException("Extra commission not found");

    const updated = await this.prisma.commissionExtra.update({
      where: { id: extraId },
      data: {
        ...(dto.status && { status: dto.status }),
        // Paid money carries a date even when the caller didn't type one.
        ...(dto.receivedAt !== undefined
          ? { receivedAt: dto.receivedAt }
          : dto.status === PayoutStatus.PAID && !extra.receivedAt
            ? { receivedAt: new Date() }
            : {}),
      },
    });

    await this.audit.recordUpdate({
      actor: user,
      entity: "Commission",
      entityId: id,
      entityLabel: this.applicationNo(commission.disbursement.application),
      changes: dto.status ? { [`extra ${extra.source}`]: { from: extra.status, to: dto.status } } : {},
      ip,
    });
    return updated;
  }

  async removeExtra(id: string, extraId: string, user: AuthUser, ip?: string) {
    const commission = await this.loadForLifecycle(id, user);
    const extra = await this.prisma.commissionExtra.findFirst({ where: { id: extraId, commissionId: id } });
    if (!extra) throw new NotFoundException("Extra commission not found");
    await this.prisma.commissionExtra.delete({ where: { id: extraId } });

    await this.audit.recordUpdate({
      actor: user,
      entity: "Commission",
      entityId: id,
      entityLabel: this.applicationNo(commission.disbursement.application),
      changes: { [`extra ${extra.source}`]: { from: extra.amount.toString(), to: null } },
      ip,
    });
    return { ok: true };
  }

  async updateSplitStatus(
    commissionId: string,
    splitId: string,
    dto: UpdateSplitDto,
    user: AuthUser,
    ip?: string,
  ) {
    const split = await this.prisma.commissionSplit.findFirst({
      where: {
        id: splitId,
        commissionId,
        commission: { disbursement: { application: this.scopeFor(user) } },
      },
      include: {
        commission: {
          include: { disbursement: { include: { application: { select: { seq: true, createdAt: true } } } } },
        },
      },
    });
    if (!split) throw new NotFoundException("Commission split not found");

    const updated = await this.prisma.commissionSplit.update({
      where: { id: splitId },
      data: {
        ...(dto.status && { status: dto.status }),
        // A payout marked paid carries a date; moving it back clears it.
        ...(dto.paidAt !== undefined
          ? { paidAt: dto.paidAt }
          : dto.status && { paidAt: dto.status === PayoutStatus.PAID ? (split.paidAt ?? new Date()) : null }),
        ...(dto.stakeholderRole !== undefined && { stakeholderRole: dto.stakeholderRole }),
        ...(dto.remarks !== undefined && { remarks: dto.remarks.trim() || null }),
        ...(dto.tdsRate !== undefined && { tdsRate: dto.tdsRate, tdsAmount: round2((Number(split.amount) * dto.tdsRate) / 100) }),
      },
      include: SPLIT_INCLUDE,
    });

    await this.audit.recordUpdate({
      actor: user,
      entity: "CommissionSplit",
      entityId: splitId,
      entityLabel: this.applicationNo(split.commission.disbursement.application),
      changes: {
        ...(dto.status && { status: { from: split.status, to: dto.status } }),
      },
      ip,
    });

    return updated;
  }

  /** Records one payment to a person; the share is marked paid once the payments add up to it. */
  async paySplit(commissionId: string, splitId: string, dto: PaySplitDto, user: AuthUser, ip?: string, file?: { originalname: string; size: number; buffer: Buffer }) {
    const split = await this.prisma.commissionSplit.findFirst({
      where: { id: splitId, commissionId, commission: { disbursement: { application: this.scopeFor(user) } } },
      include: { payments: true, commission: { include: { disbursement: { include: { application: { select: { seq: true, createdAt: true } } } } } } },
    });
    if (!split) throw new NotFoundException("Commission split not found");
    const already = round2(split.payments.reduce((t, p) => t + Number(p.amount), 0));
    // The person is paid their share less any TDS GCS holds back.
    const payable = round2(Number(split.amount) - Number(split.tdsAmount));
    const due = split.status === PayoutStatus.PAID ? 0 : round2(payable - already);
    const amount = round2(dto.amount);
    if (amount > due + 0.01) throw new BadRequestException(`Only ${due.toFixed(2)} is still to be paid on this share`);
    const settled = already + amount >= payable - 0.01;
    const paidAt = dto.paidAt ? new Date(dto.paidAt) : new Date();
    // The screenshot is filed first, so one that is refused leaves nothing half recorded. It is kept apart from the
    // application's documents, which a customer can see.
    const proof = file ? await this.storeProof(splitId, file) : {};
    const updated = await this.prisma.commissionSplit.update({
      where: { id: splitId },
      data: {
        status: settled ? PayoutStatus.PAID : PayoutStatus.PARTIAL,
        paidAt: settled ? paidAt : null,
        payments: { create: { amount, paidAt, reference: dto.reference || null, fromAccount: dto.fromAccount?.trim() || null, toAccount: dto.toAccount?.trim() || null, ...proof } },
      },
      include: SPLIT_INCLUDE,
    });
    await this.audit.recordUpdate({
      actor: user,
      entity: "CommissionSplit",
      entityId: splitId,
      entityLabel: this.applicationNo(split.commission.disbursement.application),
      changes: { paidAmount: { from: already, to: round2(already + amount) } },
      ip,
    });
    return updated;
  }

  /** Takes back a payment recorded by mistake; the share's status follows what is left. */
  async removeSplitPayment(commissionId: string, splitId: string, paymentId: string, user: AuthUser, ip?: string) {
    const split = await this.prisma.commissionSplit.findFirst({
      where: { id: splitId, commissionId, commission: { disbursement: { application: this.scopeFor(user) } } },
      include: { payments: true, commission: { include: { disbursement: { include: { application: { select: { seq: true, createdAt: true } } } } } } },
    });
    const payment = split?.payments.find((p) => p.id === paymentId);
    if (!split || !payment) throw new NotFoundException("Payment not found");
    const before = round2(split.payments.reduce((t, p) => t + Number(p.amount), 0));
    const left = round2(before - Number(payment.amount));
    const settled = left >= Number(split.amount) - Number(split.tdsAmount) - 0.01;
    await this.prisma.splitPayment.delete({ where: { id: paymentId } });
    const updated = await this.prisma.commissionSplit.update({
      where: { id: splitId },
      data: { status: settled ? PayoutStatus.PAID : left > 0 ? PayoutStatus.PARTIAL : PayoutStatus.PENDING, ...(!settled && { paidAt: null }) },
      include: SPLIT_INCLUDE,
    });
    await this.audit.recordUpdate({
      actor: user,
      entity: "CommissionSplit",
      entityId: splitId,
      entityLabel: this.applicationNo(split.commission.disbursement.application),
      changes: { paidAmount: { from: before, to: left } },
      ip,
    });
    return updated;
  }

  private async storeProof(splitId: string, file: { originalname: string; size: number; buffer: Buffer }) {
    const detected = detectFile(file.buffer);
    if (!detected) throw new BadRequestException("The payment screenshot must be a picture or a PDF");
    const proofKey = `payments/${splitId}/${randomUUID()}${detected.extension}`;
    await this.storage!.put(proofKey, file.buffer, detected.mime);
    return { proofKey, proofName: safeFileName(file.originalname, detected.extension), proofMime: detected.mime };
  }

  async proofUrl(commissionId: string, paymentId: string, user: AuthUser) {
    const payment = await this.prisma.splitPayment.findFirst({
      where: { id: paymentId, split: { commissionId, commission: { disbursement: { application: this.scopeFor(user) } } } },
    });
    if (!payment?.proofKey) throw new NotFoundException("No screenshot on this payment");
    const minutes = this.settings.get<number>("documents.downloadLinkMinutes");
    return { url: await this.storage!.signedDownloadUrl(payment.proofKey, payment.proofName!, minutes * 60, payment.proofMime!) };
  }

  private buildWhere(query: ListCommissionsQuery, user: AuthUser): Prisma.CommissionWhereInput {
    const seqFromSearch = query.search ? Number(query.search.replace(/^.*-/, "")) : NaN;

    const disbursementWhere: Prisma.DisbursementWhereInput = {
      ...(rangeFilter(resolveRange(query)) && { disbursedAt: rangeFilter(resolveRange(query)) }),
      application: {
        ...this.scopeFor(user),
        ...(query.lenderId && { lenderId: query.lenderId }),
        ...(query.search && {
          OR: [
            ...(Number.isFinite(seqFromSearch) ? [{ seq: seqFromSearch }] : []),
            { AND: wordClauses(query.search, (w) => [{ applicants: { some: { name: { contains: w, mode: "insensitive" as const } } } }]) },
          ],
        }),
      },
    };

    return {
      ...(query.status && { status: query.status }),
      disbursement: disbursementWhere,
    };
  }

  /** Money not yet recorded, what each lender owes and who is still to be paid, across every disbursed payout. */
  async overview(query: ListCommissionsQuery, user: AuthUser) {
    const range = rangeFilter(resolveRange(query));
    const where = this.buildWhere({ ...query, status: undefined }, user).disbursement as Prisma.DisbursementWhereInput;
    const found = await this.prisma.disbursement.findMany({
      where: { ...where, ...(range && { disbursedAt: range }) },
      orderBy: { disbursedAt: "desc" },
      select: {
        id: true,
        amount: true,
        disbursedAt: true,
        application: {
          select: {
            id: true,
            seq: true,
            createdAt: true,
            lenderId: true,
            loanProductId: true,
            loanProduct: { select: { name: true } },
            lender: { select: { id: true, name: true, defaultCommission: true } },
            applicants: { where: { isPrimary: true }, take: 1, select: { name: true } },
            sanction: { select: { commissionPercent: true } },
          },
        },
        commission: {
          include: {
            extras: true,
            splits: {
              include: {
                payments: true,
                user: { select: { id: true, name: true } },
                sourcingPartner: { select: { id: true, name: true, bankName: true, accountNumber: true, ifsc: true } },
              },
            },
          },
        },
      },
    });

    // The lender's agreed rate for that loan type, for payouts whose sanction carries none.
    const policies = await this.prisma.lenderPolicy.findMany({
      where: { commissionPercent: { not: null } },
      select: { lenderId: true, loanProductId: true, commissionPercent: true },
    });
    const terms = new Map(policies.map((p) => [`${p.lenderId}:${p.loanProductId}`, Number(p.commissionPercent)]));

    const rows: OverviewRow[] = found.map((d) => {
      const a = d.application;
      const sanctioned = a.sanction?.commissionPercent;
      const policy = terms.get(`${a.lenderId}:${a.loanProductId}`);
      const usual = a.lender?.defaultCommission;
      return {
        id: d.id,
        amount: d.amount,
        disbursedAt: d.disbursedAt,
        application: {
          id: a.id,
          applicationNo: this.applicationNo(a),
          applicant: a.applicants[0]?.name ?? null,
          loan: a.loanProduct?.name ?? null,
          lender: a.lender ? { id: a.lender.id, name: a.lender.name } : null,
        },
        expected:
          sanctioned != null
            ? { rate: Number(sanctioned), from: "sanction" }
            : policy !== undefined
              ? { rate: policy, from: "lender terms" }
              : usual != null
                ? { rate: Number(usual), from: "lender default" }
                : null,
        commission: d.commission,
      };
    });
    return commissionOverview(rows);
  }

  /** The invoice each commission was billed on, with where its payment stands. */
  private async invoiceFor(commissionIds: string[]) {
    const lines = await this.prisma.invoiceLine.findMany({
      where: { commissionId: { in: commissionIds }, invoice: { direction: "RAISED", status: { not: "CANCELLED" } } },
      select: { commissionId: true, invoice: { select: { id: true, number: true, status: true, net: true, payments: { select: { amount: true } } } } },
    });
    return new Map(
      lines.map((l) => {
        const paid = l.invoice.payments.reduce((t, p) => t + Number(p.amount), 0);
        const payState = l.invoice.status === "DRAFT" ? "Draft" : paid <= 0 ? "Pending" : paid + 0.005 >= Number(l.invoice.net) ? "Paid" : "Part paid";
        return [l.commissionId!, { id: l.invoice.id, number: l.invoice.number, payState }];
      }),
    );
  }

  private async reportRows(query: ListCommissionsQuery, user: AuthUser) {
    const where = this.buildWhere(query, user);
    const found = await this.prisma.commission.findMany({
      where,
      orderBy: { disbursement: { disbursedAt: "desc" } },
      take: 2000,
      include: {
        receipts: true,
        splits: { include: { payments: true, user: { select: { name: true } }, sourcingPartner: { select: { name: true } } } },
        disbursement: {
          select: {
            amount: true,
            disbursedAt: true,
            applicationId: true,
            application: {
              select: {
                seq: true,
                createdAt: true,
                loanProduct: { select: { name: true } },
                lender: { select: { name: true } },
                applicants: { where: { isPrimary: true }, take: 1, select: { name: true } },
                sanction: { select: { sanctionedAmount: true } },
              },
            },
          },
        },
      },
    });
    // How much of each loan has been drawn in all, not just in the dates asked for.
    const drawn = await this.prisma.disbursement.groupBy({
      by: ["applicationId"],
      where: { applicationId: { in: [...new Set(found.map((c) => c.disbursement.applicationId))] } },
      _sum: { amount: true },
    });
    const drawnBy = new Map(drawn.map((d) => [d.applicationId, d._sum.amount]));
    const invoices = await this.invoiceFor(found.map((c) => c.id));
    const rows = found.map((c) => {
      const d = c.disbursement;
      const { receipts, splits, disbursement, ...commission } = c;
      void disbursement;
      return { ...reportRow({
        applicationNo: this.applicationNo(d.application),
        applicant: d.application.applicants[0]?.name ?? null,
        lender: d.application.lender?.name ?? null,
        product: d.application.loanProduct?.name ?? null,
        sanctioned: d.application.sanction?.sanctionedAmount ?? null,
        disbursedTotal: drawnBy.get(d.applicationId) ?? d.amount,
        disbursedAmount: d.amount,
        disbursedAt: d.disbursedAt,
        commission: { ...commission, receipts, splits },
      }), invoice: invoices.get(c.id) ?? null };
    });
    return rows;
  }

  /** One line per case with the whole commission cycle, and the totals across them. */
  async report(query: ListCommissionsQuery, user: AuthUser) {
    const rows = await this.reportRows(query, user);
    return { rows, totals: reportTotals(rows) };
  }

  async reportRowsForExport(query: ListCommissionsQuery, user: AuthUser) {
    return this.reportRows(query, user);
  }

  /** Firm-wide commission ledger. */
  async findAll(query: ListCommissionsQuery, user: AuthUser) {
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 25, 100);
    const where = this.buildWhere(query, user);

    const [items, total, totals] = await this.prisma.$transaction([
      this.prisma.commission.findMany({
        where,
        include: {
          disbursement: {
            select: { id: true, amount: true, disbursedAt: true, application: APPLICATION_SUMMARY },
          },
          splits: { include: SPLIT_INCLUDE },
          extras: true,
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.commission.count({ where }),
      this.prisma.commission.aggregate({ where, _sum: { grossAmount: true } }),
    ]);

    const invoices = await this.invoiceFor(items.map((c) => c.id));
    const byStatus = await this.prisma.commission.groupBy({
      by: ["status"],
      where,
      orderBy: { status: "asc" },
      _sum: { grossAmount: true, receivedAmount: true },
      _count: { _all: true },
    });

    // Where the money stands across the whole filtered ledger, not just this page.
    const summary = Object.fromEntries(
      Object.values(PayoutStatus).map((status) => {
        const row = byStatus.find((r) => r.status === status);
        return [
          status,
          {
            count: row?._count._all ?? 0,
            amount: Number(row?._sum.grossAmount ?? 0),
            received: Number(row?._sum.receivedAmount ?? 0),
          },
        ];
      }),
    );

    return {
      items: items.map((c) => ({
        ...c,
        invoice: invoices.get(c.id) ?? null,
        disbursement: {
          ...c.disbursement,
          application: {
            ...c.disbursement.application,
            applicationNo: this.applicationNo(c.disbursement.application),
          },
        },
      })),
      total,
      page,
      pageSize,
      totalAmount: totals._sum.grossAmount ?? 0,
      summary,
    };
  }
}
