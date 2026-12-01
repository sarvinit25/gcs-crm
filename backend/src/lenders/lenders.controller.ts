import { Body, Controller, Get, Ip, Param, Patch, Post, Query } from "@nestjs/common";
import { Role } from "@prisma/client";
import { CurrentUser, Public, Roles, type AuthUser } from "../auth/auth.decorators";
import { LendersService } from "./lenders.service";
import { LenderMergeService } from "./lender-merge.service";
import { CreateLenderDto, UpdateLenderDto } from "./dto/lender.dto";
import { ListBranchesQuery } from "./dto/lender-code.dto";

/** Read-only feed for the website's partner directory. */
@Controller("public/lenders")
export class PublicLendersController {
  constructor(private lenders: LendersService) {}

  @Public()
  @Get()
  findPublic() {
    return this.lenders.findPublic();
  }
}

@Controller("lenders")
export class LendersController {
  constructor(
    private lenders: LendersService,
    private merging: LenderMergeService,
  ) {}

  /** What merging this lender into another would move and change. Changes nothing. */
  @Get(":id/merge-into/:intoId")
  @Roles(Role.ADMIN)
  mergePreview(@Param("id") id: string, @Param("intoId") intoId: string) {
    return this.merging.preview(id, intoId);
  }

  @Post(":id/merge-into/:intoId")
  @Roles(Role.ADMIN)
  merge(@Param("id") id: string, @Param("intoId") intoId: string, @Body() body: { replace?: string[] }, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.merging.merge(id, intoId, body?.replace, user, ip);
  }

  /** Assignment dropdowns — any signed-in staff member. */
  @Get("assignable")
  findAssignable() {
    return this.lenders.findAssignable();
  }

  @Get()
  findAll(@Query("includeInactive") includeInactive?: string) {
    return this.lenders.findAll(includeInactive === "true");
  }

  @Get(":id")
  findOne(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.lenders.findOne(id, user);
  }

  @Get(":id/branches")
  branches(@Param("id") id: string, @Query() query: ListBranchesQuery) {
    return this.lenders.branches(id, query);
  }

  @Post()
  @Roles(Role.ADMIN)
  create(@Body() dto: CreateLenderDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.lenders.create(dto, user, ip);
  }

  @Patch(":id")
  @Roles(Role.ADMIN)
  update(
    @Param("id") id: string,
    @Body() dto: UpdateLenderDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.lenders.update(id, dto, user, ip);
  }
}
