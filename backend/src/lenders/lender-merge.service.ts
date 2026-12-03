import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { AuditAction, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import type { AuthUser } from "../auth/auth.decorators";
import { cleanSheet, fillSheet } from "../lender-policies/policy-sheet-schema";
import { planPolicyMerge } from "./lender-merge";

const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const phone = (v: string | null) => (v ?? "").replace(/\D/g, "").slice(-10);
const low = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();

/** Merges a duplicate lender into the one that is kept. The duplicate is switched off, and leaves the CRM 15 days later. */
@Injectable()
export class LenderMergeService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
  ) {}

  private async plan(fromId: string, intoId: string, replace: unknown) {
    if (!intoId || fromId === intoId) throw new BadRequestException("Choose a different lender to merge into.");
    const load = (id: string) => this.prisma.lender.findUnique({ where: { id }, include: { policies: { include: { loanProduct: { select: { slug: true, name: true } } } }, contacts: true, codes: true, branches: true, policySheet: true } });
    const [from, into] = await Promise.all([load(fromId), load(intoId)]);
    if (!from || !into || from.hiddenAt || into.hiddenAt) throw new NotFoundException("Lender not found");
    if (!into.active) throw new BadRequestException(`${into.name} is switched off. Choose an active lender to keep.`);
    const chosen = (Array.isArray(replace) ? replace : []).filter((k): k is string => typeof k === "string").slice(0, 500);
    const today = new Date().toISOString().slice(0, 10);
    const policies = from.policies.map((p) => {
      const keep = into.policies.find((x) => x.loanProductId === p.loanProductId);
      const slug = p.loanProduct.slug;
      if (!keep) return { slug, product: p.loanProduct.name, from: p, keep: null, fields: {}, changes: ["Moved across as it is"], conflicts: [] };
      const mine = new Set(chosen.filter((k) => k.startsWith(`${slug}|`)).map((k) => k.slice(slug.length + 1)));
      const m = planPolicyMerge(keep as never, p as never, mine, from.name, today);
      return { slug, product: p.loanProduct.name, from: p, keep, ...m, conflicts: m.conflicts.map((c) => ({ ...c, key: `${slug}|${c.key}` })) };
    });
    const contacts = from.contacts.filter((c) => !into.contacts.some((d) => (phone(c.phone) && phone(d.phone) === phone(c.phone)) || (c.email && low(d.email) === low(c.email))));
    const codes = from.codes.filter((c) => !into.codes.some((d) => low(d.product) === low(c.product) && low(d.code) === low(c.code)));
    const branches = from.branches.filter((c) => !into.branches.some((d) => low(d.name) === low(c.name) && low(d.city) === low(c.city)));
    const [files, outcomes, offers] = await Promise.all([
      this.prisma.application.count({ where: { lenderId: fromId } }),
      this.prisma.caseOutcome.count({ where: { lenderId: fromId } }),
      this.prisma.lenderOffer.count({ where: { appliedLenderId: fromId } }),
    ]);
    return { from, into, policies, contacts, codes, branches, counts: { contacts: contacts.length, codes: codes.length, branches: branches.length, files, outcomes, flyers: offers } };
  }

  /** What a merge would do, without doing it. */
  async preview(fromId: string, intoId: string) {
    const p = await this.plan(fromId, intoId, []);
    return {
      from: { id: p.from.id, name: p.from.name },
      into: { id: p.into.id, name: p.into.name },
      policies: p.policies.map(({ slug, product, changes, conflicts }) => ({ slug, product, changes, conflicts })),
      counts: p.counts,
    };
  }

  async merge(fromId: string, intoId: string, replace: unknown, actor: AuthUser, ip?: string) {
    const p = await this.plan(fromId, intoId, replace);
    const reason = `Merged from ${p.from.name}`;
    const unchecked = { lastVerifiedAt: null, verifiedById: null, verifiedByName: null };
    await this.prisma.$transaction(
      async (tx) => {
        for (const x of p.policies) {
          const record = async (id: string) => {
            const now = await tx.lenderPolicy.findUniqueOrThrow({ where: { id } });
            await tx.lenderPolicyChange.create({ data: { policyId: id, version: now.version, snapshot: json(now), changedById: actor.id, changedByName: actor.name, reason } });
          };
          if (!x.keep) {
            await tx.lenderPolicy.update({ where: { id: x.from.id }, data: { lenderId: intoId, version: { increment: 1 }, ...unchecked } });
            await record(x.from.id);
            continue;
          }
          if (Object.keys(x.fields).length) {
            await tx.lenderPolicy.update({ where: { id: x.keep.id }, data: { ...(json(x.fields) as object), version: { increment: 1 }, ...unchecked } });
            await record(x.keep.id);
          }
          await tx.policyException.updateMany({ where: { policyId: x.from.id }, data: { policyId: x.keep.id } });
          await tx.lenderPolicy.update({ where: { id: x.from.id }, data: { active: false } });
        }
        const ids = (rows: { id: string }[]) => ({ id: { in: rows.map((r) => r.id) } });
        await tx.lenderContact.updateMany({ where: ids(p.contacts), data: { lenderId: intoId } });
        await tx.lenderCode.updateMany({ where: ids(p.codes), data: { lenderId: intoId } });
        await tx.lenderBranch.updateMany({ where: ids(p.branches), data: { lenderId: intoId } });
        await tx.application.updateMany({ where: { lenderId: fromId }, data: { lenderId: intoId } });
        await tx.caseOutcome.updateMany({ where: { lenderId: fromId }, data: { lenderId: intoId } });
        await tx.lenderOffer.updateMany({ where: { appliedLenderId: fromId }, data: { appliedLenderId: intoId } });
        if (p.from.policySheet) {
          const { data, filled } = fillSheet(cleanSheet(p.into.policySheet?.data), cleanSheet(p.from.policySheet.data));
          if (filled.length) await tx.lenderPolicySheet.upsert({ where: { lenderId: intoId }, create: { lenderId: intoId, data: json(data), source: reason, updatedByName: actor.name }, update: { data: json(data), updatedByName: actor.name } });
        }
        await tx.lender.update({ where: { id: fromId }, data: { active: false, isPublic: false, inactiveSince: p.from.inactiveSince ?? new Date(), notes: [p.from.notes, `Merged into ${p.into.name} on ${new Date().toISOString().slice(0, 10)} and switched off.`].filter(Boolean).join(" ") } });
      },
      { timeout: 60_000 },
    );
    await this.audit.record({ actor, action: AuditAction.UPDATE, entity: "Lender", entityId: intoId, entityLabel: `${p.from.name} merged into ${p.into.name}`.slice(0, 190), ip });
    return { into: { id: p.into.id, name: p.into.name }, policies: p.policies.map(({ product, changes }) => ({ product, changes })), counts: p.counts };
  }
}
