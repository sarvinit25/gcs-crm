import { BadRequestException, Body, Controller, Delete, Get, Injectable, Ip, Module, NotFoundException, Param, Post, Put, Query, StreamableFile } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsIn, IsObject, IsOptional, IsString, Length, Matches, ValidateNested } from "class-validator";
import { AuditAction, Role } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { SettingsService } from "../settings/settings.service";
import { CurrentUser, Roles, type AuthUser } from "../auth/auth.decorators";
import { APPLICANT_DETAILS, LOAN, PROPERTY, REQUIREMENT_INPUTS, SHEET_DEFINITIONS, cleanDetails, cleanParties, knownAlready, rupeeNumber, type Details } from "./sheet-fields";
import { CHOICES, CUSTOM_COLUMN, CUSTOM_FILE, CUSTOM_PERSON, EXTRA_COLUMNS, STANDARD, buildSheet, extraValue, isChoice, type SheetApplication } from "./sheet-build";
import { sheetPdf, sheetXlsx } from "./sheet-draw";
import { formatDateIST } from "../common/date.util";

class PersonDto {
  @IsString() id: string;
  @IsObject() details: Record<string, string>;
}
class LoanDto {
  @IsOptional() @IsString() id?: string;
  @IsString() @Length(2, 120) lenderName: string;
  @IsOptional() @IsString() @Length(0, 60) loanType?: string;
  @IsString() @Matches(/^[\d,. ]+$/, { message: "EMI must be a number" }) emi: string;
  @IsOptional() @IsString() applicantId?: string;
  @IsObject() details: Record<string, string>;
}
class RefDto {
  @IsString() @Length(2, 120) name: string;
  @Matches(/^[6-9]\d{9}$/, { message: "A reference needs a 10-digit mobile number" }) phone: string;
  @IsOptional() @IsString() @Length(0, 60) relation?: string;
  @IsOptional() @IsString() @Length(0, 300) address?: string;
  @IsOptional() @IsString() @Length(0, 40) yearsKnown?: string;
  @IsOptional() @IsString() @Length(0, 80) occupation?: string;
  @IsIn(["PERSONAL", "TRADE"]) kind: "PERSONAL" | "TRADE";
  @IsOptional() @IsString() applicantId?: string;
}
export class SaveSheetDto {
  @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => PersonDto) applicants: PersonDto[];
  @IsObject() property: Record<string, string>;
  /** Partners, directors or other key persons of the applicant firm or company. */
  @IsOptional() @IsArray() @ArrayMaxSize(12) parties?: Record<string, string>[];
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => LoanDto) loans: LoanDto[];
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => RefDto) references: RefDto[];
}
export class TemplateDto {
  @IsString() @Length(2, 80) name: string;
  @IsArray() @ArrayNotEmpty() @ArrayMaxSize(120) @Matches(new RegExp(`^(${CHOICES.map((c) => c.key.replace(".", "\\.")).join("|")}|custom(@(requirement|personal|business|references|property))?:[^,]{2,40})$`), { each: true }) fields: string[];
}

class ExtraLoanDto {
  @IsString() id: string;
  @IsObject() values: Record<string, string>;
}
export class ExtrasDto {
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => ExtraLoanDto) loans: ExtraLoanDto[];
  /** The team's own lines about each applicant, and about the file as a whole. */
  @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => ExtraLoanDto) applicants?: ExtraLoanDto[];
  @IsOptional() @IsObject() file?: Record<string, string>;
}

const isExtra = (key: string) => CUSTOM_COLUMN.test(key) || EXTRA_COLUMNS.some((c) => c.key === key);
/** Puts what was typed into the stored details; a box emptied is forgotten. */
const typedInto = (held: unknown, values: Record<string, string>, allowed: (key: string) => boolean): Details => {
  const details: Details = { ...((held ?? {}) as Details) };
  for (const [key, value] of Object.entries(values)) {
    if (!allowed(key)) continue;
    const text = String(value ?? "").trim().slice(0, 160);
    if (text) details[`x.${key}`] = text;
    else delete details[`x.${key}`];
  }
  return details;
};
/** The values typed while exporting, which saving the other details must not wipe. */
const typedExtras = (details: unknown) => Object.fromEntries(Object.entries((details ?? {}) as Details).filter(([k]) => k.startsWith("x.")));

