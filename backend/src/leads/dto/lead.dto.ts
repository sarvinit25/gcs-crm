import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBooleanString,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
import { DocumentsStatus, EmploymentType, LeadSegment, LeadStatus } from "@prisma/client";
import { DateInput } from "../../common/date-input.decorator";
import { LEAD_SORTS, type LeadSort } from "../lead-sort";
import { normalisePhone } from "../../common/phone.util";

const PHONE = /^[6-9]\d{9}$/;

/** One question and its answer, as a website form sends it. */
export class AnswerDto {
  @IsString() @Length(1, 80) key: string;
  @IsString() @Length(1, 80) label: string;
  @IsString() @Length(0, 500) value: string;
}

/** Payload the public website forms post — deliberately minimal. */
/** One loan a person asked for, with its own amount. */
export class NeedDto {
  @IsOptional() @IsString() @Length(2, 80) productSlug?: string;
  @IsOptional() @IsString() @Length(2, 80) name?: string;
  @IsOptional() @IsNumber() @Min(0) amount?: number;
}

export class PublicLeadDto {
  @IsString()
  @Length(2, 120)
  name: string;

  // Forms send it as typed ("+91 98765 43210"); it is stored, and matched against other leads, as 10 digits.
  @Transform(({ value }) => normalisePhone(value) ?? value)
  @Matches(PHONE, { message: "phone must be a 10-digit Indian mobile number" })
  phone: string;

  @IsOptional()
  @IsString()
  @Length(3, 160)
  email?: string;

  @IsOptional()
  @IsString()
  @Length(2, 80)
  city?: string;

  /** Which form it came from — "checklist-download", "partner-signup", etc. */
  @IsString()
  @Length(2, 60)
  source: string;

  /** Loan product slug as used on the website, when the form captured one. */
  @IsOptional()
  @IsString()
  @Length(2, 80)
  productSlug?: string;

  /** More than one loan for the same person, each with its own amount (the first is the lead's main loan). */
  @IsOptional() @IsArray() @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => NeedDto) needs?: NeedDto[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  amount?: number;

  @IsOptional()
  @IsString()
  @Length(0, 2000)
  detail?: string;

  /** The form's answers, one per question. Answers written in `detail` as "Label: answer" lines are picked up too. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(80)
  @ValidateNested({ each: true })
  @Type(() => AnswerDto)
  answers?: AnswerDto[];

  /** Cloudflare Turnstile token from the website form. */
  @IsOptional()
  @IsString()
  @Length(0, 4096)
  captchaToken?: string;

  /** Tracking tags from the landing-page link (?utm_source=…); the channel is worked out from these. */
  @IsOptional() @IsString() @Length(0, 120) utmSource?: string;
  @IsOptional() @IsString() @Length(0, 120) utmMedium?: string;
  @IsOptional() @IsString() @Length(0, 120) utmCampaign?: string;
  @IsOptional() @IsString() @Length(0, 120) utmContent?: string;
  @IsOptional() @IsString() @Length(0, 120) utmTerm?: string;
  /** The page the visitor landed on — the path is kept, any query string is dropped. */
  @IsOptional() @IsString() @Length(0, 300) landingPage?: string;
}

export class CreateLeadDto extends PublicLeadDto {
  /** The area or full address, kept apart from the city. */
  @IsOptional() @IsString() @Length(0, 300) address?: string;

  @IsOptional()
  @IsString()
  assignedOfficerId?: string;

  @IsOptional()
  @IsString()
  assignedManagerId?: string;

  @IsOptional()
  @IsString()
  sourcingPartnerId?: string;

  @IsOptional()
  @DateInput()
  nextFollowUpAt?: string;

  @IsOptional() @IsEnum(EmploymentType) employmentType?: EmploymentType;
  @IsOptional() @IsString() @Length(0, 120) employmentOther?: string;
  @IsOptional() @IsNumber() @Min(0) monthlyIncome?: number;
  @IsOptional() @IsString() @Length(0, 40) meetingMode?: string;
  @IsOptional() @IsString() @Length(0, 200) meetingPlace?: string;
  @IsOptional() @IsEnum(DocumentsStatus) documentsStatus?: DocumentsStatus;

  /** Staff can credit a lead to a channel directly (e.g. a hoarding, a society activation). */
  @IsOptional() @IsString() @Length(0, 60) channel?: string;
  @IsOptional() @IsString() @Length(0, 120) campaign?: string;
}

