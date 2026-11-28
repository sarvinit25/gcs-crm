import { acceptReading, amountsSaid, analyseBasics, mentions, turnsOf } from "./call-analysis";
import { parseReading, readingPrompt, CallReader } from "./call-reader";
import { readCall } from "./voice-payload";

const transcript = [
  "agent: Namaste, this is Jiya from Growth Capital Services. How can I help?",
  "user: Hello, I want a home loan for around 40 lakh.",
  "agent: Which city is the property in?",
  "user: The property is in Pune, I am salaried and I need it within a month.",
].join("\n");
const turnsPayload = transcript.split("\n").map((l) => ({ role: l.startsWith("agent") ? "agent" : "user", text: l.replace(/^(agent|user): /, "") }));

describe("turnsOf / amountsSaid / mentions", () => {
  it("splits the transcript into agent and caller turns", () => {
    expect(turnsOf(transcript).map((t) => t.role)).toEqual(["agent", "caller", "agent", "caller"]);
  });
  it("finds amounts the caller said", () => {
    expect(amountsSaid("around 40 lakh and 1.5 crore")).toEqual(expect.arrayContaining([4_000_000, 15_000_000]));
  });
  it("matches a name or city loosely", () => {
    expect(mentions("the property is in Pune", "pune")).toBe(true);
    expect(mentions("the property is in Pune", "Mumbai")).toBe(false);
  });
});

describe("analyseBasics", () => {
  it("rejects the agent's own name as the lead's name", () => {
    const b = analyseBasics(readCall({ customer_name: "Jiya", transcript: turnsPayload, from: "9820592765" }));
    expect(b.name).toBeNull();
    expect(b.gaps).toContain("the caller's name");
  });
  it("flags a city that is not in the transcript", () => {
    const b = analyseBasics(readCall({ customer_name: "Ravi Kumar", city: "Nagpur", transcript: turnsPayload, from: "9820592765" }));
    expect(b.flags.join(" ")).toMatch(/city|Nagpur/i);
  });
  it("uses the one amount the caller said when the reported amount does not match", () => {
    const b = analyseBasics(readCall({ customer_name: "Ravi Kumar", loan_amount: "90 lakh", transcript: turnsPayload, from: "9820592765" }));
    expect(b.amount).toBe(4_000_000);
    expect(b.flags.length).toBeGreaterThan(0);
  });
});

describe("acceptReading", () => {
  const caller = "I want a home loan for around 40 lakh. The property is in Pune, I am salaried and I need it within a month.";
  it("keeps an answer quoted from the caller and valid for the question", () => {
    const r = acceptReading("home-loan", {}, { answers: [{ key: "applicantCategory", value: "Salaried", evidence: "I am salaried" }] }, caller);
    expect(r.accepted.map((a) => a.value)).toEqual(["Salaried"]);
  });
  it("rejects evidence the caller never said, bad options, unknown keys and 'same'", () => {
    const r = acceptReading(
      "home-loan",
      {},
      {
        answers: [
          { key: "applicantCategory", value: "NRI", evidence: "I live abroad" },
          { key: "timeline", value: "Next century", evidence: "within a month" },
          { key: "nonsense", value: "x", evidence: "within a month" },
          { key: "location", value: "same", evidence: "property is in Pune" },
        ],
      },
      caller,
    );
    expect(r.accepted).toEqual([]);
    expect(r.rejected.length).toBe(4);
  });
  it("does not touch a question that is already answered", () => {
    const r = acceptReading("home-loan", { applicantCategory: "Self-Employed" } as never, { answers: [{ key: "applicantCategory", value: "Salaried", evidence: "I am salaried" }] }, caller);
    expect(r.accepted).toEqual([]);
  });
  it("returns nothing for no reading", () => {
    expect(acceptReading("home-loan", {}, null, caller)).toEqual({ accepted: [], rejected: [] });
  });
});

describe("call reader", () => {
  it("parses JSON wrapped in thinking and code fences", () => {
    expect(parseReading('<think>hmm</think>```json\n{"name":"Ravi"}\n```')).toEqual({ name: "Ravi" });
    expect(parseReading("no json")).toBeNull();
    expect(parseReading(null)).toBeNull();
  });
  it("lists only open questions in the prompt", () => {
    const p = readingPrompt("home-loan", { applicantCategory: "Salaried" } as never);
    expect(p).toContain("timeline");
    expect(p).not.toContain("applicantCategory");
  });

  const turns = turnsOf(transcript);
  const make = (key: string | undefined, on = true) =>
    new CallReader({ get: (k: string) => (k === "SARVAM_API_KEY" ? key : undefined) } as never, { get: () => on } as never);
  afterEach(() => jest.restoreAllMocks());

  it("is off without a key or when the setting is off", () => {
    expect(make(undefined).enabled()).toBe(false);
    expect(make("k", false).enabled()).toBe(false);
    expect(make("k").enabled()).toBe(true);
  });
  it("sends a scrubbed transcript and returns the reading", async () => {
    const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: '{"city":"Pune"}' } }] }) } as never);
    const r = await make("k").read([...turns, { role: "caller", text: "my pan is ABCDE1234F" }], "home-loan", {});
    expect(r).toEqual({ city: "Pune" });
    const body = JSON.parse((fetchMock.mock.calls[0]![1] as { body: string }).body);
    expect(JSON.stringify(body.messages)).not.toContain("ABCDE1234F");
  });
  it("returns null on an API error, bad output or a thrown error", async () => {
    jest.spyOn(global, "fetch").mockResolvedValueOnce({ ok: false, status: 500 } as never);
    expect(await make("k").read(turns, "home-loan", {})).toBeNull();
    jest.spyOn(global, "fetch").mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: "sorry" } }] }) } as never);
    expect(await make("k").read(turns, "home-loan", {})).toBeNull();
    jest.spyOn(global, "fetch").mockRejectedValueOnce(new Error("down"));
    expect(await make("k").read(turns, "home-loan", {})).toBeNull();
  });
});
