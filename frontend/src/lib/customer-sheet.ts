export type SheetInput = { key: string; label: string; type?: "choice" | "long" | "date"; options?: string[] };
export type SheetDefinitions = { personal: SheetInput[]; business: SheetInput[]; property: SheetInput[]; loan: SheetInput[]; coApplicant: SheetInput[]; requirement: SheetInput[]; course: SheetInput[]; party: SheetInput[] };
export type SheetValues = Record<string, string>;
export type FormSheet = { applicant: SheetValues; property: SheetValues; loans: SheetValues[]; coApplicants: SheetValues[]; parties: SheetValues[] };

export const emptySheet = (s?: Partial<FormSheet> | null): FormSheet => ({ applicant: s?.applicant ?? {}, property: s?.property ?? {}, loans: s?.loans ?? [], coApplicants: s?.coApplicants ?? [], parties: s?.parties ?? [] });
