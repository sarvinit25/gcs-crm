import { IsOptional, IsString, Length, Matches, ValidateIf } from "class-validator";

export class PartnerIdDto {
  @IsString()
  @Length(1, 40, { message: "Enter your Partner ID" })
  partnerId: string;
}

/** Either the Partner ID with a password or emailed code, or (older callers) the phone number with a password. */
export class PartnerLoginDto {
  @IsOptional()
  @IsString()
  @Length(1, 40)
  partnerId?: string;

  @ValidateIf((o: PartnerLoginDto) => !o.partnerId)
  @Matches(/^[6-9]\d{9}$/, { message: "phone must be a 10-digit Indian mobile number" })
  phone?: string;

  @ValidateIf((o: PartnerLoginDto) => !o.partnerId || o.password !== undefined)
  @IsString()
  @Length(1, 128)
  password?: string;

  @IsOptional()
  @Matches(/^\d{6}$/, { message: "The emailed code is 6 digits" })
  otp?: string;

  /** With the phone number: the partner's GCS ID, which must then be theirs. */
  @IsOptional()
  @IsString()
  @Length(0, 40)
  code?: string;
}
