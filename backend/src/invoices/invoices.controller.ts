import { Body, Controller, Delete, Get, Header, Ip, Param, Patch, Post, Put, Query, StreamableFile } from "@nestjs/common";
import { Role } from "@prisma/client";
import { CurrentUser, Roles, type AuthUser } from "../auth/auth.decorators";
import { InvoicesService, type InvoiceInput } from "./invoices.service";

/** Invoices GCS raises to lenders and others, and bills received from partners, freelancers and suppliers. */
@Controller("invoices")
@Roles(Role.ADMIN, Role.MANAGER)
export class InvoicesController {
  constructor(private invoices: InvoicesService) {}

  @Get("settings")
  settings() {
    return this.invoices.settings();
  }

  @Put("settings")
  @Roles(Role.ADMIN)
  saveSettings(@Body() body: Record<string, unknown>, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.invoices.saveSettings(body, user, ip);
  }

  @Get("parties")
  parties(@Query("direction") direction = "RAISED") {
    return this.invoices.parties(direction);
  }

  /** Commissions with no invoice raised and agent shares with no bill recorded. */
  @Get("unbilled")
  unbilled() {
    return this.invoices.unbilled();
  }

  @Post("from-commissions")
  fromCommissions(@Body() body: { commissionIds?: string[] }, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.invoices.fromCommissions(body?.commissionIds ?? [], user, ip);
  }

  @Post("from-splits")
  fromSplits(@Body() body: { splitIds?: string[]; number?: string; invoiceDate?: string }, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.invoices.fromSplits(body?.splitIds ?? [], body?.number ?? "", body?.invoiceDate, user, ip);
  }

  @Get()
  list(@Query("direction") direction = "RAISED", @Query("search") search?: string, @Query("month") month?: string) {
    return this.invoices.list(direction, search, month);
  }

  @Get("mis")
  @Header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
  async mis(@Query("direction") direction = "RAISED", @Query("search") search?: string, @Query("month") month?: string) {
    const { buffer, fileName } = await this.invoices.misExcel(direction, search, month);
    return new StreamableFile(buffer, { disposition: `attachment; filename="${fileName}"` });
  }

  @Post()
  create(@Body() body: InvoiceInput, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.invoices.create(body ?? {}, user, ip);
  }

  @Get(":id")
  one(@Param("id") id: string) {
    return this.invoices.one(id);
  }

  @Get(":id/excel")
  @Header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
  async excel(@Param("id") id: string) {
    const { buffer, fileName } = await this.invoices.excel(id);
    return new StreamableFile(buffer, { disposition: `attachment; filename="${fileName}"` });
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body() body: InvoiceInput, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.invoices.update(id, body ?? {}, user, ip);
  }

  @Post(":id/issue")
  issue(@Param("id") id: string, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.invoices.issue(id, user, ip);
  }

  @Post(":id/cancel")
  cancel(@Param("id") id: string, @Body() body: { reason?: string }, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.invoices.cancel(id, body?.reason, user, ip);
  }

  @Delete(":id")
  remove(@Param("id") id: string, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.invoices.removeDraft(id, user, ip);
  }

  @Post(":id/payments")
  addPayment(@Param("id") id: string, @Body() body: { amount?: number; paidOn?: string; mode?: string; reference?: string; note?: string }, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.invoices.addPayment(id, body ?? {}, user, ip);
  }

  @Delete(":id/payments/:paymentId")
  removePayment(@Param("id") id: string, @Param("paymentId") paymentId: string, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.invoices.removePayment(id, paymentId, user, ip);
  }
}
