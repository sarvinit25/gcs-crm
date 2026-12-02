import { appVariables, contactStatus, screenNumbers } from "./outbound-screen";
import { OutboundService } from "./outbound.service";
import { readCall } from "../voice-payload";

describe("screening a list of numbers", () => {
  const rows = [
    { name: "Ravi", phone: "98205 92765" },
    { name: "Ravi again", phone: "+91 9820592765" },
    { name: "Asha", phone: "12345" },
    { name: "Imran", phone: "9876543210" },
    { name: "Sneha", phone: "9123456780" },
  ];
  it("marks each number ready, invalid, a repeat, on the do-not-call list, or still waiting from an earlier list", () => {
    const r = screenNumbers(rows, new Set(["9876543210"]), new Set(["9123456780"]));
    expect(r.map((x) => x.verdict)).toEqual(["READY", "DUPLICATE", "INVALID", "DO_NOT_CALL", "RECENT"]);
    expect(r[0]!.digits).toBe("9820592765");
  });
  it("sends only the details the agent was set up with, and only where there is a value", () => {
    expect(appVariables({ name: " Ravi ", city: "Pune", product: "Home loan", amount: 4000000 }, ["customer_name", "city"])).toEqual({ customer_name: "Ravi", city: "Pune" });
    expect(appVariables({ name: "Ravi", city: "", product: null, amount: null }, ["customer_name", "city", "loan_interest", "loan_amount"])).toEqual({ customer_name: "Ravi" });
  });
  it("reads what the dialler reported as the contact's status", () => {
    expect(contactStatus("connected", true)).toBe("CONNECTED");
    expect(contactStatus("no_answer", false)).toBe("NO_ANSWER");
    expect(contactStatus("busy", false)).toBe("BUSY");
    expect(contactStatus("failed", false)).toBe("FAILED");
    expect(contactStatus(null, true)).toBe("CONNECTED");
  });
});

describe("a call we placed", () => {
  it("carries the contact id the dialler was given back to us, and what it reported", () => {
    const c = readCall({ user_phone_number: "+919820592765", user_identifier: "ck123", connectivity_status: "no_answer", duration: 0 });
    expect(c.outboundId).toBe("ck123");
    expect(c.connectivity).toBe("no_answer");
  });
});

function build(opts: { configured?: boolean } = {}) {
  const created: { id: string; phone: string; status: string }[] = [];
  const prisma = {
    doNotCall: { findMany: jest.fn().mockResolvedValue([{ phone: "9876543210" }]), upsert: jest.fn() },
    outboundContact: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(async ({ data }: { data: { phone: string } }) => { const c = { id: `C${created.length}`, status: "QUEUED", amount: null, name: null, city: null, loanInterest: null, ...data }; created.push(c); return c; }),
      updateMany: jest.fn(),
      findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn(),
    },
    outboundBatch: { create: jest.fn().mockResolvedValue({ id: "B1", name: "Nov list" }), update: jest.fn(), findUnique: jest.fn().mockResolvedValue({ id: "B1" }), delete: jest.fn() },
    lead: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const campaign = {
    settings: () => (opts.configured === false ? null : { apiKey: "k" }),
    variables: () => ["customer_name", "city"],
    stream: jest.fn().mockResolvedValue({ cohortId: "COH1", status: "processing", valid: 2, rejected: 0 }),
  };
  return { svc: new OutboundService(prisma as never, campaign as never), prisma, campaign, created };
}

describe("sending a list to the dialler", () => {
  const rows = [{ name: "Ravi", phone: "9820592765", city: "Pune" }, { name: "Imran", phone: "9876543210" }, { name: "Asha", phone: "12345" }, { name: "Sneha", phone: "9123456780" }];
  it("sends only the numbers that pass, each with its contact id and details", async () => {
    const { svc, campaign } = build();
    const r = await svc.launch("Nov list", rows, "U1", true);
    expect(r).toMatchObject({ queued: 2, sent: 2, problem: null });
    const users = campaign.stream.mock.calls[0]![1] as { user_phone_number: string; user_identifier: string; app_variables: Record<string, string> }[];
    expect(users.map((u) => u.user_phone_number)).toEqual(["+919820592765", "+919123456780"]);
    expect(users[0]).toMatchObject({ user_identifier: "C0", app_variables: { customer_name: "Ravi", city: "Pune" } });
  });
  it("refuses without the sender's confirmation, or before the campaign is set up", async () => {
    await expect(build().svc.launch("x", rows, "U1", false)).rejects.toThrow(/Confirm/);
    await expect(build({ configured: false }).svc.launch("x", rows, "U1", true)).rejects.toThrow(/not set up/);
  });
  it("keeps the batch and says so when the dialler refuses it", async () => {
    const { svc, campaign, prisma } = build();
    campaign.stream.mockRejectedValue(new Error("Sarvam refused the list (400): bad"));
    const r = await svc.launch("x", rows, "U1", true);
    expect(r.sent).toBe(0);
    expect(r.problem).toMatch(/refused/);
    expect(prisma.outboundContact.updateMany).toHaveBeenCalledWith({ where: { id: { in: ["C0", "C1"] } }, data: { status: "REJECTED" } });
  });
  it("never calls anyone who is on the do-not-call list, even if the page said they were fine", async () => {
    const { svc, campaign } = build();
    await svc.launch("x", [{ name: "Imran", phone: "9876543210" }], "U1", true).catch(() => undefined);
    expect(campaign.stream).not.toHaveBeenCalled();
  });
  it("notes a call result on its contact, and never throws", async () => {
    const { svc, prisma } = build();
    prisma.outboundContact.findUnique.mockResolvedValue({ id: "C0", attempts: 1 });
    await svc.recordResult({ contactId: "C0", phone: null, connectivity: "connected", connected: true, callId: "call1", leadId: "L1" });
    expect(prisma.outboundContact.update).toHaveBeenCalledWith({ where: { id: "C0" }, data: expect.objectContaining({ status: "CONNECTED", attempts: 2, callId: "call1", leadId: "L1" }) });
    prisma.outboundContact.findUnique.mockRejectedValue(new Error("db down"));
    await expect(svc.recordResult({ contactId: "C0", phone: null, connectivity: null, connected: false, callId: null, leadId: null })).resolves.toBeUndefined();
  });
});

