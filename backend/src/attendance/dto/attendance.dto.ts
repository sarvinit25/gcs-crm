import { Type } from "class-transformer";
import { IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, Min } from "class-validator";
import { AttendanceStatus, PayoutStatus } from "@prisma/client";
import { DateInput } from "../../common/date-input.decorator";

export class MarkAttendanceDto {
  @IsString() userId: string;

  @DateInput() date: string;

  @IsEnum(AttendanceStatus) status: AttendanceStatus;

  @IsOptional() @IsString() @Length(0, 200) note?: string;
}

export class MonthQuery {
  @Type(() => Number) @IsInt() @Min(1) @Max(12) month: number;
  @Type(() => Number) @IsInt() @Min(2000) @Max(2100) year: number;
}

export class BulkPresentDto {
  @DateInput() date: string;
}

export class BulkMarkDto {
  @DateInput() date: string;

  @IsEnum(AttendanceStatus) status: AttendanceStatus;
}

export class SavePayrollDto {
  @IsString() userId: string;

  @Type(() => Number) @IsInt() @Min(1) @Max(12) month: number;
  @Type(() => Number) @IsInt() @Min(2000) @Max(2100) year: number;

  @IsOptional() @IsNumber() @Min(0) incentives?: number;
  @IsOptional() @IsNumber() @Min(0) otherDeductions?: number;
  @IsOptional() @IsString() @Length(0, 300) note?: string;
}

export class SalaryDto {
  @IsString() userId: string;

  /** Null clears it. */
  @IsOptional() @IsNumber() @Min(0) monthlySalary?: number | null;
}

export class PayrollStatusDto {
  @IsEnum(PayoutStatus) status: PayoutStatus;

  @IsOptional() @DateInput() paidAt?: string;
}

export class LeaveRequestDto {
  @DateInput() from: string;

  @DateInput() to: string;

  @IsString() @Length(3, 300) reason: string;
}

export class DecideLeaveDto {
  @IsIn(["APPROVE", "REJECT"]) decision: "APPROVE" | "REJECT";

  @IsOptional() @IsString() @Length(0, 300) note?: string;
}
