import { Body, Controller, Delete, Get, Ip, Param, Patch, Post, Put, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Role } from "@prisma/client";
import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsBoolean, IsNumber, IsOptional, IsString, Length, Max, Min } from "class-validator";
import { CurrentUser, Roles, type AuthUser } from "../auth/auth.decorators";
import { DsaPartnersService } from "./dsa-partners.service";

export class DsaPartnerDto {
  @IsOptional() @IsString() @Length(1, 80) name?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(100) sharePercent?: number;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class BestDsaDto {
  @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) lenders!: string[];
  @IsOptional() @IsString() @Length(0, 120) loanType?: string;
}

export class NewSheetDto {
  @IsOptional() @IsString() @Length(0, 60) name?: string;
}

export class SheetDto {
  @IsOptional() @IsString() @Length(0, 60) name?: string;
  @IsArray() columns!: string[];
  @IsArray() rows!: string[][];
}

/** Partner DSA firms and their payout sheets. Payouts are commercial terms, so admins and managers only. */
@Controller("dsa-partners")
@Roles(Role.ADMIN, Role.MANAGER)
export class DsaPartnersController {
  constructor(private dsa: DsaPartnersService) {}

  @Get()
  list() {
    return this.dsa.list();
  }

  @Post("best")
  best(@Body() dto: BestDsaDto) {
    return this.dsa.best(dto.lenders, dto.loanType ?? null);
  }

  @Get("for-application/:id")
  forApplication(@Param("id") id: string) {
    return this.dsa.forApplication(id);
  }

  @Post()
  create(@Body() dto: DsaPartnerDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.dsa.save(null, dto, user, ip);
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body() dto: DsaPartnerDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.dsa.save(id, dto, user, ip);
  }

  @Delete(":id")
  remove(@Param("id") id: string, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.dsa.remove(id, user, ip);
  }

  @Post(":id/import")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 5 * 1024 * 1024 } }))
  import(@Param("id") id: string, @UploadedFile() file: Express.Multer.File | undefined, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.dsa.import(id, file?.buffer, user, ip);
  }

  @Post(":id/sheets")
  addSheet(@Param("id") id: string, @Body() dto: NewSheetDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.dsa.addSheet(id, dto.name ?? "", user, ip);
  }

  @Put("sheets/:sheetId")
  saveSheet(@Param("sheetId") id: string, @Body() dto: SheetDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.dsa.saveSheet(id, dto, user, ip);
  }

  @Delete("sheets/:sheetId")
  removeSheet(@Param("sheetId") id: string, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.dsa.removeSheet(id, user, ip);
  }
}
