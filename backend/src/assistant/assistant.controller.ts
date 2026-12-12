import { Body, Controller, Get, Ip, Post, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsIn, IsString, Length, ValidateNested } from "class-validator";
import { CurrentUser, type AuthUser } from "../auth/auth.decorators";
import { AssistantService } from "./assistant.service";

class MessageDto {
  @IsIn(["user", "assistant"]) role: "user" | "assistant";
  @IsString() @Length(1, 4000) content: string;
}

class AskDto {
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => MessageDto) messages: MessageDto[];
}

@Controller("assistant")
export class AssistantController {
  constructor(private assistant: AssistantService) {}

  /** Whether the assistant is set up, so the screen can say so instead of failing. */
  @Get("status")
  async status(@CurrentUser() user: AuthUser) {
    return { enabled: this.assistant.enabled, canEdit: user.role === "ADMIN", canUpload: await this.assistant.canUploadFiles(user) };
  }

  /** One file plus an instruction, answered with a file. Only for staff an admin has allowed. */
  @Post("file")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 20 * 1024 * 1024 } }))
  file(@UploadedFile() file: Express.Multer.File | undefined, @Body() body: { instruction?: string; format?: string; confirmLarge?: string; fillLeadNo?: string }, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.assistant.work(file, body?.instruction ?? "", body?.format ?? "txt", body?.confirmLarge === "true", user, ip, Number(body?.fillLeadNo) > 0 ? Number(body.fillLeadNo) : undefined);
  }

  /** The Super Admin taps Approve on a change Ria proposed. */
  @Post("approve")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  approve(@Body() body: { token?: string }, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.assistant.approve(body?.token ?? "", user, ip);
  }

  @Post("ask")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  ask(@Body() dto: AskDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.assistant.ask(dto.messages, user, ip);
  }
}
