import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Put, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { AuditAction, Prisma, Role } from "@prisma/client";
import { IsArray, IsBoolean, IsOptional, IsString, Length, ArrayMaxSize, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { CurrentUser, Roles, type AuthUser } from "../../auth/auth.decorators";
import { OutboundService } from "./outbound.service";
import { AuditService } from "../../audit/audit.service";
import { PrismaService } from "../../prisma/prisma.service";
import { cleanRules, rulesText, RULES_KEY } from "./call-rules";

class RowDto {
  @IsOptional() @IsString() name?: string;
  @IsString() phone: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() product?: string;
  @IsOptional() amount?: number;
}

class LaunchDto {
  @IsString() @Length(1, 80) name: string;
  @IsArray() @ArrayMaxSize(2000) @ValidateNested({ each: true }) @Type(() => RowDto) rows: RowDto[];
  /** The person sending the list confirms these people may be called. */
  @IsBoolean() confirmed: boolean;
}

class RowsDto {
  @IsArray() @ArrayMaxSize(2000) @ValidateNested({ each: true }) @Type(() => RowDto) rows: RowDto[];
}

class DncDto {
  @IsString() phone: string;
  @IsOptional() @IsString() @Length(0, 200) reason?: string;
}

/** Outbound calling: a list of numbers goes in, the AI phone agent calls them, and each result comes back on the lead. */
@Controller("outbound-calls")
@Roles(Role.ADMIN, Role.MANAGER)
export class OutboundController {
  constructor(private outbound: OutboundService, private prisma: PrismaService, private audit: AuditService) {}

  /** The office's rules for the AI telecaller, and the words they become. */
  @Get("rules")
  async rules() {
    const saved = cleanRules((await this.prisma.setting.findUnique({ where: { key: RULES_KEY } }))?.value);
    return { ...saved, text: rulesText(saved.rules) };
  }

  @Put("rules")
  async saveRules(@Body() body: Record<string, unknown>, @CurrentUser() user: AuthUser) {
    const next = { ...cleanRules(body), updatedBy: user.name, updatedAt: new Date().toISOString() };
    const value = next as unknown as Prisma.InputJsonValue;
    await this.prisma.setting.upsert({ where: { key: RULES_KEY }, create: { key: RULES_KEY, value }, update: { value } });
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "Setting", entityId: RULES_KEY, entityLabel: `Telecaller call rules saved: ${next.rules.filter((r) => r.on).length} on${next.sendOutbound ? ", sent with outbound calls" : ""}` });
    return { ...next, text: rulesText(next.rules) };
  }

  @Get("status")
  status() {
    return { configured: this.outbound.configured() };
  }

  @Post("preview")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 5 * 1024 * 1024 } }))
  preview(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException("Choose a CSV or Excel file");
    return this.outbound.preview(file.buffer, file.originalname);
  }

  /** Numbers typed straight in: checked the same way as an uploaded file. */
  @Post("preview-rows")
  previewRows(@Body() dto: RowsDto) {
    return this.outbound.previewRows(dto.rows.map((r) => ({ name: r.name, phone: r.phone, city: r.city, product: r.product, amount: r.amount })));
  }

  @Delete("batches/:id")
  removeBatch(@Param("id") id: string) {
    return this.outbound.deleteBatch(id);
  }

  @Post("batches")
  launch(@Body() dto: LaunchDto, @CurrentUser() user: AuthUser) {
    return this.outbound.launch(dto.name, dto.rows.map((r) => ({ name: r.name, phone: r.phone, city: r.city, product: r.product, amount: r.amount })), user.id, dto.confirmed);
  }

  @Get("batches")
  batches() {
    return this.outbound.batches();
  }

  @Get("batches/:id")
  contacts(@Param("id") id: string) {
    return this.outbound.contacts(id);
  }

  @Get("do-not-call")
  dnc() {
    return this.outbound.doNotCallList();
  }

  @Post("do-not-call")
  addDnc(@Body() dto: DncDto) {
    return this.outbound.addDoNotCall(dto.phone, dto.reason ?? null, "staff");
  }

  @Delete("do-not-call/:phone")
  removeDnc(@Param("phone") phone: string) {
    return this.outbound.removeDoNotCall(phone);
  }
}
