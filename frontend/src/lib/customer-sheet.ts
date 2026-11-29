export type SheetInput = { key: string; label: string; type?: "choice" | "long"; options?: string[] };
export type SheetDefinitions = { personal: SheetInput[]; business: SheetInput[]; property: SheetInput[]; loan: SheetInput[] };
export type SheetValues = Record<string, string>;
export type FormSheet = { applicant: SheetValues; property: SheetValues; loans: SheetValues[] };

export const emptySheet = (s?: Partial<FormSheet> | null): FormSheet => ({ applicant: s?.applicant ?? {}, property: s?.property ?? {}, loans: s?.loans ?? [] });
