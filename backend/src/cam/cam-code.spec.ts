import { CamService } from "./cam.service";

const token = "a".repeat(43);
const make = (email: string | null) => {
  const c = { id: "c1", leadId: "l1", data: {}, tokenHash: "h", tokenExpiresAt: new Date(Date.now() + 86_400_000), tokenRevokedAt: null, customerSubmittedAt: null, customerOpenedAt: null, otpHash: null as string | null, otpExpiresAt: null as Date | null, otpAttempts: 0, otpSentAt: null as Date | null, lead: { id: "l1", name: "Asha Rao", phone: "9000000001", email, answers: [], loanProduct: null } };
  const prisma = { camCase: { findUnique: async () => c, update: async ({ data }: { data: Record<string, unknown> }) => Object.assign(c, typeof data.otpAttempts === "object" ? { otpAttempts: c.otpAttempts + 1 } : data) } };
  const sent: string[] = [];
  const alerts = { formCodeEmail: async (_to: string, code: string) => (sent.push(code), true) };
  const svc = new CamService(prisma as never, {} as never, { get: () => "GCS" } as never, {} as never, undefined, alerts as never, { getOrThrow: () => "secret" } as never);
  return { svc, sent };
};

describe("the code on a customer's CAM link", () => {
  it("keeps the form shut until the emailed code is entered", async () => {
    const { svc, sent } = make("asha@example.com");
    expect((await svc.viewPublic(token)).state).toBe("code");
    await expect(svc.savePublic(token, {})).rejects.toThrow("confirm your email");
    await svc.sendCode(token, "someone@else.com");
    expect(sent).toHaveLength(0);
    await svc.sendCode(token, "Asha@Example.com");
    await expect(svc.verifyCode(token, "asha@example.com", "000000")).rejects.toThrow("not right");
    const { session } = await svc.verifyCode(token, "asha@example.com", sent[0]!);
    expect((await svc.viewPublic(token, session)).state).toBe("open");
  });
  it("opens without one when no email is on file", async () => {
    expect((await make(null).svc.viewPublic(token)).state).toBe("open");
  });
});
