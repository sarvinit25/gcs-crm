import { Body, Controller, Delete, Get, Ip, Param, Patch, Post, Put, Query } from "@nestjs/common";
import { Role } from "@prisma/client";
import { CurrentUser, Roles, type AuthUser } from "../auth/auth.decorators";
import { AttendanceService } from "./attendance.service";
import { LeaveService } from "./leave.service";
import { PayrollService } from "./payroll.service";
import { TimeCorrectionService } from "./time-correction.service";
import {
  BulkMarkDto,
  BulkPresentDto,
  DecideLeaveDto,
  LeaveRequestDto,
  MarkAttendanceDto,
  MonthQuery,
  PayrollStatusDto,
  SalaryDto,
  SavePayrollDto,
  TimeCorrectionDto,
  TimesDto,
} from "./dto/attendance.dto";

/** Any signed-in staff member can punch their own attendance. */
@Controller("attendance/me")
export class MyAttendanceController {
  constructor(private attendance: AttendanceService) {}

  @Get("today")
  today(@CurrentUser() user: AuthUser) {
    return this.attendance.today(user);
  }

  @Get("leave-balance")
  leaveBalance(@CurrentUser() user: AuthUser) {
    return this.attendance.leaveBalance(user);
  }

  @Post("check-in")
  checkIn(@CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.attendance.checkIn(user, ip);
  }

  @Post("check-out")
  checkOut(@CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.attendance.checkOut(user, ip);
  }
}

@Controller("attendance")
@Roles(Role.ADMIN, Role.MANAGER)
export class AttendanceController {
  constructor(private attendance: AttendanceService) {}

  @Get()
  month(@Query() query: MonthQuery) {
    return this.attendance.month(query);
  }

  @Put("times")
  times(@Body() dto: TimesDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.attendance.setTimes(dto, user, ip);
  }

  @Put()
  mark(@Body() dto: MarkAttendanceDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.attendance.mark(dto, user, ip);
  }

  @Post("bulk-present")
  bulkPresent(@Body() dto: BulkPresentDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.attendance.bulkPresent(dto.date, user, ip);
  }

  @Post("bulk")
  bulk(@Body() dto: BulkMarkDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.attendance.bulkMark(dto.date, dto.status, user, ip);
  }
}

@Controller("payroll")
@Roles(Role.ADMIN)
export class PayrollController {
  constructor(private payroll: PayrollService) {}

  @Get()
  month(@Query() query: MonthQuery) {
    return this.payroll.month(query);
  }

  @Put()
  save(@Body() dto: SavePayrollDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.payroll.save(dto, user, ip);
  }

  @Put("salary")
  salary(@Body() dto: SalaryDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.payroll.setSalary(dto.userId, dto.monthlySalary ?? null, user, ip);
  }

  @Post("generate")
  generate(@Body() dto: MonthQuery, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.payroll.generate(dto, user, ip);
  }

  @Patch(":id/status")
  setStatus(@Param("id") id: string, @Body() dto: PayrollStatusDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.payroll.setStatus(id, dto, user, ip);
  }
}

/** Anyone signed in can read their own paid payslips. */
/** One payslip as a document: an admin may open any, and everyone their own once paid. */
@Controller("payroll/payslip")
export class PayslipController {
  constructor(private payroll: PayrollService) {}

  @Get(":id")
  one(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.payroll.payslip(id, user);
  }
}

@Controller("payroll/mine")
export class MyPayslipController {
  constructor(private payroll: PayrollService) {}

  @Get()
  mine(@CurrentUser() user: AuthUser) {
    return this.payroll.mine(user);
  }
}

/** Any signed-in staff member can ask for leave and see their own requests. */
@Controller("attendance/leave")
export class MyLeaveController {
  constructor(private leave: LeaveService) {}

  @Get("mine")
  mine(@CurrentUser() user: AuthUser) {
    return this.leave.mine(user);
  }

  @Post()
  request(@Body() dto: LeaveRequestDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.leave.request(user, dto, ip);
  }

  @Delete(":id")
  cancel(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.leave.cancel(user, id);
  }
}

/** The Super Admin decides on the requests. */
@Controller("attendance/leave-requests")
@Roles(Role.ADMIN)
export class LeaveDecisionController {
  constructor(private leave: LeaveService) {}

  @Get()
  queue() {
    return this.leave.queue();
  }

  @Get("count")
  async count() {
    return { pending: await this.leave.pendingCount() };
  }

  @Patch(":id")
  decide(@Param("id") id: string, @Body() dto: DecideLeaveDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.leave.decide(user, id, dto.decision, dto.note, ip);
  }
}

/** Any signed-in staff member can ask for their clock times to be corrected and see their own requests. */
@Controller("attendance/corrections")
export class MyCorrectionController {
  constructor(private corrections: TimeCorrectionService) {}

  @Get("mine")
  mine(@CurrentUser() user: AuthUser) {
    return this.corrections.mine(user);
  }

  @Post()
  request(@Body() dto: TimeCorrectionDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.corrections.request(user, dto, ip);
  }

  @Delete(":id")
  cancel(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.corrections.cancel(user, id);
  }
}

/** The Super Admin decides on the correction requests. */
@Controller("attendance/correction-requests")
@Roles(Role.ADMIN)
export class CorrectionDecisionController {
  constructor(private corrections: TimeCorrectionService) {}

  @Get()
  queue() {
    return this.corrections.queue();
  }

  @Get("count")
  async count() {
    return { pending: await this.corrections.pendingCount() };
  }

  @Patch(":id")
  decide(@Param("id") id: string, @Body() dto: DecideLeaveDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.corrections.decide(user, id, dto.decision, dto.note, ip);
  }
}
