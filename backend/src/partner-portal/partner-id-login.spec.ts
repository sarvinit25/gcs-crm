import { PartnerAuthService } from "./partner-auth.service";
import { PartnerMail } from "./partner-mail.service";
import { hashFormCode } from "../customer-form/form-token";

const SECRET = "s".repeat(40);
const partner = (over: Record<string, unknown> = {}) => ({ id: "p1", code: "GCS-BSA-001", name: "A Partner", firm: null, phone: "9000000001", email: "partner@example.com", commissionRate: 20, active: true, passwordHash: null, tokenVersion: 0, otpHash: null as string | null, otpExpiresAt: null as Date | null, otpAttempts: 0, otpSentAt: null as Date | null, ...over });

function make(p: ReturnType<typeof partner>) {
  const prisma = { sourcingPartner: { findMany: jest.fn().mockResolvedValue([{ id: p.id, code: p.code }]), findUnique: jest.fn().mockResolvedValue(p), update: jest.fn().mockResolvedValue({}) } };
  const locks = { assertOpen: jest.fn(), fail: jest.fn(), clear: jest.fn() };
  const alerts = { partnerCodeEmail: jest.fn().mockResolvedValue(true) };
  const svc = new PartnerAuthService(prisma as never, { signAsync: async () => "token" } as never, { record: jest.fn() } as never, { get: () => 8 } as never, locks as never, alerts as never, { getOrThrow: () => SECRET } as never);
  return { svc, prisma, locks, alerts };
}

describe("a partner signing in with the Partner ID", () => {
  it("shows the masked email however the ID is typed, and nothing for another ID", async () => {
    await expect(make(partner()).svc.start("gcs bsa 001")).resolves.toEqual({ emailHint: "pa***@example.com" });
    await expect(make(partner()).svc.start("GCS-BSA-002")).resolves.toEqual({ emailHint: null });
  });
  it("opens with the emailed code, once", async () => {
    const t = make(partner({ otpHash: hashFormCode(SECRET, "partner:p1", "123456"), otpExpiresAt: new Date(Date.now() + 60_000) }));
    await expect(t.svc.loginById("GCS-BSA-001", { otp: "123456" })).resolves.toMatchObject({ accessToken: "token" });
    expect(t.prisma.sourcingPartner.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ otpHash: null }) }));
  });
  it("refuses a wrong code, and a password where none is set", async () => {
    const t = make(partner({ otpHash: hashFormCode(SECRET, "partner:p1", "123456"), otpExpiresAt: new Date(Date.now() + 60_000) }));
    await expect(t.svc.loginById("GCS-BSA-001", { otp: "000000" })).rejects.toThrow(/not right/);
    expect(t.locks.fail).toHaveBeenCalledWith("partner-id:p1");
    await expect(make(partner()).svc.loginById("GCS-BSA-001", { password: "anything" })).rejects.toThrow(/Invalid Partner ID/);
  });
});

describe("telling a partner about their cases", () => {
  const make = (sourcingPartner: unknown) => {
    const prisma = { lead: { findUnique: jest.fn().mockResolvedValue({ leadNo: 7, name: "A Customer", loanProduct: { name: "Home Loan" }, sourcingPartner }) } };
    const handlers = new Map<string, (p: Record<string, unknown>) => unknown>();
    const alerts = { partnerCaseEmail: jest.fn().mockResolvedValue(true) };
    new PartnerMail(prisma as never, {} as never, {} as never, { on: (n: string, f: never) => handlers.set(n, f) } as never, alerts as never, { get: () => undefined } as never).onModuleInit();
    return { handlers, alerts };
  };
  it("emails the partner a case credited to them, without the customer's phone", async () => {
    const t = make({ name: "A Partner", email: "partner@example.com", code: "GCS-BSA-001", active: true });
    await t.handlers.get("PARTNER_ASSIGNED")!({ leadId: "l" });
    expect(t.alerts.partnerCaseEmail).toHaveBeenCalledWith("partner@example.com", expect.objectContaining({ rows: [["Case", "Lead #7"], ["Customer", "A Customer"], ["Loan", "Home Loan"]] }));
  });
  it("says nothing for a case with no partner, or a partner who is switched off", async () => {
    for (const p of [null, { name: "x", email: "x@example.com", code: "X-1", active: false }]) {
      const t = make(p);
      await t.handlers.get("LEAD_CREATED")!({ leadId: "l" });
      expect(t.alerts.partnerCaseEmail).not.toHaveBeenCalled();
    }
  });
});
