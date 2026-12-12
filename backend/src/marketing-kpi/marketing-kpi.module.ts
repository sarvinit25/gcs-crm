import { BadRequestException, Body, Controller, Get, Module, Post, Put, Query } from "@nestjs/common";
import { Role } from "@prisma/client";
import { Roles } from "../auth/auth.decorators";
import { PrismaService } from "../prisma/prisma.service";
import { cleanSheet } from "./marketing-kpi";
import { crmFigures } from "./crm-figures";
import { monthSheet, sheetKey } from "./months";
import { validMonth } from "../expenses/expenses";

const need = (month: string) => {
  if (!validMonth(month)) throw new BadRequestException("Choose a month.");
  return month;
};

@Controller("marketing-kpi")
@Roles(Role.ADMIN, Role.MANAGER)
export class MarketingKpiController {
  constructor(private prisma: PrismaService) {}

  @Get()
  get(@Query("month") month: string) {
    return monthSheet(this.prisma, need(month));
  }

  /** The CRM's own counts for each dated week, and by lead source over those weeks. Nothing is saved: the page puts them in for the person to check. */
  @Post("fill")
  fill(@Body() body: { weeks?: { id?: unknown; date?: unknown }[] }) {
    const weeks = (Array.isArray(body?.weeks) ? body.weeks : [])
      .slice(0, 60)
      .filter((w): w is { id: string; date: string } => typeof w?.id === "string" && typeof w.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(w.date) && !Number.isNaN(Date.parse(w.date)));
    if (!weeks.length) throw new BadRequestException("Put a date on at least one week first.");
    return crmFigures(this.prisma, weeks);
  }

  @Put()
  async save(@Query("month") month: string, @Body() body: Record<string, unknown>) {
    const key = sheetKey(need(month));
    const value = cleanSheet(body);
    await this.prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
    return value;
  }
}

@Module({ controllers: [MarketingKpiController] })
export class MarketingKpiModule {}
