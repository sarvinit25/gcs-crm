import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from "@nestjs/common";
import { EmploymentType, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { LeadsService } from "./leads.service";
import { sanitiseQuestionnaire, type QuestionnaireData } from "./questionnaire-data";
import { parseRemarks, type Parsed } from "./remarks-parser";

/** Notes of one lead, newest first: the newest thing said wins. */
export function readNotes(notes: string[]): Parsed {
  const all = notes.map((n) => parseRemarks(n));
  const out: Parsed = { v: {}, co: [], loans: [] };
  for (const p of all) {
    const { v, co, loans, ...rest } = p;
    for (const [k, val] of Object.entries(v)) out.v[k] ??= val;
    for (const [k, val] of Object.entries(rest)) if (val !== undefined) (out as Record<string, unknown>)[k] ??= val;
    if (!out.co.length) out.co = co;
    if (!out.loans.length) out.loans = loans;
  }
  return out;
}

/** Adds what the notes say to the boxes that are still empty; nothing already filled is changed. */
export function fillBlanks(saved: unknown, p: Parsed): QuestionnaireData {
  const q = sanitiseQuestionnaire(saved);
  for (const [k, val] of Object.entries(p.v)) q.v[k] ||= val;
  const table = (id: string) => (q.tables[id] ??= { cols: [], rows: [] });
  const filled = (id: string) => (q.tables[id]?.rows ?? []).some((r) => Object.values(r).some(Boolean));
  if (p.itr && !filled("itr")) table("itr").rows = [p.itr];
  else if (p.itr) {
    const first = table("itr").rows[0]!;
    for (const [k, val] of Object.entries(p.itr)) first[k] ||= val;
  }
  for (const person of p.co) {
    const t = table("co");
    if (!t.rows.some((r) => person.company && r.company === person.company)) t.rows.push(person);
  }
  // the sheet's "EMI / Rate" column gave one bare figure; the numbered list in the notes says which bank and loan
  if (p.loans.length && !(q.tables.loans?.rows ?? []).some((r) => r.bank)) table("loans").rows = p.loans;
  return sanitiseQuestionnaire(q);
}

/** Once per lead loaded from the old calling workbook: read its call notes into the empty boxes. Safe to stop and restart. */
@Injectable()
export class RemarksFill implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger("RemarksFill");
  private timer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService, private readonly leads: LeadsService) {}

  onApplicationBootstrap() {
    this.timer = setTimeout(() => void this.run().catch((e: Error) => this.log.error(e.message)), 20_000);
  }

  onModuleDestroy() {
    if (this.timer) clearTimeout(this.timer);
  }

  async run() {
    const products = new Map((await this.prisma.loanProduct.findMany({ select: { id: true, name: true } })).map((p) => [p.name, p.id]));
    let done = 0;
    for (;;) {
      const ids = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT l."id" FROM "Lead" l
        WHERE l."importBatch" LIKE 'sheet-%' AND NOT EXISTS (SELECT 1 FROM golive_backup.remarks_read r WHERE r."leadId" = l."id")
        LIMIT 200`;
      if (!ids.length) break;
      const rows = await this.prisma.lead.findMany({
        where: { id: { in: ids.map((r) => r.id) } },
        select: {
          id: true, questionnaire: true, amount: true, loanProductId: true, monthlyIncome: true, employerName: true, designation: true,
          currentExperienceYears: true, employmentType: true, followUps: { select: { note: true }, orderBy: { createdAt: "desc" } },
        },
      });
      for (const lead of rows) {
        try {
          await this.fill(lead, products);
        } catch (e) {
          this.log.warn(`Lead ${lead.id}: ${(e as Error).message}`);
        }
        await this.prisma.$executeRaw`INSERT INTO golive_backup.remarks_read ("leadId") VALUES (${lead.id}) ON CONFLICT DO NOTHING`;
      }
      done += rows.length;
    }
    if (done) this.log.log(`Call notes read for ${done} leads`);
    return done;
  }

  private async fill(
    lead: {
      id: string; questionnaire: Prisma.JsonValue; amount: unknown; loanProductId: string | null; monthlyIncome: unknown; employerName: string | null;
      designation: string | null; currentExperienceYears: unknown; employmentType: EmploymentType | null; followUps: { note: string }[];
    },
    products: Map<string, string>,
  ) {
    const p = readNotes(lead.followUps.map((f) => f.note));
    if (!Object.keys(p.v).length && !p.co.length && !p.loans.length && !p.itr) return;
    const productId = p.product ? products.get(p.product) : undefined;
    await this.prisma.lead.update({
      where: { id: lead.id },
      data: {
        questionnaire: fillBlanks(lead.questionnaire, p) as unknown as Prisma.InputJsonValue,
        ...(lead.amount == null && p.amount && { amount: p.amount }),
        ...(!lead.loanProductId && productId && { loanProductId: productId }),
        // the salary block of the note is the surer source for these two than the first figure the load picked out
        ...(p.monthlyIncome && { monthlyIncome: p.monthlyIncome }),
        ...(!lead.employerName && p.employerName && { employerName: p.employerName }),
        ...(!lead.designation && p.designation && { designation: p.designation }),
        ...(p.experienceYears != null && { currentExperienceYears: p.experienceYears }),
        ...(!lead.employmentType && p.employmentType && { employmentType: p.employmentType as EmploymentType }),
      },
    });
    await this.leads.mirrorPrimaryRequirement(lead.id);
    await this.leads.refreshSegment(lead.id);
  }
}
