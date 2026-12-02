import { Module } from "@nestjs/common";
import { AttendanceController, LeaveDecisionController, MyAttendanceController, MyLeaveController, PayrollController } from "./attendance.controller";
import { AttendanceService } from "./attendance.service";
import { LeaveService } from "./leave.service";

@Module({
  controllers: [AttendanceController, MyAttendanceController, PayrollController, MyLeaveController, LeaveDecisionController],
  providers: [AttendanceService, LeaveService],
})
export class AttendanceModule {}
