import { BadRequestException } from "@nestjs/common";
import { TeamService } from "./team.service";

function build(opts: { to?: { id: string; name: string; active: boolean } | null } = {}) {
  const calls: Record<string, unknown> = {};
  const upd = (name: string, count: number) => jest.fn((args: unknown) => { calls[name] = args; return Promise.resolve({ count }); });
  const prisma = {
    user: {
      findUnique: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(where.id === "a" ? { id: "a", name: "Asha" } : opts.to === undefined ? { id: "b", name: "Bina", active: true } : opts.to),
      ),
    },
    lead: { updateMany: upd("lead", 4) },
    application: { updateMany: upd("application", 2) },
    sourcingPartner: { updateMany: upd("partner", 1) },
    team: { updateMany: upd("team", 1) },
    $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
  };
  const audit = { record: jest.fn() };
  const svc = new TeamService(prisma as never, audit as never, {} as never, {} as never, {} as never);
  return { svc, calls, audit };
}

describe("TeamService.handover", () => {
  it("moves open leads, open files, partners and teams, and records it", async () => {
    const { svc, calls, audit } = build();
    const res = await svc.handover("a", "b", { id: "x", name: "Admin" } as never);
    expect(res).toEqual({ leads: 4, applications: 2, partners: 1, teams: 1 });
    expect((calls.lead as { data: unknown }).data).toEqual({ assignedOfficerId: "b" });
    expect((calls.lead as { where: { assignedOfficerId: string } }).where.assignedOfficerId).toBe("a");
    expect((calls.team as { data: unknown }).data).toEqual({ leadId: "b" });
    expect(audit.record).toHaveBeenCalled();
  });

  it("refuses to hand over to oneself or to someone deactivated", async () => {
    await expect(build().svc.handover("a", "a", {} as never)).rejects.toBeInstanceOf(BadRequestException);
    await expect(build({ to: { id: "b", name: "Bina", active: false } }).svc.handover("a", "b", {} as never)).rejects.toBeInstanceOf(BadRequestException);
  });
});
