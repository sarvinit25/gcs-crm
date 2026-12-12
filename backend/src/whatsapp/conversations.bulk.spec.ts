import { ConversationsService } from "./conversations.service";

const chats = [{ id: "c1", phone: "9876543210", name: "Asha" }, { id: "c2", phone: "9000000002", name: null }];
function build() {
  const prisma = {
    whatsAppConversation: {
      findMany: jest.fn().mockResolvedValue(chats),
      updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
    },
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  return { prisma, audit, service: new ConversationsService(prisma as never, {} as never, {} as never, undefined, audit as never) };
}

describe("archiving and deleting several chats", () => {
  it("archives and brings back, without deleting anything", async () => {
    const { prisma, service } = build();
    expect(await service.bulk(["c1", "c2"], "archive", { id: "u", role: "ADVISOR" } as never)).toEqual({ done: 2 });
    expect(prisma.whatsAppConversation.updateMany).toHaveBeenCalledWith({ where: { id: { in: ["c1", "c2"] } }, data: { archivedAt: expect.any(Date) } });
    await service.bulk(["c1"], "unarchive", { id: "u", role: "MANAGER" } as never);
    expect(prisma.whatsAppConversation.updateMany).toHaveBeenLastCalledWith({ where: { id: { in: ["c1", "c2"] } }, data: { archivedAt: null } });
    expect(prisma.whatsAppConversation.deleteMany).not.toHaveBeenCalled();
  });

  it("deletes for an admin and records each one without the full phone number", async () => {
    const { prisma, audit, service } = build();
    expect(await service.bulk(["c1", "c2"], "delete", { id: "u", role: "ADMIN" } as never, "1.2.3.4")).toEqual({ done: 2 });
    expect(prisma.whatsAppConversation.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["c1", "c2"] } } });
    expect(audit.record).toHaveBeenCalledTimes(2);
    const label = audit.record.mock.calls[0][0].entityLabel as string;
    expect(label).toContain("3210");
    expect(label).not.toContain("9876543210");
  });

  it("does not let an advisor delete, and only touches chats they can see", async () => {
    const { prisma, service } = build();
    await expect(service.bulk(["c1"], "delete", { id: "u", role: "ADVISOR" } as never)).rejects.toThrow(/archive/);
    expect(prisma.whatsAppConversation.deleteMany).not.toHaveBeenCalled();
    await service.bulk(["c1", "c1", "c2"], "archive", { id: "u1", role: "ADVISOR" } as never);
    expect(prisma.whatsAppConversation.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { id: { in: ["c1", "c2"] }, OR: expect.any(Array) } }));
  });
});
