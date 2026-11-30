import { BorrowerAuthService } from "./borrower-auth.service";
import { maskedEmail, parseGcsId, tidyGcsId } from "./borrower-access";
import { hashFormCode } from "../customer-form/form-token";

describe("how a customer names their file", () => {
  it("takes the application number or the lead number", () => {
    expect(parseGcsId("gcs 2026 0021")).toEqual({ seq: 21 });
    expect(parseGcsId("GCS-0021")).toEqual({ seq: 21 });
    expect(parseGcsId("#70")).toEqual({ leadNo: 70 });
    expect(tidyGcsId(" gcs-2026-0021 ")).toBe("GCS-2026-0021");
    for (const bad of ["", "hello", "GCS", "QW78KB4H", "1; drop"]) expect(parseGcsId(bad)).toBeNull();
  });
  it("shows only part of the email", () => {
    expect(maskedEmail("rakesh@gmail.com")).toBe("ra***@gmail.com");
    expect(maskedEmail("ab@x.in")).toBe("a***@x.in");
  });
});

const SECRET = "s".repeat(40);
const file = (over: Record<string, unknown> = {}) => ({ id: "app1", seq: 21, createdAt: new Date("2026-11-30T00:00:00Z"), archivedAt: null, portalAccessCode: "QW78KB4H", portalTokenVersion: 0, portalOtpHash: null as string | null, portalOtpExpiresAt: null as Date | null, portalOtpAttempts: 0, portalOtpSentAt: null as Date | null, applicants: [{ email: "rakesh@gmail.com" }], lead: null, ...over });

function make(app: ReturnType<typeof file> | null) {
  const prisma = {
    application: { findUnique: jest.fn().mockResolvedValue(app), update: jest.fn().mockResolvedValue({}) },
    lead: { findUnique: jest.fn().mockResolvedValue(null) },
  };
  const jwt = { signAsync: jest.fn().mockResolvedValue("token") };
  const locks = { assertOpen: jest.fn(), fail: jest.fn(), clear: jest.fn() };
  const settings = { applicationNo: () => "GCS-2026-0021", get: () => 8 };
  const alerts = { trackingCodeEmail: jest.fn().mockResolvedValue(true) };
  const svc = new BorrowerAuthService(prisma as never, jwt as never, { record: jest.fn() } as never, settings as never, locks as never, alerts as never, { getOrThrow: () => SECRET } as never);
  return { svc, prisma, locks, alerts };
}

describe("signing in to track a file", () => {
  it("shows the masked email, and nothing for an ID that is not on file or does not match in full", async () => {
    await expect(make(file()).svc.start("GCS-2026-0021")).resolves.toEqual({ emailHint: "ra***@gmail.com" });
    await expect(make(file()).svc.start("ABC-2026-0021")).resolves.toEqual({ emailHint: null });
    await expect(make(null).svc.start("GCS-2026-0099")).resolves.toEqual({ emailHint: null });
    await expect(make(file({ archivedAt: new Date() })).svc.start("GCS-2026-0021")).resolves.toEqual({ emailHint: null });
  });

  it("opens with the right access code only", async () => {
    const good = make(file());
    await expect(good.svc.login("GCS-2026-0021", { accessCode: "qw78 kb4h" })).resolves.toMatchObject({ accessToken: "token" });
    const bad = make(file());
    await expect(bad.svc.login("GCS-2026-0021", { accessCode: "WRONG123" })).rejects.toThrow(/Invalid GCS ID/);
    expect(bad.locks.fail).toHaveBeenCalledWith("borrower:app1");
    await expect(make(file()).svc.login("GCS-2026-0021", {})).rejects.toThrow(/Invalid GCS ID/);
  });

  it("emails a code to the address on file, and not again within a minute", async () => {
    const t = make(file());
    await t.svc.sendCode("GCS-2026-0021");
    expect(t.alerts.trackingCodeEmail).toHaveBeenCalledWith("rakesh@gmail.com", expect.stringMatching(/^\d{6}$/), 10);
    await expect(make(file({ portalOtpSentAt: new Date() })).svc.sendCode("GCS-2026-0021")).rejects.toThrow(/moment ago/);
    await expect(make(file({ applicants: [{ email: null }] })).svc.sendCode("GCS-2026-0021")).rejects.toThrow(/could not send/);
  });

  it("takes the emailed code once, while it is fresh and not guessed too often", async () => {
    const hash = hashFormCode(SECRET, "track:app1", "123456");
    const live = { portalOtpHash: hash, portalOtpExpiresAt: new Date(Date.now() + 60_000) };
    const t = make(file(live));
    await expect(t.svc.login("GCS-2026-0021", { otp: "123456" })).resolves.toMatchObject({ accessToken: "token" });
    expect(t.prisma.application.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ portalOtpHash: null }) }));
    const wrong = make(file(live));
    await expect(wrong.svc.login("GCS-2026-0021", { otp: "000000" })).rejects.toThrow(/not right/);
    expect(wrong.prisma.application.update).toHaveBeenCalledWith(expect.objectContaining({ data: { portalOtpAttempts: { increment: 1 } } }));
    await expect(make(file({ ...live, portalOtpAttempts: 5 })).svc.login("GCS-2026-0021", { otp: "123456" })).rejects.toThrow();
    await expect(make(file({ ...live, portalOtpExpiresAt: new Date(Date.now() - 1) })).svc.login("GCS-2026-0021", { otp: "123456" })).rejects.toThrow();
  });
});