/** The optional second form on a loan page: more answers for the lead the visitor just created. */
export class LeadFollowUpDto {
  @IsString() @Length(10, 400) token: string;
  // A long second form can run past 2,000 characters once every question is answered.
  @IsString() @Length(2, 6000) detail: string;
  @IsOptional() @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => AnswerDto) answers?: AnswerDto[];
  @IsOptional() @IsIn(["SALARIED", "SELF_EMPLOYED"]) employmentType?: "SALARIED" | "SELF_EMPLOYED";
  @IsOptional() @IsNumber() @Min(0) monthlyIncome?: number;
}

export class UpdateLeadDto {
  @IsOptional() @IsString() @Length(2, 120) name?: string;
  @IsOptional() @Matches(PHONE) phone?: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() loanProductId?: string;
  @IsOptional() @IsNumber() @Min(0) amount?: number | null;
  @IsOptional() @IsEnum(LeadStatus) status?: LeadStatus;
  @IsOptional() @IsString() @Length(0, 120) lostReason?: string;
  @IsOptional() @IsString() assignedOfficerId?: string;
  @IsOptional() @IsString() assignedManagerId?: string;
  @IsOptional() @IsString() sourcingPartnerId?: string;
  @IsOptional() @DateInput() nextFollowUpAt?: string;
  @IsOptional() @IsString() @Length(0, 12000) notes?: string;
  @IsOptional() @IsEnum(EmploymentType) employmentType?: EmploymentType | null;
  @IsOptional() @IsString() @Length(0, 120) employmentOther?: string | null;
  @IsOptional() @IsNumber() @Min(0) monthlyIncome?: number | null;

  /** A second number to reach them on. A blank clears it. */
  @IsOptional() @Matches(PHONE) secondaryPhone?: string | null;
  @IsOptional() @DateInput() dateOfBirth?: string | null;
  @IsOptional() @Transform(({ value }) => (typeof value === "string" ? value.trim().toUpperCase() : value)) @Matches(/^[A-Z]{5}\d{4}[A-Z]$/, { message: "pan must look like ABCDE1234F" }) pan?: string | null;
  @IsOptional() @IsString() @Length(0, 300) address?: string | null;
  @IsOptional() @Matches(/^\d{6}$/, { message: "pincode must be 6 digits" }) pincode?: string | null;
  @IsOptional() @IsString() @Length(0, 160) employerName?: string | null;
  @IsOptional() @IsString() @Length(0, 120) designation?: string | null;
  @IsOptional() @IsNumber() @Min(0) @Max(60) experienceYears?: number | null;
  @IsOptional() @IsNumber() @Min(0) @Max(60) currentExperienceYears?: number | null;
  @IsOptional() @IsString() @Length(0, 120) workLocation?: string | null;
  @IsOptional() @IsEmail() officialEmail?: string | null;

  @IsOptional() @IsString() @Length(0, 40) meetingMode?: string;
  @IsOptional() @IsString() @Length(0, 200) meetingPlace?: string;
  @IsOptional() @IsString() @Length(0, 60) channel?: string | null;
  @IsOptional() @IsString() @Length(0, 120) campaign?: string | null;
  @IsOptional() @IsEnum(DocumentsStatus) documentsStatus?: DocumentsStatus;
  /** A segment to pin the lead to, or "AUTO" to hand it back to the automatic rules. */
  @IsOptional() @IsIn([...Object.values(LeadSegment), "AUTO"]) segment?: LeadSegment | "AUTO";
}

