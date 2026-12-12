import { ONLY_GREETING } from "./chat-signals";
import { bestNeed } from "./intake.need";
import { DIRECT_QUESTION } from "./intake.service";

describe("the website's ready-typed hello and a customer's own question", () => {
  it("treats the website button's message as a hello", () => {
    expect(ONLY_GREETING.test("Hi Growth Capital Services, I'd like to know more about your loan options.")).toBe(true);
    expect(ONLY_GREETING.test("Hi, I need a home loan of 40 lakh")).toBe(false);
  });
  it("sees a question put without a question mark", () => {
    expect(DIRECT_QUESTION.test("Is there any private funding")).toBe(true);
    expect(DIRECT_QUESTION.test("500000")).toBe(false);
  });
});

describe("a question naming another of our loans", () => {
  it("is recognised as private funding", () => {
    expect(bestNeed("Is there any private funding")).toBe("private-funding");
  });
});

describe("a question about the company", () => {
  it("is picked up", () => {
    for (const q of ["Where is your office", "What services do you offer", "Tell me about your company"]) expect(DIRECT_QUESTION.test(q)).toBe(true);
    expect(DIRECT_QUESTION.test("Ghatkopar")).toBe(false);
  });
});
