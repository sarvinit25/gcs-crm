/**
 * Clears the testing activity before real data goes in, and starts the numbering again from 1. Set-up data (staff, lenders,
 * products, policies, settings, website, templates) is kept. The lists are in src/golive/classify.ts.
 *
 *   npm run golive:report                         read-only: what is in each table, who the staff and partners are
 *   npm run golive:clean -- <options>             dry run: says what it would do and changes nothing
 *   npm run golive:clean -- <options> --commit    does it
 *
 * Options for golive:clean (all of the first three are required before anything is changed):
 *   --backup <file>            a database backup made in the last 3 hours (ops/backup.sh); it must exist and not be empty
 *   --confirm-db <name>        the name of the database this is pointed at, typed again so the wrong one is never cleared
 *   --confirm "WIPE TEST DATA"
 *   --include A,B              also clear tables from the review list (for example AuditLog)
 *   --delete-users a@x.com,b@y.com      remove these test staff logins afterwards
 *   --delete-partners CODE1,CODE2       remove these test partners (by partner code) afterwards
 *
 * Uploaded files in storage are not touched here; the report counts them so they can be removed separately.
 */
import { existsSync, statSync } from "node:fs";
import { Prisma, PrismaClient } from "@prisma/client";
import { blockingLinks, KEEP, REVIEW, WIPE } from "../src/golive/classify";

const prisma = new PrismaClient();
const models = Prisma.dmmf.datamodel.models;
const tableOf = (name: string) => models.find((m) => m.name === name)?.dbName ?? name;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);
const list = (v?: string) => (v ?? "").split(",").map((x) => x.trim()).filter(Boolean);

function database() {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://unset/unset");
  return { name: url.pathname.replace(/^\//, ""), host: url.hostname };
}

async function count(model: string) {
  const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT COUNT(*)::int AS n FROM "${tableOf(model)}"`);
  return rows[0].n;
}

async function report() {
  const db = database();
  console.log(`Database "${db.name}" on ${db.host}. Nothing is changed by this report.\n`);
  for (const [title, names] of [["CLEARED when going live (testing activity)", WIPE], ["REVIEW (left alone unless named with --include)", REVIEW], ["KEPT (set-up)", KEEP]] as const) {
    console.log(`== ${title}`);
    for (const m of names) console.log(`  ${m.padEnd(26)} ${String(await count(m)).padStart(8)}`);
    console.log();
  }
  console.log("== Staff logins (mark which are real; remove the rest with --delete-users)");
  for (const u of await prisma.user.findMany({ orderBy: { createdAt: "asc" }, select: { name: true, email: true, role: true, active: true, createdAt: true } }))
    console.log(`  ${u.email.padEnd(36)} ${u.name.padEnd(24)} ${u.role.padEnd(9)} ${u.active ? "active" : "inactive"}  created ${u.createdAt.toISOString().slice(0, 10)}`);
  console.log("\n== Sourcing partners (remove test ones with --delete-partners)");
  for (const p of await prisma.sourcingPartner.findMany({ orderBy: { createdAt: "asc" }, select: { code: true, name: true, active: true, createdAt: true } }))
    console.log(`  ${(p.code ?? "(no code)").padEnd(16)} ${p.name.padEnd(30)} ${p.active ? "active" : "inactive"}  created ${p.createdAt.toISOString().slice(0, 10)}`);
  const files = (await count("Document")) + (await count("LeadFile"));
  console.log(`\n== Uploaded files: ${files} document and lead-file records point at stored files. They are not deleted by the clean-up.`);
  const invoice = await prisma.setting.findUnique({ where: { key: "invoice.settings" } });
  const v = invoice?.value as { prefix?: string; nextNumber?: number } | null;
  console.log(`== Invoice numbering is kept as it is: next invoice is ${v?.prefix ?? ""}${v?.nextNumber ?? "(default)"}.`);
  const problems = blockingLinks(models as never, [...WIPE, ...flagged()]);
  if (problems.length) console.log(`\nWARNING: these kept tables point at tables to be cleared: ${problems.join(", ")}`);
}

function flagged() {
  const extra = list(arg("include"));
  const unknown = extra.filter((e) => !REVIEW.includes(e));
  if (unknown.length) throw new Error(`--include accepts only the review list: ${REVIEW.join(", ")}. Not recognised: ${unknown.join(", ")}`);
  return extra;
}

async function clean() {
  const commit = flag("commit");
  const db = database();
  const backup = arg("backup");
  if (!backup || !existsSync(backup) || statSync(backup).size < 1024) throw new Error("--backup <file> is required: a database backup that exists and is not empty (run ops/backup.sh first).");
  const ageHours = (Date.now() - statSync(backup).mtimeMs) / 3_600_000;
  if (ageHours > 3) throw new Error(`The backup is ${ageHours.toFixed(1)} hours old. Make a new one so nothing done in the last hours is lost.`);
  if (arg("confirm-db") !== db.name) throw new Error(`--confirm-db must be the database name this is pointed at ("${db.name}" on ${db.host}).`);
  if (arg("confirm") !== "WIPE TEST DATA") throw new Error('--confirm "WIPE TEST DATA" is required.');

  const tables = [...WIPE, ...flagged()];
  const problems = blockingLinks(models as never, tables);
  if (problems.length) throw new Error(`Not safe: these kept tables point at tables to be cleared: ${problems.join(", ")}`);

  const users = list(arg("delete-users"));
  const partners = list(arg("delete-partners"));
  console.log(`Database "${db.name}" on ${db.host}. Backup ${backup} is ${ageHours.toFixed(1)} hours old.`);
  console.log(commit ? "COMMIT: clearing now.\n" : "DRY RUN: nothing will be changed. Add --commit to do it.\n");
  for (const t of tables) console.log(`  clear ${t.padEnd(26)} ${String(await count(t)).padStart(8)} rows`);
  if (users.length) console.log(`  remove staff logins: ${users.join(", ")}`);
  if (partners.length) console.log(`  remove partners: ${partners.join(", ")}`);
  if (!commit) return;

  const realAdmin = await prisma.user.count({ where: { role: "ADMIN", active: true, email: { notIn: users } } });
  if (!realAdmin) throw new Error("This would leave no active admin. Keep at least one.");

  await prisma.$transaction(
    async (tx) => {
      // One statement: every table together, with the counters that number them started again. No CASCADE, so a table missed
      // from the list stops it instead of being taken along.
      await tx.$executeRawUnsafe(`TRUNCATE TABLE ${tables.map((t) => `"${tableOf(t)}"`).join(", ")} RESTART IDENTITY`);
      if (users.length) await tx.user.deleteMany({ where: { email: { in: users } } });
      if (partners.length) await tx.sourcingPartner.deleteMany({ where: { code: { in: partners } } });
    },
    { timeout: 300_000 },
  );
  console.log("\nDone. Numbering starts again from 1. Run npm run golive:report to check.");
}

(flag("report") ? report() : clean())
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); })
  .finally(() => prisma.$disconnect());
