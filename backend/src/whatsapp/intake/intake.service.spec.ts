import { scrub } from "./intake.service";

describe("scrub", () => {
  it("hides numbers a customer should never send, before anything goes to the AI", () => {
    expect(scrub("my pan is ABCDE1234F ok")).toBe("my pan is [PAN removed] ok");
    expect(scrub("aadhaar 1234 5678 9012")).toBe("aadhaar [ID number removed]");
    expect(scrub("otp is 482913")).toContain("[otp removed]");
    expect(scrub("my account number is 12345678901")).toBe("my [account number removed]");
    expect(scrub("card 4111111111111111")).not.toMatch(/4111/);
    expect(scrub("4111111111111111")).toBe("[number removed]");
  });
  it("leaves ordinary figures alone, such as an amount or a mobile number", () => {
    expect(scrub("I need 4000000 rupees for 15 years")).toBe("I need 4000000 rupees for 15 years");
    expect(scrub("I need 100000000 rupees")).toBe("I need 100000000 rupees");
    expect(scrub("my phone is 9820011177")).toBe("my phone is 9820011177");
  });
});

describe("stopping and resuming the questions", () => {
  const { STOP_ASKING, RESUME_ASKING } = jest.requireActual("./intake.service");
  it("hears that the customer is done with questions", () => {
    for (const t of ["I'll say other things later on call", "baaki call pe bata dunga", "no more questions please", "stop asking", "that's all", "कॉल पर बताऊंगा"]) expect(STOP_ASKING.test(t)).toBe(true);
  });
  it("does not mistake an ordinary answer for it", () => {
    for (const t of ["Mumbai", "salaried", "I need it later this year", "20 lakh", "within a month", "hi"]) expect(STOP_ASKING.test(t)).toBe(false);
  });
  it("only a clear yes brings the questions back, not a hello", () => {
    for (const t of ["continue", "yes", "haan chalo", "go ahead"]) expect(RESUME_ASKING.test(t)).toBe(true);
    for (const t of ["hi", "hello", "what is the rate", "ok thanks"]) expect(RESUME_ASKING.test(t)).toBe(false);
  });
});

describe("a change typed in the middle of the questions", () => {
  const { IntakeService } = jest.requireActual("./intake.service");
  const chat = (said: string, shown = "Other regular monthly income?") => {
    const updates: { data: Record<string, unknown> }[] = [];
    const answers: unknown[] = [];
    const prisma = {
      lead: { findUnique: async () => ({ name: "Test", city: "Pune", amount: 5000000, loanProduct: { slug: "balance-transfer", name: "Balance Transfer" }, answers: [] }), update: async (a: { data: Record<string, unknown> }) => { updates.push(a); return {}; } },
      loanProduct: { findUnique: async () => ({ id: "p" }) },
      leadAnswer: { upsert: async (a: unknown) => { answers.push(a); return {}; }, findUnique: async () => ({ value: "x" }) },
      whatsAppConversation: { update: async () => ({}) },
      whatsAppMessage: { findMany: async () => [{ direction: "IN", type: "text", body: said }, { direction: "OUT", type: "text", body: shown }], findFirst: async () => ({ body: said }) },
    };
    (global as { fetch: unknown }).fetch = jest.fn(async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ body: "Noted.", option_titles: [], menu_label: "Choose" }) } }] }) }));
    const svc = new IntakeService(prisma as never, { get: () => "x" } as never, { get: () => "key" } as never);
    return { svc, updates, answers, send: (id?: string) => svc.reply({ id: "c", leadId: "l", name: "Test" }, id) };
  };

  it("changes the amount when told to", async () => {
    const c = chat("make the amount 70 lakh");
    await c.send();
    expect(c.updates.map((u) => u.data.amount)).toContain(7000000);
  });
  it("asks before changing the city on a passing mention, and changes it on yes", async () => {
    const ask = chat("i am in Nashik");
    const reply = await ask.send();
    expect(reply.text).toBe("Shall I change your city from Pune to Nashik?");
    expect(ask.updates.some((u) => u.data.city)).toBe(false);
    for (const [said, id] of [["i am in Nashik", "city:set:Nashik"], ["yes", undefined]] as const) {
      const yes = chat(said, "Shall I change your city from Pune to Nashik?");
      await yes.send(id);
      expect(yes.updates.map((u) => u.data.city)).toContain("Nashik");
    }
  });
});
