import { Injectable } from "@nestjs/common";
import { LeadStatus } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { SettingsService } from "../settings/settings.service";

@Injectable()
export class PartnerPortalService {
  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
  ) {}

  async me(partnerId: string) {
    return this.prisma.sourcingPartner.findUniqueOrThrow({
      where: { id: partnerId },
      select: {
        id: true,
        code: true,
        name: true,
        firm: true,
        phone: true,
        email: true,
        city: true,
        commissionRate: true,
        createdAt: true,
        manager: { select: { name: true } },
      },
    }).then((p) => ({ ...p, contact: { phone: this.settings.get<string>("org.phone"), email: this.settings.get<string>("org.email") } }));
  }

  async stats(partnerId: string) {
    const [total, converted] = await this.prisma.$transaction([
      this.prisma.lead.count({ where: { sourcingPartnerId: partnerId } }),
      this.prisma.lead.count({
        where: { sourcingPartnerId: partnerId, status: LeadStatus.CONVERTED },
      }),
    ]);
    return {
      totalReferred: total,
      converted,
      conversionRate: total ? Number(((converted / total) * 100).toFixed(1)) : 0,
    };
  }

  /** A partner sees only the leads they themselves referred — nothing else in the CRM. */
  async leads(partnerId: string) {
    const rows = await this.prisma.lead.findMany({
      where: { sourcingPartnerId: partnerId },
      select: {
        id: true,
        leadNo: true,
        name: true,
        status: true,
        createdAt: true,
        amount: true,
        loanProduct: { select: { name: true } },
        // only what this partner sent themselves
        files: { where: { source: "partner" }, select: { id: true, fileName: true, createdAt: true }, orderBy: { createdAt: "desc" } },
        // the file raised from the case: its stage and amounts, never its documents, applicants or notes
        application: { select: { seq: true, createdAt: true, status: true, requestedAmount: true, sanction: { select: { sanctionedAmount: true } }, disbursements: { select: { amount: true } } } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map(({ application: a, ...lead }) => ({
      ...lead,
      file: a && {
        fileNo: this.settings.applicationNo(a.seq, a.createdAt),
        status: a.status,
        requestedAmount: a.requestedAmount,
        sanctionedAmount: a.sanction?.sanctionedAmount ?? null,
        disbursedAmount: a.disbursements.reduce((sum, d) => sum + Number(d.amount), 0),
      },
    }));
  }

  /** The partner's own share of commission, case by case. */
  async payouts(partnerId: string) {
    const splits = await this.prisma.commissionSplit.findMany({
      where: { sourcingPartnerId: partnerId },
      select: { id: true, amount: true, sharePercent: true, status: true, paidAt: true, commission: { select: { disbursement: { select: { disbursedAt: true, application: { select: { seq: true, createdAt: true, lead: { select: { leadNo: true, name: true } } } } } } } } },
      take: 100,
    });
    return splits.map((s) => {
      const d = s.commission.disbursement;
      return { id: s.id, amount: s.amount, sharePercent: s.sharePercent, status: s.status, paidAt: s.paidAt, disbursedAt: d.disbursedAt, fileNo: this.settings.applicationNo(d.application.seq, d.application.createdAt), leadNo: d.application.lead?.leadNo ?? null, customer: d.application.lead?.name ?? "" };
    }).sort((a, b) => +new Date(b.disbursedAt) - +new Date(a.disbursedAt));
  }

  rateCard() {
    return this.prisma.commissionRateCard.findMany({
      where: { active: true },
      orderBy: { sortOrder: "asc" },
    });
  }
}
