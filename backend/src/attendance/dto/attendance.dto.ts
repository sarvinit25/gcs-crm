import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from "class-validator";
import { AttendanceStatus, PayoutStatus } from "@prisma/client";
import { DateInput } from "../../common/date-input.decorator";

export class MarkAttendanceDto {
  @IsString() userId: string;

  @DateInput() date: string;

  @IsEnum(AttendanceStatus) status: AttendanceStatus;

  @IsOptional() @IsString() @Length(0, 200) note?: string;
}

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Corrects the clock times on one day. A time left out is kept, null clears it. */
export class TimesDto {
  @IsString() userId: string;

  @DateInput() date: string;

  /** India time, HH:MM. */
  @IsOptional() @Matches(CLOCK, { message: "Check-in must be a time like 09:30" }) checkIn?: string | null;

  @IsOptional() @Matches(CLOCK, { message: "Check-out must be a time like 18:30" }) checkOut?: string | null;

  @IsOptional() @IsEnum(AttendanceStatus) status?: AttendanceStatus;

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

  /** Extra payslip lines, for example PF as a percentage of salary or a fixed allowance. */
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => PayslipLineDto) lines?: PayslipLineDto[];
}

export class PayslipLineDto {
  @IsString() @Length(1, 60) label: string;
  @IsIn(["EARNING", "DEDUCTION"]) kind: "EARNING" | "DEDUCTION";
  @IsIn(["AMOUNT", "PERCENT"]) mode: "AMOUNT" | "PERCENT";
  @IsNumber() @Min(0) value: number;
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

/** A request to correct today's (or a recent day's) clock times. */
export class TimeCorrectionDto {
  /** Defaults to today. */
  @IsOptional() @DateInput() date?: string;

  /** India time, HH:MM: the correct check-in. */
  @Matches(CLOCK, { message: "From must be a time like 09:30" }) from: string;

  /** India time, HH:MM: the correct check-out. */
  @Matches(CLOCK, { message: "To must be a time like 18:30" }) to: string;

  @IsString() @Length(3, 300) reason: string;
}
