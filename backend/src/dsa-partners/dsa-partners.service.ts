import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import ExcelJS from "exceljs";
import { AuditService } from "../audit/audit.service";
import type { AuthUser } from "../auth/auth.decorators";
import { PrismaService } from "../prisma/prisma.service";
import { columnRoles, families, Grid, matches, OVERRIDE_COLUMN, payoutLines } from "./payout-match";

const MAX_ROWS = 3000;
const MAX_COLUMNS = 30;

/** What a cell shows in Excel, as text. A percentage cell is held as 0.01 and shown as 1%. */
function cellText(cell: ExcelJS.Cell): string {
  const v = cell.value as unknown;
  const value = v && typeof v === "object" && "result" in v ? (v as { result: unknown }).result : v;
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return cell.numFmt?.includes("%") ? `${Number((value * 100).toFixed(4))}%` : String(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return cell.text.trim().slice(0, 1000);
}

/** One worksheet as a grid: the header row with bank and payout names the columns; every other row is kept in order. */
export function sheetToGrid(ws: ExcelJS.Worksheet): Grid | null {
  const width = Math.min(ws.columnCount, MAX_COLUMNS);
  const all: string[][] = [];
  ws.eachRow((row) => {
    // a merged cell repeats its value; keep it once
    const cells = Array.from({ length: width }, (_, i) => {
      const cell = row.getCell(i + 1);
      return cell.isMerged && cell.master.address !== cell.address ? "" : cellText(cell);
    });
    if (cells.some(Boolean)) all.push(cells);
  });
  if (!all.length) return null;
  const header = all.findIndex((r) => {
    const at = columnRoles(r);
    return at.bank >= 0 && at.payout >= 0 && r.filter(Boolean).length > 2;
  });
  let used = 0;
  for (const r of all) r.forEach((c, i) => c && (used = Math.max(used, i + 1)));
  const columns = Array.from({ length: used }, (_, i) => (header >= 0 && all[header][i]) || `Column ${i + 1}`);
  const rows = all.filter((r, i) => i !== header && !(header >= 0 && r.join("|") === all[header].join("|"))).map((r) => r.slice(0, used));
  if (!columns.some((c) => /rate to use/i.test(c)) && used < MAX_COLUMNS) {
    columns.push(OVERRIDE_COLUMN);
    rows.forEach((r) => r.push(""));
  }
  return { name: ws.name.trim().slice(0, 60), columns, rows: rows.slice(0, MAX_ROWS) };
}

function cleanGrid(columns: unknown, rows: unknown) {
  if (!Array.isArray(columns) || !columns.length || columns.length > MAX_COLUMNS || !Array.isArray(rows) || rows.length > MAX_ROWS) {
    throw new BadRequestException(`A sheet needs 1 to ${MAX_COLUMNS} columns and at most ${MAX_ROWS} rows`);
  }
  const text = (v: unknown) => String(v ?? "").slice(0, 1000);
  return {
    columns: columns.map(text),
    rows: rows.map((r) => columns.map((_, i) => text(Array.isArray(r) ? r[i] : ""))),
  };
}

@Injectable()
export class DsaPartnersService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
  ) {}

  list() {
    return this.prisma.dsaPartner.findMany({ orderBy: { name: "asc" }, include: { sheets: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] } } });
  }

  private log(user: AuthUser, ip: string, action: "CREATE" | "UPDATE" | "DELETE", id: string, summary: string) {
    return this.audit.record({ actor: user, ip, action, entity: "DsaPartner", entityId: id, entityLabel: summary });
  }

  private async partner(id: string) {
    const found = await this.prisma.dsaPartner.findUnique({ where: { id }, include: { sheets: true } });
    if (!found) throw new NotFoundException("DSA partner not found");
    return found;
  }

  async save(id: string | null, data: { name?: string; sharePercent?: number; active?: boolean }, user: AuthUser, ip: string) {
    const name = data.name?.trim();
    if (name !== undefined || !id) {
      if (!name) throw new BadRequestException("Enter the DSA partner's name");
      const clash = await this.prisma.dsaPartner.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(id && { id: { not: id } }) } });
      if (clash) throw new BadRequestException(`${clash.name} is already on the list`);
    }
    const values = { ...data, ...(name && { name }) };
    const row = id
      ? await this.prisma.dsaPartner.update({ where: { id }, data: values })
      : await this.prisma.dsaPartner.create({ data: { ...values, name: name! } });
    await this.log(user, ip, id ? "UPDATE" : "CREATE", row.id, `DSA partner ${row.name}: our share ${row.sharePercent}% of the listed payout`);
    return row;
  }

  async remove(id: string, user: AuthUser, ip: string) {
    const p = await this.partner(id);
    await this.prisma.dsaPartner.delete({ where: { id } });
    await this.log(user, ip, "DELETE", id, `Removed DSA partner ${p.name} and its payout sheets`);
  }

  async addSheet(partnerId: string, name: string, user: AuthUser, ip: string) {
    const p = await this.partner(partnerId);
    const sheet = await this.prisma.dsaSheet.create({
      data: {
        partnerId,
        name: name?.trim().slice(0, 60) || `Sheet ${p.sheets.length + 1}`,
        sortOrder: p.sheets.length,
        columns: ["Bank name", "Product", "DSA code", "Payout", "Remark", OVERRIDE_COLUMN],
        rows: [["", "", "", "", "", ""]],
      },
    });
    await this.log(user, ip, "UPDATE", partnerId, `Added payout sheet ${sheet.name} to ${p.name}`);
    return sheet;
  }

  async saveSheet(id: string, body: { name?: string; columns?: unknown; rows?: unknown }, user: AuthUser, ip: string) {
    const grid = cleanGrid(body?.columns, body?.rows);
    const name = body.name?.trim().slice(0, 60);
    const sheet = await this.prisma.dsaSheet.update({ where: { id }, data: { ...grid, ...(name && { name }) }, include: { partner: true } });
    await this.log(user, ip, "UPDATE", sheet.partnerId, `Saved payout sheet ${sheet.name} of ${sheet.partner.name} (${grid.rows.length} rows)`);
    return sheet;
  }

  async removeSheet(id: string, user: AuthUser, ip: string) {
    const sheet = await this.prisma.dsaSheet.delete({ where: { id }, include: { partner: true } });
    await this.log(user, ip, "UPDATE", sheet.partnerId, `Removed payout sheet ${sheet.name} of ${sheet.partner.name}`);
  }

  /** Sheets with the same name are replaced; others are added. */
  async import(partnerId: string, buffer: Buffer | undefined, user: AuthUser, ip: string) {
    const p = await this.partner(partnerId);
    if (!buffer) throw new BadRequestException("Choose an Excel (.xlsx) file");
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    } catch {
      throw new BadRequestException("That file could not be read. Save it as .xlsx and try again.");
    }
    const grids = wb.worksheets.map(sheetToGrid).filter((g): g is Grid => g !== null);
    if (!grids.length) throw new BadRequestException("The file has no filled sheets");
    let order = p.sheets.length;
    for (const g of grids) {
      const old = p.sheets.find((s) => s.name.toLowerCase() === g.name.toLowerCase());
      const data = { name: g.name, columns: g.columns, rows: g.rows };
      if (old) await this.prisma.dsaSheet.update({ where: { id: old.id }, data });
      else await this.prisma.dsaSheet.create({ data: { ...data, partnerId, sortOrder: order++ } });
    }
    await this.log(user, ip, "UPDATE", partnerId, `Uploaded payout sheets for ${p.name}: ${grids.map((g) => g.name).join(", ")}`);
    return { sheets: grids.map((g) => ({ name: g.name, rows: g.rows.length, payoutRows: payoutLines(g).length })) };
  }

  /** For each lender, every active partner that lists it for this loan type, best for GCS first. */
  async best(lenders: string[], loanType: string | null) {
    const partners = (await this.list()).filter((p) => p.active);
    const lines = partners.map((p) => ({
      p,
      lines: p.sheets.flatMap((s) => payoutLines({ name: s.name, columns: s.columns as string[], rows: s.rows as string[][] })),
    }));
    const wanted = families(loanType ?? "");
    return Object.fromEntries(
      lenders.slice(0, 200).map((lender) => [
        lender,
        lines
          .flatMap(({ p, lines }) =>
            lines
              .filter((l) => matches(l, lender, wanted))
              .map((l) => ({
                ...l,
                partner: p.name,
                sharePercent: Number(p.sharePercent),
                ourRate: l.rate === null ? null : Math.round(l.rate * Number(p.sharePercent) * 100) / 10000,
              })),
          )
          .sort((a, b) => (b.ourRate ?? -1) - (a.ourRate ?? -1)),
      ]),
    );
  }

  async forApplication(applicationId: string) {
    const app = await this.prisma.application.findUnique({ where: { id: applicationId }, include: { lender: true, loanProduct: true } });
    if (!app) throw new NotFoundException("Application not found");
    const lender = app.lender?.name ?? null;
    return { lender, selected: app.dsaChannel, options: lender ? (await this.best([lender], app.loanProduct.name))[lender] : [] };
  }
}
