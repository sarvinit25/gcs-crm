import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { SettingsService } from "../settings/settings.service";
import type { PortalPart } from "./portal-shared";

@Injectable()
export class BorrowerPortalService {
  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
  ) {}

  /**
   * A borrower's own file, reduced to what they should see — the stage and the basics, plus only the parts staff have chosen
   * to show. Never internal notes, commission data, or another applicant's full record.
   */
  async me(applicationId: string) {
    const app = await this.prisma.application.findUnique({
      where: { id: applicationId },
      include: {
        loanProduct: { select: { name: true } },
        lender: { select: { name: true } },
        owner: { select: { name: true } },
        sanction: {
          select: {
            technicalStatus: true,
            financialStatus: true,
            legalStatus: true,
            sanctionedAmount: true,
            interestRate: true,
            tenureMonths: true,
            validTill: true,
          },
        },
        disbursements: {
          select: { type: true, amount: true, disbursedAt: true },
          orderBy: { disbursedAt: "desc" },
        },
      },
    });
    if (!app) throw new NotFoundException("Application not found");

    const disbursed = app.disbursements.reduce((sum, d) => sum + Number(d.amount), 0);

    const shown = (part: PortalPart) => app.portalShared.includes(part);
    const s = app.sanction;
    const status = shown("sanctionStatus");
    const terms = shown("sanctionTerms");
    return {
      applicationNo: this.settings.applicationNo(app.seq, app.createdAt),
      // who to reach, and where the other services are
      contact: { company: this.settings.get<string>("org.name"), phone: this.settings.get<string>("org.phone"), email: this.settings.get<string>("org.email") },
      siteUrl: (process.env["PUBLIC_SITE_URL"]?.trim() || "https://growthcapitalservices.in").replace(/\/+$/, ""),
      status: app.status,
      loanProduct: app.loanProduct.name,
      lender: shown("lender") ? (app.lender?.name ?? null) : null,
      requestedAmount: app.requestedAmount,
      tenureMonths: app.tenureMonths,
      createdAt: app.createdAt,
      advisor: app.owner?.name ?? null,
      bankLogin: shown("bankLogin") ? { done: !!app.bankLoginAt, at: app.bankLoginAt, bankReferenceNo: app.bankReferenceNo } : null,
      sanction:
        s && (status || terms)
          ? {
              technicalStatus: status ? s.technicalStatus : null,
              financialStatus: status ? s.financialStatus : null,
              legalStatus: status ? s.legalStatus : null,
              sanctionedAmount: terms ? s.sanctionedAmount : null,
              interestRate: terms ? s.interestRate : null,
              tenureMonths: terms ? s.tenureMonths : null,
              validTill: terms ? s.validTill : null,
            }
          : null,
      disbursements: shown("disbursements") ? app.disbursements : [],
      disbursedTotal: shown("disbursements") ? disbursed : 0,
      rejectionReason: app.status === "REJECTED" && shown("rejectionReason") ? app.rejectionReason : null,
    };
  }
}
