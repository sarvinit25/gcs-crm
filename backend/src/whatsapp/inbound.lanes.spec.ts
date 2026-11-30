import { InboundService } from "./inbound.service";
import { amountLine, LEAVE_IT } from "./intake/intake.service";
import { rangeOf } from "./intake/intake.options";

const msg = (from: string, id: string) => ({ entry: [{ changes: [{ value: { messages: [{ id, from }] } }] }] });

describe("one customer's messages are handled one after another", () => {
  function build() {
    const order: string[] = [];
    const svc = Object.create(InboundService.prototype) as unknown as { accept: (p: unknown) => void } & Record<string, unknown>;
    Object.assign(svc, { pending: new Set(), lanes: new Map(), log: { error: jest.fn() } });
    svc["process"] = async (p: ReturnType<typeof msg>) => {
      const id = p.entry[0]!.changes[0]!.value.messages[0]!.id;
      order.push(`start ${id}`);
      await new Promise((r) => setTimeout(r, id.startsWith("slow") ? 40 : 5));
      order.push(`end ${id}`);
    };
    return { svc, order };
  }
  it("does not start the second message until the first is finished", async () => {
    const { svc, order } = build();
    svc.accept(msg("9820592765", "slow1"));
    svc.accept(msg("9820592765", "fast2"));
    await Promise.all([...(svc["pending"] as Set<Promise<void>>)]);
    expect(order).toEqual(["start slow1", "end slow1", "start fast2", "end fast2"]);
  });
  it("lets different customers go at the same time", async () => {
    const { svc, order } = build();
    svc.accept(msg("9820592765", "slow1"));
    svc.accept(msg("9123456780", "fast2"));
    await Promise.all([...(svc["pending"] as Set<Promise<void>>)]);
    expect(order.indexOf("start fast2")).toBeLessThan(order.indexOf("end slow1"));
  });
  it("keeps going after one message fails", async () => {
    const { svc, order } = build();
    let first = true;
    const real = svc["process"] as (p: unknown) => Promise<void>;
    svc["process"] = async (p: unknown) => { if (first) { first = false; throw new Error("boom"); } return real(p); };
    svc.accept(msg("9820592765", "a"));
    svc.accept(msg("9820592765", "b"));
    await Promise.all([...(svc["pending"] as Set<Promise<void>>)]);
    expect(order).toEqual(["start b", "end b"]);
  });
});

describe("the amount in the summary", () => {
  it("shows the exact amount, not a range chosen earlier", () => {
    expect(amountLine(8_600_000, "₹1 – 5 crore")).toBe("amount: ₹86,00,000");
  });
  it("shows the range when the amount came from tapping it", () => {
    expect(amountLine(7_500_000, "₹50 lakh – 1 crore")).toBe("amount wanted (the range chosen): ₹50 lakh – 1 crore");
    expect(amountLine(null, "₹5 – 10 lakh")).toContain("₹5 – 10 lakh");
    expect(amountLine(null, null)).toBeNull();
  });
  it("knows which range an amount is in", () => {
    expect(rangeOf(8_600_000)).toBe("₹50 lakh – 1 crore");
    expect(rangeOf(17_000_000)).toBe("₹1 – 5 crore");
    expect(rangeOf(900_000)).toBe("₹5 – 10 lakh");
    expect(rangeOf(90_000_000)).toBe("Above ₹5 crore");
  });
});

describe("leaving a question for later", () => {
  it.each(["Leave it", "Leave it I will do with letter you are asking too much queries", "I don't want to disclose", "I will share later", "not now", "skip this", "baad me bataunga"])("%s", (t) => expect(LEAVE_IT.test(t)).toBe(true));
  it.each(["13 %", "Leave a note for my wife", "I live in Mumbai", "yes"])("does not catch %s", (t) => expect(LEAVE_IT.test(t)).toBe(false));
});

describe("one reply per customer message", () => {
  const check = (found: unknown) => {
    const findFirst = jest.fn(async () => found);
    const svc = new InboundService({ whatsAppMessage: { findFirst } } as never, ...(Array(11).fill({}) as [never, never, never, never, never, never, never, never, never, never, never]));
    return { run: () => (svc as unknown as { repliedSince: (c: string, d: Date) => Promise<boolean> }).repliedSince("c1", new Date("2026-11-29T10:00:00Z")), findFirst };
  };
  it("says so when the bot has already replied since this message started", async () => {
    const { run, findFirst } = check({ id: "m1" });
    expect(await run()).toBe(true);
    expect(findFirst).toHaveBeenCalledWith({ where: { conversationId: "c1", sender: "BOT", createdAt: { gt: new Date("2026-11-29T10:00:00Z") } }, select: { id: true } });
  });
  it("lets the reply go when nothing was sent meanwhile", async () => {
    expect(await check(null).run()).toBe(false);
  });
});
