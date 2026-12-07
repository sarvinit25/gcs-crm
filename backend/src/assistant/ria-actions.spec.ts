import { checkProposal, openProposal, sealProposal } from "./ria-actions";

describe("Ria proposals", () => {
  it("only lets allowed, valid lead fields through", async () => {
    const ok = await checkProposal("update_lead", { city: "Pune", amount: 500000, pan: "ABCDE1234F", passwordHash: "x" });
    expect(ok.error).toBeUndefined();
    expect(ok.data).toEqual({ city: "Pune", amount: 500000 });
    expect((await checkProposal("update_lead", { pan: "ABCDE1234F" })).error).toBeTruthy();
    expect((await checkProposal("update_lead", { phone: "12345" })).error).toBeTruthy();
    expect((await checkProposal("update_lead", { status: "BOGUS" })).error).toBeTruthy();
  });

  it("checks a new lead and a follow-up note", async () => {
    expect((await checkProposal("create_lead", { name: "Ravi Shah", phone: "9820012345" })).error).toBeUndefined();
    expect((await checkProposal("create_lead", { name: "Ravi Shah" })).error).toBeTruthy();
    expect((await checkProposal("add_follow_up", { note: "Call back Monday" })).error).toBeUndefined();
    expect((await checkProposal("add_follow_up", { note: "" })).error).toBeTruthy();
  });

  it("limits application edits", async () => {
    const ok = await checkProposal("update_application", { status: "UNDER_REVIEW", bankReferenceNo: "B123", ownerId: "x", loginFees: 5 });
    expect(ok.error).toBeUndefined();
    expect(ok.data).toEqual({ status: "UNDER_REVIEW", bankReferenceNo: "B123" });
    expect((await checkProposal("update_application", { status: "DISBURSED" })).error).toBeTruthy();
    expect((await checkProposal("update_application", { status: "NOPE" })).error).toBeTruthy();
    expect((await checkProposal("update_application", { ownerId: "x" })).error).toBeTruthy();
  });

  it("seals tokens that cannot be altered or used late", () => {
    const t = sealProposal("secret", { uid: "u1", kind: "update_lead", leadId: "l1", data: { city: "Pune" } }, 1000);
    expect(openProposal("secret", t, 2000)?.data).toEqual({ city: "Pune" });
    expect(openProposal("other", t, 2000)).toBeNull();
    expect(openProposal("secret", t.replace(/^./, (c) => (c === "e" ? "f" : "e")), 2000)).toBeNull();
    expect(openProposal("secret", t, 1000 + 11 * 60_000)).toBeNull();
  });
});
