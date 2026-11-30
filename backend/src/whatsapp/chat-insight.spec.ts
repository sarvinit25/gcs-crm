import { chatText, parseInsight, type ChatTurn } from "./chat-insight";
import { ChatInsightService } from "./chat-insight.service";

const turns: ChatTurn[] = [
  { who: "ria", text: "About how much do you need?" },
  { who: "customer", text: "40 lakh. But what will be the processing fee?" },
  { who: "customer", text: "Another bank has offered me 8.4%" },
];
const answer = (points: unknown[], extra = {}) => JSON.stringify({ summary: "Wants a 40 lakh loan.", mood: "hesitant", mood_why: "comparing offers", points, next_step: "Call about the fee", ...extra });

describe("reading a WhatsApp chat for the team", () => {
  it("keeps points that quote the customer, and drops invented or assistant-quoted ones", () => {
    const got = parseInsight(
      answer([
        { kind: "question", text: "Asks the processing fee", quote: "what will be the processing fee" },
        { kind: "concern", text: "Comparing another offer", quote: "Another bank has offered me 8.4%" },
        { kind: "concern", text: "Made up", quote: "I am very angry" },
        { kind: "other", text: "Ria's words", quote: "how much do you need" },
        { kind: "other", text: "No quote", quote: "" },
      ]),
      turns,
    )!;
    expect(got.points.map((p) => p.text)).toEqual(["Asks the processing fee", "Comparing another offer"]);
    expect(got).toMatchObject({ mood: "hesitant", nextStep: "Call about the fee" });
  });

  it("falls back on unknown mood and kind, and refuses an unusable answer", () => {
    expect(parseInsight(answer([{ kind: "weird", text: "Fee", quote: "processing fee" }], { mood: "ecstatic" }), turns)).toMatchObject({ mood: "unclear", points: [{ kind: "other" }] });
    expect(parseInsight("sorry, I cannot", turns)).toBeNull();
    expect(parseInsight('{"points": []}', turns)).toBeNull();
    expect(parseInsight(null, turns)).toBeNull();
  });

  it("keeps the newest lines of a very long chat", () => {
    const long = Array.from({ length: 400 }, (_, i): ChatTurn => ({ who: "customer", text: `line ${i} ${"x".repeat(100)}` }));
    const text = chatText(long);
    expect(text.length).toBeLessThanOrEqual(16_000);
    expect(text).toContain("line 399 ");
    expect(text).not.toContain("line 0 ");
  });
});

describe("writing the chat note", () => {
  const settings = { get: jest.fn().mockReturnValue(true) };
  const config = { get: (k: string) => (k === "OPENAI_API_KEY" ? "test" : undefined) };
  const make = (bodies: string[]) => {
    const prisma = {
      whatsAppConversation: { findUnique: jest.fn().mockResolvedValue({ lastInboundAt: new Date("2026-11-30T05:00:00Z"), lead: null }), update: jest.fn().mockResolvedValue({}) },
      // newest first, as the database returns them
      whatsAppMessage: { findMany: jest.fn().mockResolvedValue([...bodies].reverse().map((body) => ({ direction: "IN", sender: "CUSTOMER", body }))) },
    };
    return { prisma, service: new ChatInsightService(prisma as never, settings as never, config as never, {} as never) };
  };
  afterEach(() => jest.restoreAllMocks());

  it("saves the note, and never sends an ID number out", async () => {
    const fetched = jest.spyOn(global, "fetch").mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: answer([]) } }] }) } as never);
    const { prisma, service } = make(["I need a home loan soon", "my pan is ABCDE1234F"]);
    await expect(service.write("c1", new Date())).resolves.toBe("written");
    expect(String(fetched.mock.calls[0]![1]!.body)).not.toContain("ABCDE1234F");
    expect(prisma.whatsAppConversation.update.mock.calls[0][0].data).toMatchObject({ insight: { summary: "Wants a 40 lakh loan." }, insightUpTo: new Date("2026-11-30T05:00:00Z") });
  });

  it("does not ask about a chat that only says hi", async () => {
    const fetched = jest.spyOn(global, "fetch");
    const { service } = make(["hi"]);
    await expect(service.write("c1", new Date())).resolves.toBe("too-short");
    expect(fetched).not.toHaveBeenCalled();
  });

  it("leaves the old note alone when the reading fails", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue({ ok: false, status: 500 } as never);
    const { prisma, service } = make(["I need a home loan soon please"]);
    await expect(service.write("c1", new Date())).resolves.toBe("failed");
    expect(prisma.whatsAppConversation.update).not.toHaveBeenCalled();
  });
});
