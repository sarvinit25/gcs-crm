import { Module } from "@nestjs/common";
import { AttendanceController, LeaveDecisionController, MyAttendanceController, MyLeaveController, MyPayslipController, PayrollController } from "./attendance.controller";
import { AttendanceService } from "./attendance.service";
import { LeaveService } from "./leave.service";
import { PayrollService } from "./payroll.service";

@Module({
  controllers: [AttendanceController, MyAttendanceController, PayrollController, MyLeaveController, LeaveDecisionController, MyPayslipController],
  providers: [AttendanceService, LeaveService, PayrollService],
})
export class AttendanceModule {}
