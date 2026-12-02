import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { DEFAULT_CHANNELS } from "../marketing/channel.util";

// Icon and colour for the sources that come with the CRM; anything else starts grey with no icon.
const STARTERS: Record<string, { code: string; icon: string; color: string; description: string }> = {
  "Walk-in": { code: "WALKIN", icon: "building", color: "#845adf", description: "Customer walked into the office" },
  "Website (direct)": { code: "WEB", icon: "globe", color: "#49b6f5", description: "Lead from the company website" },
  Referral: { code: "REF", icon: "users", color: "#26bf94", description: "Referred by an existing customer or partner" },
  "Cold calling": { code: "CALL", icon: "phone", color: "#f5b849", description: "Outbound or incoming phone enquiry" },
  "Social media (organic)": { code: "SOCIAL", icon: "share", color: "#1877f2", description: "Lead from social media platforms" },
  "Sourcing partner": { code: "PARTNER", icon: "handshake", color: "#5c67f7", description: "Lead from a business partner" },
  Email: { code: "EMAIL", icon: "mail", color: "#17a2b8", description: "Response to email marketing" },
  "Exhibition stall": { code: "TRADE", icon: "calendar", color: "#9c27b0", description: "Lead from a trade show or exhibition" },
};

const clean = (v?: string | null, max = 200) => {
  const t = (v ?? "").trim();
  return t ? t.slice(0, max) : null;
};

@Injectable()
export class LeadSourcesService {
  constructor(private prisma: PrismaService) {}

  /** The first time the list is asked for, it is filled with the channels the CRM has always offered. */
  private async seeded() {
    if ((await this.prisma.leadSource.count()) > 0) return;
    await this.prisma.leadSource.createMany({
      data: DEFAULT_CHANNELS.map((name, i) => ({ name, sortOrder: i + 1, ...(STARTERS[name] ?? {}) })),
      skipDuplicates: true,
    });
  }

  async list(opts: { includeInactive?: boolean } = {}) {
    await this.seeded();
    const rows = await this.prisma.leadSource.findMany({
      where: opts.includeInactive ? undefined : { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
    // How many leads carry each source's name, so the screen can say what deleting would affect.
    const used = await this.prisma.lead.groupBy({ by: ["channel"], _count: { _all: true }, where: { channel: { not: null } } });
    const counts = new Map(used.map((u) => [u.channel, u._count._all]));
    return rows.map((r) => ({ ...r, leadCount: counts.get(r.name) ?? 0 }));
  }

  /** Just the names of the sources on offer, in order: what the lead forms suggest. */
  async activeNames() {
    return (await this.list()).map((r) => r.name);
  }
}