@Injectable()
export class CustomerSheetService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private settings: SettingsService,
  ) {}

  private async file(id: string, user: AuthUser) {
    const app = await this.prisma.application.findFirst({
      where: { id, ...(user.role === Role.ADVISOR ? { ownerId: user.id } : {}) },
      include: { applicants: { orderBy: { isPrimary: "desc" } }, references: true, existingLoans: { orderBy: { createdAt: "asc" } }, creditEvaluation: { select: { propertyValue: true } }, loanProduct: { select: { name: true } }, lender: { select: { name: true } }, lead: { select: { designation: true, experienceYears: true, currentExperienceYears: true, workLocation: true, camCase: { select: { data: true } } } } },
    });
    if (!app) throw new NotFoundException("Application not found");
    // Details already given elsewhere (the lead, the CAM) fill the blanks, so nothing is asked twice.
    const known = knownAlready(app.lead, app.lead?.camCase?.data);
    return {
      ...app,
      applicants: app.applicants.map((a, i) => (i === 0 && a.isPrimary ? { ...a, details: { ...known.applicant, ...((a.details as Details | null) ?? {}) } } : a)),
      sheetProperty: { ...known.property, ...((app.sheetProperty as Details | null) ?? {}) },
      applicationNo: this.settings.applicationNo(app.seq, app.createdAt),
    };
  }

  async view(id: string, user: AuthUser) {
    const app = await this.file(id, user);
    return {
      definitions: SHEET_DEFINITIONS,
      choices: CHOICES,
      standard: STANDARD,
      templates: await this.prisma.sheetTemplate.findMany({ orderBy: { name: "asc" } }),
      applicants: app.applicants.map((a) => ({ id: a.id, name: a.name, isPrimary: a.isPrimary, details: a.details ?? {} })),
      property: app.sheetProperty ?? {},
      parties: cleanParties(app.sheetParties),
      loans: app.existingLoans.map((l) => ({ id: l.id, lenderName: l.lenderName, loanType: l.loanType ?? "", emi: String(Number(l.emi)), applicantId: l.applicantId ?? "", details: l.details ?? {}, extra: Object.fromEntries([...EXTRA_COLUMNS.map((c) => c.key), ...Object.keys(typedExtras(l.details)).map((k) => k.slice(2))].map((k) => [k, extraValue(l, k)])) })),
      references: app.references.map((r) => ({ name: r.name, phone: r.phone, relation: r.relation ?? "", address: r.address ?? "", yearsKnown: r.yearsKnown ?? "", occupation: r.occupation ?? "", kind: r.kind, applicantId: r.applicantId ?? "" })),
    };
  }

  /** Saves the extra details. Loans are added or changed here, never removed (that is done in credit evaluation). */
  async save(id: string, dto: SaveSheetDto, user: AuthUser, ip?: string) {
    const app = await this.file(id, user);
    const people = new Set(app.applicants.map((a) => a.id));
    const loans = new Set(app.existingLoans.map((l) => l.id));
    if (dto.applicants.some((p) => !people.has(p.id)) || dto.loans.some((l) => l.id && !loans.has(l.id))) throw new BadRequestException("This file has changed. Refresh and try again.");
    const person = (v?: string) => (v && people.has(v) ? v : null);
    await this.prisma.$transaction(async (tx) => {
      for (const p of dto.applicants) await tx.applicant.update({ where: { id: p.id }, data: { details: { ...typedExtras(app.applicants.find((a) => a.id === p.id)?.details), ...cleanDetails(p.details, APPLICANT_DETAILS) } } });
      await tx.application.update({ where: { id }, data: { sheetProperty: { ...typedExtras(app.sheetProperty), ...cleanDetails(dto.property, [...PROPERTY, ...REQUIREMENT_INPUTS]) }, ...(dto.parties ? { sheetParties: cleanParties(dto.parties) } : {}) } });
      for (const l of dto.loans) {
        const emi = rupeeNumber(l.emi);
        if (emi === null) throw new BadRequestException(`Enter the EMI of the ${l.lenderName} loan as a number`);
        const kept = typedExtras(app.existingLoans.find((x) => x.id === l.id)?.details);
        const data = { lenderName: l.lenderName.trim(), loanType: l.loanType?.trim() || null, emi, applicantId: person(l.applicantId), details: { ...kept, ...cleanDetails(l.details, LOAN) } };
        if (l.id) await tx.existingLoan.update({ where: { id: l.id }, data });
        else await tx.existingLoan.create({ data: { ...data, applicationId: id } });
      }
      await tx.reference.deleteMany({ where: { applicationId: id } });
      await tx.reference.createMany({ data: dto.references.map((r) => ({ applicationId: id, name: r.name.trim(), phone: r.phone, relation: r.relation?.trim() || null, address: r.address?.trim() || null, yearsKnown: r.yearsKnown?.trim() || null, occupation: r.occupation?.trim() || null, kind: r.kind, applicantId: person(r.applicantId) })) });
    });
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "Application", entityId: id, entityLabel: `${app.applicationNo} · customer details sheet`, ip });
    return this.view(id, user);
  }

  /** Keeps what was typed for the extra loan columns, so it is there at the next export. A box emptied is forgotten. */
  async saveExtras(id: string, dto: ExtrasDto, user: AuthUser, ip?: string) {
    const app = await this.file(id, user);
    for (const row of dto.loans) {
      const loan = app.existingLoans.find((l) => l.id === row.id);
      if (!loan) throw new BadRequestException("This file has changed. Refresh and try again.");
      await this.prisma.existingLoan.update({ where: { id: loan.id }, data: { details: typedInto(loan.details, row.values, isExtra) } });
    }
    for (const row of dto.applicants ?? []) {
      // The stored details, not the ones topped up from the lead or CAM, so nothing is copied in by accident.
      const person = await this.prisma.applicant.findFirst({ where: { id: row.id, applicationId: id }, select: { id: true, details: true } });
      if (!person) throw new BadRequestException("This file has changed. Refresh and try again.");
      await this.prisma.applicant.update({ where: { id: person.id }, data: { details: typedInto(person.details, row.values, (k) => CUSTOM_PERSON.test(k)) } });
    }
    if (dto.file && Object.keys(dto.file).length) {
      const held = await this.prisma.application.findUnique({ where: { id }, select: { sheetProperty: true } });
      await this.prisma.application.update({ where: { id }, data: { sheetProperty: typedInto(held?.sheetProperty, dto.file, (k) => CUSTOM_FILE.test(k)) } });
    }
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "Application", entityId: id, entityLabel: `${app.applicationNo} · extra loan columns`, ip });
    return this.view(id, user);
  }

  async export(id: string, format: "pdf" | "xlsx", fields: string | undefined, user: AuthUser, ip?: string) {
    const app = await this.file(id, user);
    const chosen = fields ? fields.split(",").filter(isChoice) : STANDARD;
    if (!chosen.length) throw new BadRequestException("Choose at least one detail for the sheet");
    const buffer = await this.draw(app, format, chosen);
    await this.audit.record({ actor: user, action: AuditAction.CREATE, entity: "FileDownload", entityId: id, entityLabel: `${app.applicationNo} · customer details sheet (${format}) downloaded`, ip });
    const name = (app.applicants[0]?.name ?? "").replace(/[^\p{L}\p{N} ._-]+/gu, " ").trim();
    return { buffer, fileName: `Customer details ${name} ${app.applicationNo}.${format}` };
  }

  private brand(app: { applicationNo: string; applicants: { name: string }[] }, title?: string) {
    const setting = (key: string) => this.settings.get<string>(key) || "";
    return {
      title,
      company: setting("org.name") || "Growth Capital Services",
      contact: [setting("org.phone"), setting("org.email"), "growthcapitalservices.in"].filter(Boolean).join("  |  "),
      address: setting("org.address"),
      reference: app.applicationNo,
      customer: app.applicants[0]?.name ?? "",
      date: formatDateIST(new Date()),
    };
  }

  private async draw(app: Awaited<ReturnType<CustomerSheetService["file"]>>, format: "pdf" | "xlsx", chosen: string[], title?: string) {
    const grids = buildSheet(app as unknown as SheetApplication, chosen);
    return format === "pdf" ? sheetPdf(grids, this.brand(app, title)) : sheetXlsx(grids, this.brand(app, title));
  }

  /** The full application form that goes to the banker with the file: the same document as the customised form, with everything in it. */
  async applicationForm(id: string, user: AuthUser) {
    const app = await this.file(id, user);
    return this.draw(app, "pdf", STANDARD, "APPLICATION FORM");
  }

  /** The form on its own, for printing and signing. */
  async downloadForm(id: string, user: AuthUser, ip?: string) {
    const app = await this.file(id, user);
    const buffer = await this.applicationForm(id, user);
    await this.audit.record({ actor: user, action: AuditAction.CREATE, entity: "FileDownload", entityId: id, entityLabel: `${app.applicationNo} · application form downloaded`, ip });
    const name = (app.applicants[0]?.name ?? "").replace(/[^\p{L}\p{N} ._-]+/gu, " ").trim();
    return { buffer, fileName: `Application form ${name} ${app.applicationNo}.pdf` };
  }

  async saveTemplate(dto: TemplateDto) {
    const name = dto.name.trim();
    return this.prisma.sheetTemplate.upsert({ where: { name }, create: { name, fields: dto.fields }, update: { fields: dto.fields } });
  }

  async removeTemplate(templateId: string) {
    await this.prisma.sheetTemplate.deleteMany({ where: { id: templateId } });
    return { ok: true };
  }
}

