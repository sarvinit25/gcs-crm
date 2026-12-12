import { BadRequestException, Body, Controller, Get, Ip, Param, Patch, Post, Query, StreamableFile, UploadedFiles, UseInterceptors } from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import { Role } from "@prisma/client";
import { CurrentUser, Roles, type AuthUser } from "../auth/auth.decorators";
import { OfferImportService } from "./offer-import.service";
import { LenderOffersService } from "./lender-offers.service";

/** Reading lender flyers into draft terms, and adding the reviewed ones to Lender match. Admins and managers only. */
@Controller("lender-offers")
@Roles(Role.ADMIN, Role.MANAGER)
export class LenderOffersController {
  constructor(private offers: LenderOffersService, private imports: OfferImportService) {}

  @Get()
  list(@Query("status") status?: string, @Query("lenderId") lenderId?: string) {
    return this.offers.list(status, lenderId);
  }

  @Post()
  @UseInterceptors(FilesInterceptor("files", 20, { limits: { fileSize: 100 * 1024 * 1024 } }))
  create(@UploadedFiles() files: Express.Multer.File[] | undefined, @Body() body: { text?: string }, @CurrentUser() user: AuthUser) {
    return this.offers.create(files ?? [], body?.text, user);
  }

  /** An upload that is not an offer: mode "leads" files people as leads, mode "cards" files visiting cards as relationship managers. */
  @Post("import")
  @UseInterceptors(FilesInterceptor("files", 20, { limits: { fileSize: 100 * 1024 * 1024 } }))
  importOther(@UploadedFiles() files: Express.Multer.File[] | undefined, @Body() body: { text?: string; mode?: string }, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    if (body?.mode === "leads") return this.imports.previewLeads(files ?? [], body.text, user);
    if (body?.mode === "cards") return this.imports.previewCards(files ?? [], body.text, user);
    throw new BadRequestException("Choose leads or visiting cards.");
  }

  /** Adds the people ticked from a reading. */
  @Post("import/leads")
  saveLeads(@Body() body: { people?: unknown; readings?: unknown; source?: unknown }, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.imports.saveLeads(body?.people, user, ip, body?.readings, body?.source);
  }

  /** Saves the visiting cards ticked from a reading. */
  @Post("import/cards")
  saveCards(@Body() body: { cards?: unknown; readings?: unknown }) {
    return this.imports.saveCards(body?.cards, body?.readings);
  }

  @Get(":id")
  get(@Param("id") id: string, @Query("lenderId") lenderId?: string) {
    return this.offers.get(id, lenderId);
  }

  @Get(":id/file")
  file(@Param("id") id: string) {
    return this.offers.fileUrl(id);
  }

  /** The flyer or pasted message on its own, to read beside the policy being edited. */
  @Get(":id/original")
  original(@Param("id") id: string) {
    return this.offers.original(id);
  }

  /** The original file itself, to be shown beside what was read from it. Shown inline, not downloaded. */
  @Get(":id/file/content")
  async fileContent(@Param("id") id: string) {
    const f = await this.offers.fileContent(id);
    return new StreamableFile(f.buffer, { type: f.mime, disposition: `inline; filename="${f.name.replace(/"/g, "")}"` });
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    return this.offers.update(id, body, user);
  }

  /** Fills every lender's policy one-pager from the policies and flyers already held (blanks only). Admin only. */
  @Post("rebuild-one-pagers")
  @Roles(Role.ADMIN)
  rebuild(@CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.offers.rebuildOnePagers(user, ip);
  }

  @Post(":id/apply")
  apply(@Param("id") id: string, @Body() body: { lenderId?: string; newLenderName?: string; replace?: string[]; confirmNew?: boolean }, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.offers.apply(id, body ?? {}, user, ip);
  }

  @Post(":id/discard")
  discard(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.offers.discard(id, user);
  }
}
