import { Body, Controller, Get, Header, Ip, Put, Query, StreamableFile } from "@nestjs/common";
import { AuditAction, Prisma, Role } from "@prisma/client";
import ExcelJS from "exceljs";
import { AuditService } from "../audit/audit.service";
import { CurrentUser, Roles, type AuthUser } from "../auth/auth.decorators";
import { PrismaService } from "../prisma/prisma.service";
import { SettingsService } from "../settings/settings.service";
import { clean, MONEY, table } from "./payout-statement";

const ID = "default";

@Controller("payout-statement")
@Roles(Role.ADMIN, Role.MANAGER)
export class PayoutStatementController {
  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
    private audit: AuditService,
  ) {}

  private async saved() {
    return clean((await this.prisma.payoutStatement.findUnique({ where: { id: ID } }))?.data);
  }

  /** month is "2026-10", by disbursement date in India; left out, everything. */
  private async build(month?: string) {
    const settings = await this.saved();
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month ?? "");
    const start = m ? new Date(`${m[1]}-${m[2]}-01T00:00:00+05:30`) : null;
    const end = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]), 1) - 5.5 * 3_600_000) : null;
    const found = await this.prisma.commission.findMany({
      where: start && end ? { disbursement: { disbursedAt: { gte: start, lt: end } } } : {},
      orderBy: { disbursement: { disbursedAt: "desc" } },
      take: 2000,
      include: {
        disbursement: {
          include: { application: { include: { loanProduct: true, lead: { select: { city: true } }, applicants: { where: { isPrimary: true }, take: 1 } } } },
        },
      },
    });
    return {
      settings,
      ...table(
        settings,
        found.map((c) => {
          const app = c.disbursement.application;
          return {
            id: c.id,
            customer: app.applicants[0]?.name ?? "",
            applicationNo: this.settings.applicationNo(app.seq, app.createdAt),
            fileNumber: app.bankReferenceNo ?? "",
            branch: app.lead?.city ?? "",
            state: "",
            product: app.loanProduct?.name ?? "",
            disbursedAt: c.disbursement.disbursedAt,
            disbursed: Number(c.disbursement.amount),
            rate: Number(c.grossRate),
            commission: Number(c.grossAmount),
          };
        }),
      ),
    };
  }

  @Get()
  view(@Query("month") month?: string) {
    return this.build(month);
  }

  @Put()
  async save(@Body() body: Record<string, unknown>, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    const data = clean(body) as unknown as Prisma.InputJsonValue;
    await this.prisma.payoutStatement.upsert({ where: { id: ID }, create: { id: ID, data }, update: { data } });
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "PayoutStatement", entityId: ID, entityLabel: "Payout statement saved", ip });
    return { ok: true };
  }

  @Get("export")
  @Header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
  async export(@Query("month") month?: string, @Query("ids") ids?: string) {
    const built = await this.build(month);
    const picked = new Set((ids ?? "").split(",").filter(Boolean));
    const { columns, settings } = built;
    const lines = picked.size ? built.lines.filter((l) => picked.has(l.id)) : built.lines;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Payout statement", { views: [{ state: "frozen", ySplit: 1 }] });
    ws.getRow(1).values = columns.map((c) => (c === "TDS" ? `TDS@${settings.tdsPercent}%` : c));
    // text stays text: a typed value is never read as a formula, and long account numbers keep every digit
    for (const l of lines) ws.addRow(columns.map((c) => l.values[c]));
    // one payment goes out as the one line; a total only means something across several
    if (lines.length > 1) {
      ws.addRow(columns.map((c, i) => (i === 0 ? "TOTAL" : MONEY.includes(c) ? Math.round(lines.reduce((t, l) => t + Number(l.values[c]), 0) * 100) / 100 : "")));
      ws.getRow(ws.rowCount).font = { bold: true };
    }
    const green = columns.indexOf("PRODUCT") + 1;
    ws.getRow(1).eachCell((cell, col) => {
      cell.font = { bold: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: col >= green ? "FF92D050" : "FFFFC000" } };
    });
    const side = { style: "thin" as const };
    ws.eachRow((row) => row.eachCell({ includeEmpty: true }, (cell) => (cell.border = { top: side, bottom: side, left: side, right: side })));
    columns.forEach((c, i) => {
      const column = ws.getColumn(i + 1);
      column.width = Math.min(48, Math.max(10, c.length + 4, ...lines.map((l) => String(l.values[c] ?? "").length + 3)));
      if (MONEY.includes(c)) column.numFmt = "#,##,##0.00";
      if (c === "RATE") column.numFmt = '0.00"%"';
    });
    return new StreamableFile(Buffer.from(await wb.xlsx.writeBuffer()), { disposition: `attachment; filename="Payout-statement-${/^\d{4}-\d{2}$/.test(month ?? "") ? month : "all"}.xlsx"` });
  }
}