const TYPES = { pdf: "application/pdf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };

@Controller()
export class CustomerSheetController {
  constructor(private sheets: CustomerSheetService) {}

  /** The extra boxes, for screens that collect them before a file exists. */
  @Get("sheet-fields")
  fields() {
    return SHEET_DEFINITIONS;
  }

  @Get("applications/:id/sheet")
  view(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.sheets.view(id, user);
  }

  @Put("applications/:id/sheet")
  save(@Param("id") id: string, @Body() dto: SaveSheetDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.sheets.save(id, dto, user, ip);
  }

  @Put("applications/:id/sheet/extras")
  saveExtras(@Param("id") id: string, @Body() dto: ExtrasDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.sheets.saveExtras(id, dto, user, ip);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get("applications/:id/application-form.pdf")
  async form(@Param("id") id: string, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    const f = await this.sheets.downloadForm(id, user, ip);
    return new StreamableFile(f.buffer, { type: TYPES.pdf, length: f.buffer.length, disposition: `attachment; filename="${f.fileName.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(f.fileName)}` });
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get("applications/:id/customer-sheet/:format")
  async export(@Param("id") id: string, @Param("format") format: string, @Query("fields") fields: string | undefined, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    if (format !== "pdf" && format !== "xlsx") throw new NotFoundException();
    const f = await this.sheets.export(id, format, fields, user, ip);
    return new StreamableFile(f.buffer, { type: TYPES[format], length: f.buffer.length, disposition: `attachment; filename="${f.fileName.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(f.fileName)}` });
  }

  @Post("sheet-templates")
  saveTemplate(@Body() dto: TemplateDto) {
    return this.sheets.saveTemplate(dto);
  }

  @Delete("sheet-templates/:templateId")
  @Roles(Role.ADMIN, Role.MANAGER)
  removeTemplate(@Param("templateId") templateId: string) {
    return this.sheets.removeTemplate(templateId);
  }
}

@Module({ controllers: [CustomerSheetController], providers: [CustomerSheetService], exports: [CustomerSheetService] })
export class CustomerSheetModule {}
