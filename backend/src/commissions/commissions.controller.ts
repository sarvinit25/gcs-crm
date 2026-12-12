import { Body, Controller, Delete, Get, Header, Ip, Param, Patch, Post, Query, StreamableFile, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Role } from "@prisma/client";
import { CurrentUser, Roles, type AuthUser } from "../auth/auth.decorators";
import { CommissionsService } from "./commissions.service";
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
import { caseReportWorkbook } from "./commission-report-xlsx";

@Controller("commissions")
export class CommissionsController {
  constructor(private commissions: CommissionsService) {}

  @Get()
  @Roles(Role.ADMIN, Role.MANAGER)
  findAll(@Query() query: ListCommissionsQuery, @CurrentUser() user: AuthUser) {
    return this.commissions.findAll(query, user);
  }

  @Get("overview")
  @Roles(Role.ADMIN, Role.MANAGER)
  overview(@Query() query: ListCommissionsQuery, @CurrentUser() user: AuthUser) {
    return this.commissions.overview(query, user);
  }

  @Get("report")
  @Roles(Role.ADMIN, Role.MANAGER)
  report(@Query() query: ListCommissionsQuery, @CurrentUser() user: AuthUser) {
    return this.commissions.report(query, user);
  }

  @Get("report/export")
  @Roles(Role.ADMIN, Role.MANAGER)
  @Header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
  async exportReport(@Query() query: ListCommissionsQuery, @CurrentUser() user: AuthUser) {
    return new StreamableFile(await caseReportWorkbook(await this.commissions.reportRowsForExport(query, user)), {
      disposition: 'attachment; filename="Commission-case-report.xlsx"',
    });
  }

  @Patch(":id/details")
  @Roles(Role.ADMIN, Role.MANAGER)
  updateDetails(@Param("id") id: string, @Body() dto: UpdateCommissionDetailsDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.commissions.updateDetails(id, dto, user, ip);
  }

  @Post(":id/gst")
  @Roles(Role.ADMIN, Role.MANAGER)
  receiveGst(@Param("id") id: string, @Body() dto: ReceiveGstDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.commissions.receiveGst(id, dto, user, ip);
  }

  @Patch(":id")
  @Roles(Role.ADMIN, Role.MANAGER)
  updateStatus(
    @Param("id") id: string,
    @Body() dto: UpdateCommissionDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.commissions.updateStatus(id, dto, user, ip);
  }

  @Post(":id/claim")
  @Roles(Role.ADMIN, Role.MANAGER)
  claim(
    @Param("id") id: string,
    @Body() dto: ClaimCommissionDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.commissions.claim(id, dto, user, ip);
  }

  @Post(":id/receive")
  @Roles(Role.ADMIN, Role.MANAGER)
  receive(
    @Param("id") id: string,
    @Body() dto: ReceiveCommissionDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.commissions.receive(id, dto, user, ip);
  }

  @Post(":id/extras")
  @Roles(Role.ADMIN, Role.MANAGER)
  addExtra(
    @Param("id") id: string,
    @Body() dto: CommissionExtraInputDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.commissions.addExtra(id, dto, user, ip);
  }

  @Patch(":id/extras/:extraId")
  @Roles(Role.ADMIN, Role.MANAGER)
  updateExtra(
    @Param("id") id: string,
    @Param("extraId") extraId: string,
    @Body() dto: UpdateExtraDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.commissions.updateExtra(id, extraId, dto, user, ip);
  }

  @Delete(":id/extras/:extraId")
  @Roles(Role.ADMIN, Role.MANAGER)
  removeExtra(
    @Param("id") id: string,
    @Param("extraId") extraId: string,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.commissions.removeExtra(id, extraId, user, ip);
  }

  @Post(":id/splits/:splitId/payments")
  @Roles(Role.ADMIN, Role.MANAGER)
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 10 * 1024 * 1024 } }))
  paySplit(@Param("id") id: string, @Param("splitId") splitId: string, @Body() dto: PaySplitDto, @CurrentUser() user: AuthUser, @Ip() ip: string, @UploadedFile() file?: Express.Multer.File) {
    return this.commissions.paySplit(id, splitId, dto, user, ip, file);
  }

  @Delete(":id/splits/:splitId/payments/:paymentId")
  @Roles(Role.ADMIN, Role.MANAGER)
  removeSplitPayment(@Param("id") id: string, @Param("splitId") splitId: string, @Param("paymentId") paymentId: string, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.commissions.removeSplitPayment(id, splitId, paymentId, user, ip);
  }

  @Get(":id/payments/:paymentId/proof")
  @Roles(Role.ADMIN, Role.MANAGER)
  proof(@Param("id") id: string, @Param("paymentId") paymentId: string, @CurrentUser() user: AuthUser) {
    return this.commissions.proofUrl(id, paymentId, user);
  }

  @Patch(":id/splits/:splitId")
  @Roles(Role.ADMIN, Role.MANAGER)
  updateSplitStatus(
    @Param("id") id: string,
    @Param("splitId") splitId: string,
    @Body() dto: UpdateSplitDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.commissions.updateSplitStatus(id, splitId, dto, user, ip);
  }
}

@Controller("disbursements/:disbursementId/commission")
export class DisbursementCommissionController {
  constructor(private commissions: CommissionsService) {}

  @Get()
  @Roles(Role.ADMIN, Role.MANAGER)
  get(@Param("disbursementId") disbursementId: string, @CurrentUser() user: AuthUser) {
    return this.commissions.getForDisbursement(disbursementId, user);
  }

  @Post()
  @Roles(Role.ADMIN, Role.MANAGER)
  create(
    @Param("disbursementId") disbursementId: string,
    @Body() dto: CreateCommissionDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.commissions.createForDisbursement(disbursementId, dto, user, ip);
  }
}
