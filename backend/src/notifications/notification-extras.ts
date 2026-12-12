import { Role, type Prisma } from "@prisma/client";
import type { PrismaService } from "../prisma/prisma.service";
import type { PlivoClient } from "../telephony/plivo.client";
import type { SettingsService } from "../settings/settings.service";
import type { AuthUser } from "../auth/auth.decorators";
import { istParts, ymd } from "../common/date.util";
import type { Notification } from "./notifications.service";
import { ApplicationStatus } from "@prisma/client";

const DAY = 86_400_000;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** True when the stored date falls on the same month and day as today (India date), for birthdays and anniversaries. */
export function sameDayOfYear(date: Date, today: { month: number; day: number }) {
  return date.getUTCMonth() + 1 === today.month && date.getUTCDate() === today.day;
}

/**
 * The second set of reminders: low balance, staff not marked, payroll waiting, customer uploads, outbound pick-ups,
 * inbound calls that made no lead, and birthdays. Each is worked out live like the rest, and each is limited to the role that can act on it.
 */
export async function extraNotifications(
  deps: { prisma: PrismaService; settings: SettingsService; plivo: PlivoClient },
  user: AuthUser,
  now: Date,
  appScope: Prisma.ApplicationWhereInput,
): Promise<Notification[]> {
  const { prisma, plivo } = deps;
  const admin = user.role === Role.ADMIN;
  const manager = user.role !== Role.ADVISOR;
  const p = istParts(now);
  const items: Notification[] = [];
  const shifted = new Date(now.getTime() + 330 * 60_000);
  const minutes = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  const isSunday = shifted.getUTCDay() === 0;
  const today = ymd(p);

  const [balance, unmarked, payroll, uploads, pickups, missed, team] = await Promise.all([
    admin ? plivo.balance().catch(() => null) : null,
    manager && !isSunday && minutes >= 11 * 60
      ? prisma.user.count({ where: { active: true, attendance: { none: { date: new Date(today) } } } })
      : 0,
    admin
      ? (async () => {
          const prevMonth = p.month === 1 ? 12 : p.month - 1;
          const prevYear = p.month === 1 ? p.year - 1 : p.year;
          const [withSalary, paid] = await Promise.all([
            prisma.user.count({ where: { active: true, monthlySalary: { not: null } } }),
            prisma.payrollRecord.count({ where: { month: prevMonth, year: prevYear, status: "PAID", user: { active: true, monthlySalary: { not: null } } } }),
          ]);
          return { month: prevMonth, year: prevYear, waiting: withSalary - paid };
        })()
      : null,
    prisma.document.findMany({
      where: { inviteId: { not: null }, createdAt: { gte: new Date(now.getTime() - 3 * DAY) }, application: { ...appScope, archivedAt: null } },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: { createdAt: true, application: { select: { id: true, seq: true, createdAt: true, applicants: { where: { isPrimary: true }, take: 1, select: { name: true } } } } },
    }),
    manager
      ? prisma.outboundContact.findMany({
          where: { status: "CONNECTED", leadId: { not: null }, lastAttemptAt: { gte: new Date(now.getTime() - 2 * DAY) } },
          orderBy: { lastAttemptAt: "desc" },
          take: 8,
          select: { id: true, name: true, phone: true, leadId: true, lastAttemptAt: true },
        })
      : [],
    manager
      ? prisma.voiceCall.findMany({
          where: { leadId: null, phone: { not: null }, outcome: { in: ["NO_LEAD", "ERROR"] }, receivedAt: { gte: new Date(now.getTime() - 2 * DAY) } },
          orderBy: { receivedAt: "desc" },
          take: 8,
          select: { id: true, phone: true, receivedAt: true, outcome: true },
        })
      : [],
    prisma.user.findMany({ where: { active: true, OR: [{ dateOfBirth: { not: null } }, { joinedAt: { not: null } }] }, select: { id: true, name: true, dateOfBirth: true, joinedAt: true } }),
  ]);

  if (balance && balance.ok && balance.amount < balance.lowBelow) {
    items.push({ id: "balance-plivo", kind: "balance", severity: "high", title: "Plivo balance is low", detail: `About ${balance.symbol}${balance.amount.toFixed(2)} left. Top up so calls do not stop.`, path: "/api-usage", since: now.toISOString() });
  }
  if (unmarked > 0) {
    items.push({ id: `attendance-${today}`, kind: "attendance", severity: "medium", title: `${plural(unmarked, "person")} not marked in attendance today`, detail: "Mark them present, on leave or absent so the month stays right", path: "/attendance", since: now.toISOString() });
  }
  if (payroll && payroll.waiting > 0) {
    items.push({ id: `payroll-${payroll.year}-${payroll.month}`, kind: "payroll", severity: "medium", title: `${MONTHS[payroll.month - 1]} payroll is not finished`, detail: `${plural(payroll.waiting, "payslip")} not paid yet`, path: "/attendance", since: new Date(Date.UTC(payroll.year, payroll.month, 1)).toISOString() });
  }
  const seen = new Set<string>();
  const perApp = new Map<string, { n: number; last: Date; a: (typeof uploads)[number]["application"] }>();
  for (const d of uploads) {
    const e = perApp.get(d.application.id) ?? { n: 0, last: d.createdAt, a: d.application };
    e.n++;
    perApp.set(d.application.id, e);
  }
  for (const [id, e] of perApp) {
    if (seen.size >= 8) break;
    seen.add(id);
    items.push({ id: `upload-${id}`, kind: "upload", severity: "info", title: `${e.a.applicants[0]?.name ?? "A customer"} uploaded ${plural(e.n, "document")}`, detail: `${deps.settings.applicationNo(e.a.seq, e.a.createdAt)} · check them and read the statements`, path: `/applications/${id}`, since: e.last.toISOString() });
  }
  for (const c of pickups) {
    items.push({ id: `outbound-${c.id}`, kind: "outbound", severity: "medium", title: `${c.name || c.phone} picked up our outbound call`, detail: "A lead was made from the call. Read the summary and follow up", path: `/leads/${c.leadId}`, since: c.lastAttemptAt!.toISOString() });
  }
  for (const v of missed) {
    items.push({ id: `voice-${v.id}`, kind: "voicecall", severity: "info", title: `Call from ${v.phone} made no lead`, detail: v.outcome === "ERROR" ? "The call could not be read. Open it under Voice calls" : "No usable number or the call did not connect. Call back if it matters", path: "/telephony", since: v.receivedAt.toISOString() });
  }
  for (const u of team) {
    if (u.dateOfBirth && sameDayOfYear(u.dateOfBirth, p)) {
      items.push({ id: `birthday-${u.id}`, kind: "birthday", severity: "info", title: `It is ${u.id === user.id ? "your" : `${u.name}'s`} birthday today`, detail: "Wish them well", path: "/", since: now.toISOString() });
    }
    if (u.joinedAt && sameDayOfYear(u.joinedAt, p) && u.joinedAt.getUTCFullYear() < p.year) {
      const years = p.year - u.joinedAt.getUTCFullYear();
      items.push({ id: `anniversary-${u.id}`, kind: "birthday", severity: "info", title: `${u.id === user.id ? "You complete" : `${u.name} completes`} ${plural(years, "year")} with us today`, detail: "Work anniversary", path: "/", since: now.toISOString() });
    }
  }
  return items;
}

/** Pure: how long ago, in words, for the line under a notification. */
export function agoText(from: Date, now: Date) {
  const mins = Math.max(0, Math.round((now.getTime() - from.getTime()) / 60_000));
  if (mins < 60) return mins <= 1 ? "just now" : `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
}

/**
 * The third set: new customer messages on WhatsApp, time corrections waiting for the Super Admin, lender offers waiting for a
 * check, and files a lender has rejected. Worked out live like the rest, and each is limited to the role that can act on it.
 */
export async function moreNotifications(
  deps: { prisma: PrismaService },
  user: AuthUser,
  now: Date,
  appScope: Prisma.ApplicationWhereInput,
): Promise<Notification[]> {
  const { prisma } = deps;
  const admin = user.role === Role.ADMIN;
  const manager = user.role !== Role.ADVISOR;
  const items: Notification[] = [];

  const [unread, corrections, drafts, rejected] = await Promise.all([
    manager
      ? prisma.whatsAppConversation.findMany({ where: { unreadCount: { gt: 0 }, needsHuman: false, archivedAt: null }, orderBy: { lastMessageAt: "desc" }, take: 8, select: { id: true, name: true, phone: true, unreadCount: true, lastPreview: true, lastMessageAt: true } })
      : [],
    admin
      ? prisma.timeCorrectionRequest.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, take: 8, select: { id: true, date: true, createdAt: true, user: { select: { name: true } } } })
      : [],
    manager ? prisma.lenderOffer.findMany({ where: { status: "DRAFT" }, orderBy: { createdAt: "asc" }, take: 5, select: { id: true, fileName: true, createdAt: true } }) : [],
    prisma.application.findMany({
      where: { ...appScope, status: ApplicationStatus.REJECTED, archivedAt: null, rejectedAt: { gte: new Date(now.getTime() - 3 * DAY) } },
      orderBy: { rejectedAt: "desc" },
      take: 8,
      select: { id: true, rejectedAt: true, rejectionReason: true, applicants: { where: { isPrimary: true }, take: 1, select: { name: true } } },
    }),
  ]);

  for (const c of unread) {
    items.push({ id: `wa-unread-${c.id}`, kind: "chat", severity: "medium", title: `${plural(c.unreadCount, "new WhatsApp message")} from ${c.name || c.phone}`, detail: `${c.lastPreview?.slice(0, 80) ?? c.phone} · ${agoText(c.lastMessageAt, now)}`, path: "/whatsapp", since: c.lastMessageAt.toISOString() });
  }
  for (const r of corrections) {
    items.push({ id: `timefix-${r.id}`, kind: "attendance", severity: "medium", title: `${r.user.name} asked to correct their time`, detail: `For ${r.date.toISOString().slice(0, 10)} · waiting for your decision`, path: "/attendance", since: r.createdAt.toISOString() });
  }
  if (drafts.length) {
    items.push({ id: "offers-draft", kind: "upload", severity: "info", title: `${plural(drafts.length, "lender offer")} waiting for a check`, detail: "Read from a flyer, not added to the lender yet", path: "/lender-offers", since: drafts[0]!.createdAt.toISOString() });
  }
  for (const a of rejected) {
    items.push({ id: `rejected-${a.id}`, kind: "login", severity: "high", title: `A file was rejected: ${a.applicants[0]?.name ?? "No applicant"}`, detail: a.rejectionReason?.slice(0, 90) ?? "See the file for the reason", path: `/applications/${a.id}`, since: (a.rejectedAt ?? now).toISOString() });
  }
  return items;
}