import { SarvamCampaign } from "./sarvam-campaign";

describe("streaming to Sarvam", () => {
  const config = (extra: Record<string, string> = {}) =>
    ({ get: (k: string) => ({ SARVAM_API_KEY: "k", SARVAM_ORG_ID: "o", SARVAM_WORKSPACE_ID: "w", SARVAM_CAMPAIGN_ID: "c", ...extra })[k] }) as never;
  const user = { user_phone_number: "+918928218139", user_identifier: "C0", app_variables: { customer_name: "Ravi", loan_amount: "2500000" } };
  const reply = (status: number, body: unknown) => ({ ok: status < 300, status, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) }) as Response;
  afterEach(() => jest.restoreAllMocks());

  it("sends only the three details the agent has by default", () => {
    expect(new SarvamCampaign(config()).variables()).toEqual(["customer_name", "city", "loan_interest"]);
    expect(new SarvamCampaign(config({ SARVAM_OUTBOUND_VARIABLES: "customer_name, city, loan_amount" })).variables()).toEqual(["customer_name", "city", "loan_amount"]);
  });
  it("says in words what Sarvam objected to", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(reply(422, { detail: [{ loc: ["body", "users", 0, "app_variables"], msg: "unknown variable loan_amount" }] }));
    await expect(new SarvamCampaign(config()).stream("x", [{ ...user, app_variables: undefined }])).rejects.toThrow(/422.*unknown variable loan_amount.*app_variables/);
  });
  it("tries again with the numbers alone when the details are refused, and says so", async () => {
    const fetchMock = jest.spyOn(global, "fetch").mockResolvedValueOnce(reply(422, "bad variables")).mockResolvedValueOnce(reply(200, { cohort_id: "COH1", status: "processing" }));
    const r = await new SarvamCampaign(config()).stream("x", [user]);
    expect(r).toMatchObject({ cohortId: "COH1", withoutDetails: true });
    const second = JSON.parse((fetchMock.mock.calls[1]![1] as { body: string }).body) as { users: Record<string, unknown>[] };
    expect(second.users[0]).toEqual({ user_phone_number: "+918928218139", user_identifier: "C0" });
  });
  it("gives up with both reasons when the numbers alone are refused too", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(reply(422, "bad everything"));
    await expect(new SarvamCampaign(config()).stream("x", [user])).rejects.toThrow(/422.*bad everything.*again without details/);
  });
  it("sends the details when Sarvam takes them, with no second try", async () => {
    const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(reply(200, { cohort_id: "COH2" }));
    const r = await new SarvamCampaign(config()).stream("x", [user]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(r.withoutDetails).toBeUndefined();
  });
});


describe("numbers that were called before, typing numbers in, and deleting a list", () => {
  it("only a number still waiting to be called blocks a new list: one already called, answered or not, is free again", async () => {
    const { svc, prisma } = build();
    await svc.previewRows([{ name: "A", phone: "9820592765" }]);
    expect(prisma.outboundContact.findMany).toHaveBeenCalledWith({ where: { status: { in: ["QUEUED", "SENT"] } }, select: { phone: true } });
  });
  it("calls a number again once its earlier call is over", async () => {
    const { svc, campaign } = build();
    const r = await svc.launch("again", [{ name: "Ravi", phone: "9820592765" }], "U1", true);
    expect(r.sent).toBe(1);
    expect(campaign.stream).toHaveBeenCalled();
  });
  it("holds back a number that is still waiting in an earlier list", async () => {
    const { svc, prisma } = build();
    prisma.outboundContact.findMany.mockResolvedValue([{ phone: "9820592765" }]);
    const r = await svc.previewRows([{ name: "Ravi", phone: "9820592765" }, { name: "Asha", phone: "9123456780" }]);
    expect(r.rows.map((x) => x.verdict)).toEqual(["RECENT", "READY"]);
    expect(r.recent).toBe(1);
  });
  it("checks numbers typed in the same way as a file", async () => {
    const { svc } = build();
    const r = await svc.previewRows([{ phone: "98205 92765" }, { phone: "123" }, { phone: "9876543210" }]);
    expect(r.rows.map((x) => x.verdict)).toEqual(["READY", "INVALID", "DO_NOT_CALL"]);
  });
  it("deletes a list and its numbers", async () => {
    const { svc, prisma } = build();
    expect(await svc.deleteBatch("B1")).toEqual({ ok: true });
    expect(prisma.outboundBatch.delete).toHaveBeenCalledWith({ where: { id: "B1" } });
  });
  it("says so when the list is already gone", async () => {
    const { svc, prisma } = build();
    prisma.outboundBatch.findUnique.mockResolvedValue(null);
    await expect(svc.deleteBatch("nope")).rejects.toThrow(/already gone/);
  });
});
