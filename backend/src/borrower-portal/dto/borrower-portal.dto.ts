import { IsOptional, IsString, Length, Matches } from "class-validator";

export class BorrowerIdDto {
  @IsString()
  @Length(1, 40, { message: "Enter your GCS ID" })
  gcsId: string;
}

export class BorrowerLoginDto extends BorrowerIdDto {
  @IsOptional()
  @IsString()
  @Length(4, 24)
  accessCode?: string;

  @IsOptional()
  @Matches(/^\d{6}$/, { message: "The emailed code is 6 digits" })
  otp?: string;
}

export class BorrowerMessageDto {
  @IsString()
  @Length(3, 500)
  message: string;
}