export class ListLeadsQuery {
  @IsOptional() @IsEnum(LeadStatus) status?: LeadStatus;
  @IsOptional() @IsEnum(LeadSegment) segment?: LeadSegment;
  @IsOptional() @IsString() search?: string;
  /** A staff member's id, or "none" for leads nobody owns yet. */
  @IsOptional() @IsString() assignedOfficerId?: string;
  /** A sourcing partner's id, or "none" for leads we got ourselves. */
  @IsOptional() @IsString() sourcingPartnerId?: string;
  @IsOptional() @IsString() source?: string;
  /** A form question (as shown on the lead's "Form answers"), optionally with part of the answer to look for. */
  @IsOptional() @IsString() @Length(1, 80) question?: string;
  @IsOptional() @IsString() @Length(1, 120) answer?: string;
  /** Words to look for in everything on the lead: every answer, the notes, the city, the employer, the loan. */
  @IsOptional() @IsString() @Length(1, 120) anything?: string;
  /** "true" lists only the people who signed in to the website chat with a mobile code. */
  @IsOptional() @IsBooleanString() chatbot?: string;
  /** A marketing channel, or "none" for leads whose origin wasn't tracked. */
  @IsOptional() @IsString() channel?: string;
  @IsOptional() @IsBooleanString() dueOnly?: string;
  /** CA or legal enquiries only. */
  @IsOptional() @IsIn(["CA", "Legal", "CIBIL", "any"]) service?: string;
  /** Only leads whose next follow-up falls on one of these days: "2026-12-12,2026-12-15". */
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}(,\d{4}-\d{2}-\d{2}){0,61}$/) followUpDates?: string;
  @IsOptional() @IsString() loanProductId?: string;
  /** "true" lists archived leads instead of the working set. */
  @IsOptional() @IsBooleanString() archived?: string;
  @IsOptional() @IsString() range?: string;
  @IsOptional() @IsString() from?: string;
  @IsOptional() @IsString() to?: string;
  /** The order of the list: priority (default), priority_cold, number_new, number_old, followup or amount. */
  @IsOptional() @IsIn(LEAD_SORTS) sort?: LeadSort;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}

/** The Archived leads section: converted or lost leads moved out of the working list. */
export class ListArchivedLeadsQuery {
  /** Only converted, or only lost; both when empty. */
  @IsOptional() @IsIn(["CONVERTED", "LOST"]) status?: "CONVERTED" | "LOST";
  @IsOptional() @IsString() @Length(1, 120) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}

export class CreateFollowUpDto {
  @IsString()
  @Length(1, 2000)
  note: string;

  @IsOptional()
  @DateInput()
  dueAt?: string;
}

/** One row of a bulk import. Everything but name and phone is optional. */
export class BulkLeadRowDto {
  @IsString() @Length(1, 120) name: string;
  @IsString() phone: string;
  @IsOptional() @IsString() @Length(0, 160) email?: string;
  @IsOptional() @IsString() @Length(0, 80) city?: string;
  /** The area or full address, kept apart from the city. */
  @IsOptional() @IsString() @Length(0, 300) address?: string;
  /** Loan product slug or display name. */
  @IsOptional() @IsString() @Length(0, 80) product?: string;
  @IsOptional() @IsNumber() @Min(0) amount?: number;
  /** The lead source (channel) it came from. */
  @IsOptional() @IsString() @Length(0, 60) channel?: string;
  @IsOptional() @IsString() @Length(0, 12000) notes?: string;
  @IsOptional() @IsString() @Length(0, 160) company?: string;
  @IsOptional() @IsString() @Length(0, 120) designation?: string;
  @IsOptional() @IsString() @Length(0, 30) secondaryPhone?: string;
  @IsOptional() @IsNumber() @Min(0) monthlyIncome?: number;
  @IsOptional() @IsString() @Length(0, 10) followUp?: string;
  @IsOptional() @IsString() @Length(0, 20) employmentType?: string;
  @IsOptional() @IsNumber() @Min(0) experienceYears?: number;
  @IsOptional() @IsString() @Length(0, 6) pincode?: string;
  @IsOptional() @IsString() @Length(0, 120) workLocation?: string;
  @IsOptional() @IsString() @Length(0, 10) pan?: string;
  @IsOptional() @IsString() @Length(0, 10) dateOfBirth?: string;
  @IsOptional() @IsString() @Length(0, 12000) log?: string;
  @IsOptional() @IsString() @Length(0, 20000) questionnaire?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(30) details?: { label: string; value: string }[];
}

export class BulkAssignDto {
  @IsOptional() @IsString() assignedOfficerId?: string;
  @IsOptional() @IsString() assignedManagerId?: string;
}

export class BulkLeadsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500, { message: "Import at most 500 leads at a time" })
  @ValidateNested({ each: true })
  @Type(() => BulkLeadRowDto)
  rows: BulkLeadRowDto[];
}

/** One answer keyed in by staff on the lead page, to a question the customer's form asks. */
export class SaveAnswerDto {
  @IsString() @Length(1, 80) key: string;
  @IsString() @Length(1, 400) value: string;
  /** The loan (its slug) the question belongs to, when the lead asked for more than one. */
  @IsOptional() @IsString() @Length(1, 80) loan?: string;
}

/** A loan the lead asked for, with its own amount. Choose one of ours, or give the words used. */
export class AddRequirementDto {
  @IsOptional() @IsString() loanProductId?: string;
  @IsOptional() @IsString() @Length(1, 80) productName?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) amount?: number;
}
