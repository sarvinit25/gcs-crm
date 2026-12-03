import { BadRequestException, Body, Controller, Delete, Get, Param, Post, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Role } from "@prisma/client";
import { IsArray, IsBoolean, IsOptional, IsString, Length, ArrayMaxSize, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { CurrentUser, Roles, type AuthUser } from "../../auth/auth.decorators";
import { OutboundService } from "./outbound.service";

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
  constructor(private outbound: OutboundService) {}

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
