import { Body, Controller, Delete, Get, Header, Ip, Param, Patch, Post, Put, Query, StreamableFile, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import { Role } from "@prisma/client";
import { CurrentUser, Public, Roles, type AuthUser } from "../auth/auth.decorators";
import { ConfigService } from "@nestjs/config";
import { issueFollowUpToken } from "./follow-up-token";
import { LeadsService } from "./leads.service";
import { TurnstileService } from "./turnstile.service";
import { AlertsService } from "../alerts/alerts.service";
import {
  AddRequirementDto,
  BulkAssignDto,
  BulkLeadsDto,
  CreateFollowUpDto,
  CreateLeadDto,
  ListArchivedLeadsQuery,
  ListLeadsQuery,
  PublicLeadDto,
  SaveAnswerDto,
  LeadFollowUpDto,
  UpdateLeadDto,
} from "./dto/lead.dto";

/** Open intake endpoint the public website posts to. */
@Controller("public/leads")
export class PublicLeadsController {
  constructor(
    private leads: LeadsService,
    private turnstile: TurnstileService,
    private alerts: AlertsService,
    private config: ConfigService,
  ) {}

  // Tight cap: a genuine enquirer submits once, a script would not.
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  async intake(@Body() dto: PublicLeadDto, @Ip() ip: string) {
    await this.turnstile.verify(dto.captchaToken, ip);
    const result = await this.leads.intake(dto);
    // Only a genuinely new lead rings the bell; a repeat enquiry was merged into an existing one.
    if ("isNew" in result && result.isNew) {
      void this.alerts.newLead({
        leadNo: result.leadNo,
        name: dto.name.trim(),
        phone: dto.phone,
        email: dto.email?.trim() ?? null,
        city: dto.city?.trim() ?? null,
        source: dto.source,
        loanType: dto.productSlug ?? null,
        amount: dto.amount ?? null,
        detail: dto.detail?.trim() ?? null,
      });
    }
    return {
      id: result.id,
      leadNo: result.leadNo,
      followUpToken: issueFollowUpToken(result.id, this.config.getOrThrow<string>("JWT_SECRET")),
    };
  }

  /** The optional second form on a loan page adds its answers to the lead the visitor just created. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(":id/details")
  details(@Param("id") id: string, @Body() dto: LeadFollowUpDto) {
    return this.leads.addWebsiteDetails(id, dto);
  }
}

@Controller("leads")
export class LeadsController {
  constructor(private leads: LeadsService) {}

  @Get()
  findAll(@Query() query: ListLeadsQuery, @CurrentUser() user: AuthUser) {
    return this.leads.findAll(query, user);
  }

  /** The blank Excel sheet to fill in and upload. */
  @Get("import-template")
  @Header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
  @Header("Content-Disposition", 'attachment; filename="gcs-leads-import-template.xlsx"')
  async importTemplate() {
    return new StreamableFile(await this.leads.importTemplate());
  }

  /** Upload an Excel (.xlsx) or CSV file of up to 500 leads. */
  @Post("import")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 2 * 1024 * 1024 } }))
  importFile(@UploadedFile() file: Express.Multer.File | undefined, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.leads.importFile(file, user, ip);
  }

  /** A company list (up to 50 MB): the sheets and the cities in them, with counts. Nothing is added. */
  @Post("import-cities/scan")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 50 * 1024 * 1024 } }))
  cityScan(@UploadedFile() file: Express.Multer.File | undefined) {
    return this.leads.cityScan(file);
  }

  /** Adds only the chosen cities of the chosen sheet, in the background. */
  @Post("import-cities")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 50 * 1024 * 1024 } }))
  cityStart(@UploadedFile() file: Express.Multer.File | undefined, @Body() body: { sheet?: string; cities?: string; channel?: string }, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.leads.cityStart(file, body, user, ip);
  }

  /** A big prepared file (.jsonl.gz) of people from the old calling workbook, loaded in the background. */
  @Post("import-batch")
  @Roles(Role.ADMIN)
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 60 * 1024 * 1024 } }))
  batchStart(@UploadedFile() file: Express.Multer.File | undefined, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.leads.batchStart(file, user, ip);
  }

  @Get("import-cities/:id")
  cityProgress(@Param("id") id: string) {
    return this.leads.cityProgress(id);
  }

  @Get("loan-types")
  loanTypes(@CurrentUser() user: AuthUser) {
    return this.leads.loanTypeCounts(user);
  }

  /** Form questions that have answers, for the "Form answer" filter on the leads list. */
  /** Every archived lead with its details, a summary, and who archived it. Must stay above ":id". */
  @Get("archive")
  archivedLeads(@Query() query: ListArchivedLeadsQuery, @CurrentUser() user: AuthUser) {
    return this.leads.archiveView(query, user);
  }

  /** The answers people actually gave to one form question, with how many, for the leads filter. */
  @Get("answer-values")
  answerValues(@Query("question") question: string, @CurrentUser() user: AuthUser) {
    return this.leads.answerValues(question ?? "", user);
  }

  @Get("answer-questions")
  answerQuestions(@CurrentUser() user: AuthUser) {
    return this.leads.answerQuestions(user);
  }

  @Post("bulk-assign")
  @Roles(Role.ADMIN, Role.MANAGER)
  bulkAssign(@Query() query: ListLeadsQuery, @Body() dto: BulkAssignDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.leads.bulkAssign(query, dto, user, ip);
  }

  @Get("sourced-by")
  sourcedBy(@CurrentUser() user: AuthUser) {
    return this.leads.sourcedBy(user);
  }

  @Get("ca-legal-services")
  caLegalServices() {
    return this.leads.caLegalServices();
  }

  @Get("follow-up-days")
  followUpDays(@Query("month") month: string, @CurrentUser() user: AuthUser) {
    return this.leads.followUpDays(month ?? "", user);
  }

  @Get("segments")
  segments(@CurrentUser() user: AuthUser) {
    return this.leads.segmentCounts(user);
  }

  @Get("duplicates")
  duplicates(@Query("phone") phone: string | undefined, @CurrentUser() user: AuthUser) {
    return this.leads.findDuplicates(phone ?? "", user);
  }

  @Get(":id/questions")
  questions(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.leads.openQuestions(id, user);
  }

  @Post(":id/requirements")
  addRequirement(@Param("id") id: string, @Body() dto: AddRequirementDto, @CurrentUser() user: AuthUser) {
    return this.leads.addRequirement(id, dto, user);
  }

  @Delete(":id/requirements/:requirementId")
  removeRequirement(@Param("id") id: string, @Param("requirementId") requirementId: string, @CurrentUser() user: AuthUser) {
    return this.leads.removeRequirement(id, requirementId, user);
  }

  @Put(":id/answers")
  saveAnswer(@Param("id") id: string, @Body() dto: SaveAnswerDto, @CurrentUser() user: AuthUser) {
    return this.leads.saveStaffAnswer(id, dto, user);
  }

  @Patch(":id/told")
  editToldAnswer(@Param("id") id: string, @Body() body: { key?: string; value?: string }, @CurrentUser() user: AuthUser) {
    return this.leads.editToldAnswer(id, body?.key, body?.value, user);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.leads.findOne(id, user);
  }

  @Get(":id/form-questions")
  formQuestions(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.leads.formQuestions(id, user);
  }

  @Get(":id/questionnaire")
  questionnaire(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.leads.questionnaire(id, user);
  }

  @Put(":id/questionnaire")
  saveQuestionnaire(@Param("id") id: string, @Body() body: { data?: unknown }, @CurrentUser() user: AuthUser) {
    return this.leads.saveQuestionnaire(id, body?.data, user);
  }

  @Patch(":id/form-answers")
  saveFormAnswers(@Param("id") id: string, @Body() body: { values?: Record<string, string> }, @CurrentUser() user: AuthUser) {
    return this.leads.saveFormAnswers(id, body?.values ?? {}, user);
  }

  @Post(":id/files")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 100 * 1024 * 1024 } }))
  uploadFile(@Param("id") id: string, @UploadedFile() file: Express.Multer.File, @Body() body: { caption?: string }, @CurrentUser() user: AuthUser) {
    return this.leads.uploadFile(id, file, body?.caption, user);
  }

  @Delete(":id/files/:fileId")
  removeFile(@Param("id") id: string, @Param("fileId") fileId: string, @CurrentUser() user: AuthUser) {
    return this.leads.removeFile(id, fileId, user);
  }

  @Get(":id/files/:fileId/download")
  fileDownload(@Param("id") id: string, @Param("fileId") fileId: string, @CurrentUser() user: AuthUser) {
    return this.leads.fileDownloadUrl(id, fileId, user);
  }

  @Post()
  create(@Body() dto: CreateLeadDto, @CurrentUser() user: AuthUser) {
    return this.leads.create(dto, user);
  }

  @Post("bulk")
  bulk(@Body() dto: BulkLeadsDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.leads.bulkCreate(dto, user, ip);
  }

  @Patch(":id")
  update(
    @Param("id") id: string,
    @Body() dto: UpdateLeadDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.leads.update(id, dto, user, ip);
  }

  /** What deleting this lead would take with it. */
  @Get(":id/delete-preview")
  @Roles(Role.ADMIN)
  deletePreview(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.leads.deletePreview(id, user);
  }

  /** `?withFile=true` confirms that a loan file on the lead is deleted with it. */
  @Delete(":id")
  @Roles(Role.ADMIN)
  remove(@Param("id") id: string, @Query("withFile") withFile: string | undefined, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.leads.remove(id, user, ip, withFile === "true");
  }

  @Post(":id/archive")
  @Roles(Role.ADMIN, Role.MANAGER)
  archive(@Param("id") id: string, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.leads.setArchived(id, true, user, ip);
  }

  @Post(":id/unarchive")
  @Roles(Role.ADMIN, Role.MANAGER)
  unarchive(@Param("id") id: string, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.leads.setArchived(id, false, user, ip);
  }

  @Post(":id/follow-ups")
  addFollowUp(
    @Param("id") id: string,
    @Body() dto: CreateFollowUpDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.leads.addFollowUp(id, dto, user);
  }
}
