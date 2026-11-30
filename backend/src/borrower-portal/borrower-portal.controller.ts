import { Body, Controller, Get, Ip, Param, Post, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import { CurrentUser, Public, type AuthUser } from "../auth/auth.decorators";
import { MAX_FILE_BYTES } from "../documents/documents.service";
import { BorrowerAccessMail } from "./borrower-access-mail.service";
import { BorrowerAuthService } from "./borrower-auth.service";
import { BorrowerFilesService } from "./borrower-files.service";
import { BorrowerPortalService } from "./borrower-portal.service";
import { BorrowerAuthGuard } from "./borrower-auth.guard";
import { CurrentBorrower, type BorrowerAuthUser } from "./borrower.decorators";
import { BorrowerIdDto, BorrowerLoginDto, BorrowerMessageDto } from "./dto/borrower-portal.dto";

@Controller("borrower/auth")
export class BorrowerAuthController {
  constructor(private borrowerAuth: BorrowerAuthService) {}

  // Public bypasses the global staff JwtAuthGuard; each step is rate-limited against guessing.
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("start")
  start(@Body() dto: BorrowerIdDto) {
    return this.borrowerAuth.start(dto.gcsId);
  }

  @Public()
  @Throttle({ default: { limit: 4, ttl: 60_000 } })
  @Post("code")
  code(@Body() dto: BorrowerIdDto) {
    return this.borrowerAuth.sendCode(dto.gcsId);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("login")
  login(@Body() dto: BorrowerLoginDto, @Ip() ip: string) {
    return this.borrowerAuth.login(dto.gcsId, { accessCode: dto.accessCode, otp: dto.otp }, ip);
  }
}

/** Everything a borrower can see and do once signed in — strictly their own file. */
@Controller("borrower")
@Public()
@UseGuards(BorrowerAuthGuard)
export class BorrowerPortalController {
  constructor(
    private portal: BorrowerPortalService,
    private files: BorrowerFilesService,
  ) {}

  @Get("me")
  me(@CurrentBorrower() borrower: BorrowerAuthUser) {
    return this.portal.me(borrower.id);
  }

  @Get("documents")
  documents(@CurrentBorrower() borrower: BorrowerAuthUser) {
    return this.files.list(borrower.id);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post("documents")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_FILE_BYTES, files: 1 } }))
  upload(@CurrentBorrower() borrower: BorrowerAuthUser, @UploadedFile() file: Express.Multer.File, @Body("category") category?: string, @Body("item") item?: string) {
    return this.files.upload(borrower.id, file, category, item);
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post("message")
  message(@CurrentBorrower() borrower: BorrowerAuthUser, @Body() dto: BorrowerMessageDto) {
    return this.files.message(borrower.id, dto.message);
  }
}

/** Staff: email the customer their GCS ID and access code. */
@Controller("applications/:id/portal-access-code")
export class BorrowerAccessController {
  constructor(private mail: BorrowerAccessMail) {}

  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @Post("email")
  email(@Param("id") id: string, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.mail.sendFromStaff(id, user, ip);
  }
}
