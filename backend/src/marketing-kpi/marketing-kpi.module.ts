import { Body, Controller, Get, Module, Put } from "@nestjs/common";
import { Role } from "@prisma/client";
import { Roles } from "../auth/auth.decorators";
import { PrismaService } from "../prisma/prisma.service";
import { cleanSheet } from "./marketing-kpi";

const KEY = "marketing.kpi";

@Controller("marketing-kpi")
@Roles(Role.ADMIN, Role.MANAGER)
export class MarketingKpiController {
  constructor(private prisma: PrismaService) {}

  @Get()
  async get() {
    return cleanSheet((await this.prisma.setting.findUnique({ where: { key: KEY } }))?.value);
  }

  @Put()
  async save(@Body() body: Record<string, unknown>) {
    const value = cleanSheet(body);
    await this.prisma.setting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
    return value;
  }
}

@Module({ controllers: [MarketingKpiController] })
export class MarketingKpiModule {}
