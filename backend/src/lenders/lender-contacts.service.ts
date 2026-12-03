import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { AuditAction, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { normalisePhone } from "../common/phone.util";
import { AuditService, diff } from "../audit/audit.service";
import { SettingsService } from "../settings/settings.service";
import type { AuthUser } from "../auth/auth.decorators";
import { CreateLenderContactDto, ListLenderContactsQuery, UpdateLenderContactDto } from "./dto/lender-contact.dto";

const WITH_LENDER = { lender: { select: { id: true, name: true, type: true } } } satisfies Prisma.LenderContactInclude;

const UNTAGGED = "__untagged";

/** "Mumbai - Bandra" → "Mumbai"; "Surat-3", "Agra 2" → "Surat", "Agra"; "Mumbai Head Office" → "Mumbai". */
export function baseTown(city: string): string {
  const first = city.split(/\s*[-–/]\s*/)[0] ?? city;
  return first.replace(/\s+\d+$/, "").replace(/\s+head office$/i, "").trim();
}

@Injectable()
export class LenderContactsService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private settings: SettingsService,
  ) {}

  async segments() {
    const used = await this.prisma.$queryRaw<{ s: string }[]>`SELECT DISTINCT unnest("segments") AS s FROM "LenderContact"`;
    return [...new Set([...this.settings.get<string[]>("lenders.segments"), ...used.map((u) => u.s)])];
  }

  /** Every word typed must be found somewhere — name, number, email, the bank, the place or a note. */
  async list(query: ListLenderContactsQuery) {
    const search = (query.search ?? "").trim();
    // A pasted phone number ("+91 98205 92765") is one thing to look for, not three words.
    const words = /^[\d\s+()-]{6,}$/.test(search)
      ? [normalisePhone(search) ?? search]
      : search.split(/\s+/).filter(Boolean).slice(0, 6);
    const where: Prisma.LenderContactWhereInput = {
      ...(query.includeInactive === "true" ? {} : { active: true }),
      lender: { hiddenAt: null },
      ...(query.lenderId && { lenderId: query.lenderId }),
      ...(query.segment === UNTAGGED ? { segments: { isEmpty: true } } : query.segment && { segments: { has: query.segment } }),
      ...(query.kind && { kind: query.kind }),
      ...(query.state === UNTAGGED ? { state: null } : query.state && { state: query.state }),
      ...(query.city === UNTAGGED ? { city: null } : query.city && { city: { equals: query.city, mode: "insensitive" as const } }),
      ...(words.length && {
        AND: words.map((w) => ({
          OR: [
            // Only digit-like words are matched against numbers — "sachin.mishra6@…" must not match every number with a 6 in it.
            ...(/^\+?[\d\s()-]{3,}$/.test(w) ? [{ phone: { contains: w.replace(/\D/g, "") } }, { altPhone: { contains: w.replace(/\D/g, "") } }] : []),
            { name: { contains: w, mode: "insensitive" as const } },
            { email: { contains: w, mode: "insensitive" as const } },
            { designation: { contains: w, mode: "insensitive" as const } },
            { notes: { contains: w, mode: "insensitive" as const } },
            { city: { contains: w, mode: "insensitive" as const } },
            { state: { contains: w, mode: "insensitive" as const } },
            { region: { contains: w, mode: "insensitive" as const } },
            { branch: { contains: w, mode: "insensitive" as const } },
            { coverage: { contains: w, mode: "insensitive" as const } },
            { employeeCode: { contains: w, mode: "insensitive" as const } },
            { segments: { has: w } },
            { lender: { name: { contains: w, mode: "insensitive" as const } } },
          ],
        })),
      }),
    };
    const limit = query.limit ?? 50;
    const page = query.page ?? 1;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.lenderContact.findMany({
        where,
        include: WITH_LENDER,
        // The people who take our files come before regional / branch names.
        orderBy: [{ kind: "asc" }, { lender: { name: "asc" } }, { name: "asc" }, { id: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.lenderContact.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  /** "Agra 1", "Mumbai - Bandra", "Surat-3" are branches of one town: the town is kept clean, the rest moves to the branch. */
  private tidyCity<T extends { city?: string | null; branch?: string | null }>(dto: T): T {
    if (typeof dto.city !== "string") return dto;
    const full = dto.city.trim();
    const town = baseTown(full);
    if (!town) return { ...dto, city: null };
    return town === full ? { ...dto, city: town } : { ...dto, city: town, branch: dto.branch || full };
  }

  /** The states and towns people are filed under, for the filter lists. */
  async places(lenderId?: string) {
    const where = { active: true, lender: { hiddenAt: null }, ...(lenderId && { lenderId }) };
    const [states, cities] = await Promise.all([
      this.prisma.lenderContact.findMany({ where: { ...where, state: { not: null } }, distinct: ["state"], select: { state: true }, orderBy: { state: "asc" } }),
      this.prisma.lenderContact.findMany({ where: { ...where, city: { not: null } }, distinct: ["city"], select: { city: true, state: true }, orderBy: { city: "asc" } }),
    ]);
    return { states: states.map((s) => s.state as string), cities: [...new Map(cities.map((c) => [`${(c.city as string).toLowerCase()}|${c.state ?? ""}`, { city: c.city as string, state: c.state }])).values()] };
  }

  async create(dto: CreateLenderContactDto, actor: AuthUser, ip?: string) {
    const lender = await this.prisma.lender.findUnique({ where: { id: dto.lenderId } });
    if (!lender || lender.hiddenAt) throw new NotFoundException("Lender not found");
    if (dto.phone) {
      const clash = await this.prisma.lenderContact.findFirst({ where: { lenderId: dto.lenderId, phone: dto.phone } });
      if (clash) throw new ConflictException(`${clash.name} at ${lender.name} already has this number`);
    }
    const contact = await this.prisma.lenderContact.create({
      data: { ...this.tidyCity(dto), designation: dto.designation || null, segments: dto.segments ?? [] },
      include: WITH_LENDER,
    });
    await this.audit.record({
      actor,
      action: AuditAction.CREATE,
      entity: "LenderContact",
      entityId: contact.id,
      entityLabel: `${contact.name} · ${lender.name}`,
      ip,
    });
    return contact;
  }

  async update(id: string, dto: UpdateLenderContactDto, actor: AuthUser, ip?: string) {
    const before = await this.prisma.lenderContact.findUnique({ where: { id }, include: WITH_LENDER });
    if (!before) throw new NotFoundException("Contact not found");
    if (dto.phone && dto.phone !== before.phone) {
      const clash = await this.prisma.lenderContact.findFirst({ where: { lenderId: before.lenderId, phone: dto.phone, id: { not: id } } });
      if (clash) throw new ConflictException(`${clash.name} at ${before.lender.name} already has this number`);
    }
    const contact = await this.prisma.lenderContact.update({ where: { id }, data: { ...this.tidyCity(dto) }, include: WITH_LENDER });
    await this.audit.recordUpdate({
      actor,
      entity: "LenderContact",
      entityId: id,
      entityLabel: `${contact.name} · ${contact.lender.name}`,
      changes: diff(before as unknown as Record<string, unknown>, dto as Record<string, unknown>),
      ip,
    });
    return contact;
  }

  async remove(id: string, actor: AuthUser, ip?: string) {
    const before = await this.prisma.lenderContact.findUnique({ where: { id }, include: WITH_LENDER });
    if (!before) throw new NotFoundException("Contact not found");
    await this.prisma.lenderContact.delete({ where: { id } });
    await this.audit.record({
      actor,
      action: AuditAction.DELETE,
      entity: "LenderContact",
      entityId: id,
      entityLabel: `${before.name} · ${before.lender.name}`,
      ip,
    });
    return { ok: true };
  }
}
