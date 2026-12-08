import { BadRequestException, Body, Controller, ForbiddenException, Get, Module, Put, Query } from "@nestjs/common";
import { AuditAction, Role } from "@prisma/client";
import { CurrentUser, Roles, type AuthUser } from "../auth/auth.decorators";
import { AuditService } from "../audit/audit.service";
import { PrismaService } from "../prisma/prisma.service";
import { MARKETING_HEADS, OFFICE_HEADS, blankAmounts, cleanHeads, defaultHeads, totalOf, validMonth, type Kind, type MonthSheet } from "./expenses";

const key = (m: string) => `expenses.${m}`;
const KINDS: Kind[] = ["marketing", "office"];

@Controller("expenses")
@Roles(Role.ADMIN, Role.MANAGER)
export class ExpensesController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  /** The month's sheet. A month with nothing saved starts from the heads of the latest earlier month (amounts blank), or the standard list. Office expenses are for the Super Admin only. */
  @Get()
  async get(@Query("month") month: string, @CurrentUser() user: AuthUser) {
    if (!validMonth(month)) throw new BadRequestException("Choose a month.");
    const saved = (await this.prisma.setting.findUnique({ where: { key: key(month) } }))?.value as Partial<MonthSheet> | undefined;
    const earlier = saved
      ? null
      : ((await this.prisma.setting.findFirst({ where: { key: { startsWith: "expenses.", lt: key(month) } }, orderBy: { key: "desc" } }))?.value as Partial<MonthSheet> | undefined);
    const pick = (k: Kind) => (saved ? cleanHeads(saved[k]) : earlier ? blankAmounts(cleanHeads(earlier[k])) : []);
    const marketing = pick("marketing");
    const office = pick("office");
    const sheet: MonthSheet = {
      marketing: marketing.length || saved ? marketing : defaultHeads(MARKETING_HEADS),
      office: office.length || saved ? office : defaultHeads(OFFICE_HEADS),
    };
    const canOffice = user.role === Role.ADMIN;
    return {
      month,
      saved: Boolean(saved),
      marketing: sheet.marketing,
      marketingTotal: totalOf(sheet.marketing),
      ...(canOffice && { office: sheet.office, officeTotal: totalOf(sheet.office) }),
      canOffice,
    };
  }

  @Put()
  async save(@Body() body: { month?: string; kind?: string; heads?: unknown }, @CurrentUser() user: AuthUser) {
    if (!validMonth(body?.month)) throw new BadRequestException("Choose a month.");
    if (!KINDS.includes(body.kind as Kind)) throw new BadRequestException("Marketing or office.");
    const kind = body.kind as Kind;
    if (kind === "office" && user.role !== Role.ADMIN) throw new ForbiddenException("Office expenses are for the Super Admin.");
    const heads = cleanHeads(body.heads);
    const row = await this.prisma.setting.findUnique({ where: { key: key(body.month) } });
    const before = (row?.value ?? {}) as Partial<MonthSheet>;
    const value = { marketing: cleanHeads(before.marketing), office: cleanHeads(before.office), [kind]: heads };
    await this.prisma.setting.upsert({ where: { key: key(body.month) }, create: { key: key(body.month), value }, update: { value } });
    await this.audit.record({
      actor: user,
      action: AuditAction.UPDATE,
      entity: "Expenses",
      entityId: `${body.month}:${kind}`,
      entityLabel: `${kind === "office" ? "Office" : "Marketing"} expenses ${body.month}`,
      changes: { total: { from: totalOf(cleanHeads(before[kind])), to: totalOf(heads) } },
    });
    return { month: body.month, kind, heads, total: totalOf(heads) };
  }
}

@Module({ controllers: [ExpensesController] })
export class ExpensesModule {}
