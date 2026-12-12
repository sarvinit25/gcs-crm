import { Body, Controller, Get, Ip, Param, Post } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { CurrentUser, type AuthUser } from "../auth/auth.decorators";
import { DocumentReaderService } from "./document-reader.service";

/** Reads every document on a lead into its CAM (blank boxes only). */
@Controller("leads/:leadId/read-documents")
export class LeadDocumentReaderController {
  constructor(private reader: DocumentReaderService) {}

  @Throttle({ default: { limit: 4, ttl: 60_000 } })
  @Post()
  read(@Param("leadId") id: string, @CurrentUser() user: AuthUser, @Body() body?: { ids?: string[] }) {
    return this.reader.readLeadIntoCam(id, user, Array.isArray(body?.ids) ? body.ids.map(String) : undefined);
  }

  @Get()
  plan(@Param("leadId") id: string, @CurrentUser() user: AuthUser) {
    return this.reader.leadPlan(id, user);
  }
}

/** Reads every document on an application into the lead's CAM (blank boxes only). */
@Controller("applications/:applicationId/read-into-cam")
export class ApplicationCamReaderController {
  constructor(private reader: DocumentReaderService) {}

  @Throttle({ default: { limit: 4, ttl: 60_000 } })
  @Post()
  read(@Param("applicationId") id: string, @CurrentUser() user: AuthUser, @Body() body?: { ids?: string[] }) {
    return this.reader.readApplicationIntoCam(id, user, Array.isArray(body?.ids) ? body.ids.map(String) : undefined);
  }

  @Get()
  plan(@Param("applicationId") id: string, @CurrentUser() user: AuthUser) {
    return this.reader.applicationPlan(id, user);
  }
}

/** What the documents on an application say, read by our statement reader or the AI, for staff to check. */
@Controller("applications/:applicationId/document-readings")
export class DocumentReaderController {
  constructor(private reader: DocumentReaderService) {}

  @Get()
  list(@Param("applicationId") id: string, @CurrentUser() user: AuthUser) {
    return this.reader.list(id, user);
  }

  @Throttle({ default: { limit: 4, ttl: 60_000 } })
  @Post("read-all")
  readAll(@Param("applicationId") id: string, @CurrentUser() user: AuthUser) {
    return this.reader.readAll(id, user);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post(":documentId/read")
  read(@Param("applicationId") id: string, @Param("documentId") documentId: string, @CurrentUser() user: AuthUser) {
    return this.reader.readOne(id, documentId, user);
  }

  @Post(":documentId/add-to-cam")
  addToCam(@Param("applicationId") id: string, @Param("documentId") documentId: string, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.reader.addToCam(id, documentId, user, ip);
  }
}
