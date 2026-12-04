import { Module } from "@nestjs/common";
import { AttendanceController, CorrectionDecisionController, LeaveDecisionController, MyCorrectionController, MyAttendanceController, MyLeaveController, MyPayslipController, PayrollController } from "./attendance.controller";
import { AttendanceService } from "./attendance.service";
import { LeaveService } from "./leave.service";
import { PayrollService } from "./payroll.service";
import { TimeCorrectionService } from "./time-correction.service";

@Module({
  controllers: [AttendanceController, MyAttendanceController, PayrollController, MyLeaveController, LeaveDecisionController, MyPayslipController, MyCorrectionController, CorrectionDecisionController],
  providers: [AttendanceService, LeaveService, PayrollService, TimeCorrectionService],
})
export class AttendanceModule {}
