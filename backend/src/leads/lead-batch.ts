import { BadRequestException } from "@nestjs/common";
import { gunzipSync } from "zlib";
import type { ImportRow } from "./lead-import";

/** One person of a big prepared load (the firm's old calling workbook): an import row plus their dated call history. */
export type BatchRow = ImportRow & { legacyRef?: string; /** Staff member who takes it, by name: relationship officer and sales manager. */ officer?: string; logs?: { note: string; at?: string }[] };

export type BatchOptions = { batch: string };

export const MAX_BATCH_ROWS = 60_000;

/** Reads a .jsonl.gz file: one JSON object a line, each with at least a name and a phone. */
export function parseBatchFile(buffer: Buffer): BatchRow[] {
  let text: string;
  try {
    text = gunzipSync(buffer, { maxOutputLength: 400 * 1024 * 1024 }).toString("utf8");
  } catch {
    throw new BadRequestException("That file could not be opened. Upload the prepared .jsonl.gz file.");
  }
  const rows: BatchRow[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let row: BatchRow;
    try {
      row = JSON.parse(line) as BatchRow;
    } catch {
      throw new BadRequestException(`Line ${rows.length + 1} of the file is not readable.`);
    }
    if (typeof row?.name !== "string" || typeof row?.phone !== "string") throw new BadRequestException(`Line ${rows.length + 1} has no name or phone.`);
    // the same limits the Excel import applies, so one odd value cannot stop a whole load
    const kind = String(row.employmentType ?? "").toUpperCase();
    row.employmentType = ["SALARIED", "SELF_EMPLOYED", "PROFESSIONAL", "BUSINESS"].includes(kind) ? kind : undefined;
    if (!(Number(row.experienceYears) >= 0 && Number(row.experienceYears) <= 80)) row.experienceYears = undefined;
    rows.push(row);
    if (rows.length > MAX_BATCH_ROWS) throw new BadRequestException(`More than ${MAX_BATCH_ROWS} people in the file.`);
  }
  if (!rows.length) throw new BadRequestException("The file has nobody in it.");
  return rows;
}
