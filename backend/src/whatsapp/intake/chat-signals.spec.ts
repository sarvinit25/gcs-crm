import { ASKS_IF_BOT, CHANGES_MIND, OPT_OUT } from "./chat-signals";

describe("what a customer's words signal", () => {
  it("hears a request to stop", () => {
    for (const t of ["stop", "STOP.", "you are useless, stop messaging me", "please don't message me", "unsubscribe", "message mat karo", "मेसेज मत करो", "मेसेज करू नका"]) expect(OPT_OUT.test(t)).toBe(true);
    for (const t of ["I want to stop my old EMI", "don't know", "bus stop Andheri", "my shop is near the stop", "call me"]) expect(OPT_OUT.test(t)).toBe(false);
  });
  it("knows when they ask whether it is a person", () => {
    for (const t of ["are you a real person or bot", "are you human?", "is this a bot", "aap bot ho kya"]) expect(ASKS_IF_BOT.test(t)).toBe(true);
    expect(ASKS_IF_BOT.test("are you giving home loans")).toBe(false);
  });
  it("sees a change of mind", () => {
    expect(CHANGES_MIND.test("nahi nahi ghar kharidna nahi hai")).toBe(true);
    expect(CHANGES_MIND.test("I need a loan")).toBe(false);
  });
});

describe("not asking again what the opening answer already said", () => {
  const { constitutionSeed, loanFor, incomeTypeSeed } = jest.requireActual("./intake.engine");
  const { withoutSharedStart } = jest.requireActual("./intake.options");
  it("fills how the business is set up for a proprietor", () => {
    expect(constitutionSeed(loanFor("dlod"), "Proprietor")).toEqual({ key: "constitution", value: "Proprietorship" });
    expect(incomeTypeSeed(loanFor("dlod"), "Proprietor")?.value).toBe("Self-Employed");
    expect(constitutionSeed(loanFor("dlod"), "Salaried")).toBeNull();
  });
  it("drops the words every choice begins with", () => {
    expect(withoutSharedStart(["Drop-Line Overdraft (DOD)", "Drop-Line Overdraft Balance Transfer"])).toEqual(["DOD", "Balance Transfer"]);
    expect(withoutSharedStart(["Home Loan Balance Transfer", "Home Loan Top-Up"])).toEqual(["Balance Transfer", "Top-Up"]);
  });
});

describe("turning a loan down", () => {
  const { REJECTS_LOAN, WANTS_ANOTHER_LOAN } = jest.requireActual("./chat-signals");
  it("hears it, and a wish for a different one", () => {
    for (const t of ["i don't need home loan", "I do not want a loan like this", "not a car loan", "home loan nahi chahiye"]) expect(REJECTS_LOAN.test(t)).toBe(true);
    for (const t of ["a new loan i want", "I need another loan", "change the loan"]) expect(WANTS_ANOTHER_LOAN.test(t)).toBe(true);
  });
  it("leaves ordinary answers alone", () => {
    for (const t of ["no loan on this property", "no other loan", "I don't know", "not now", "I need a home loan"]) expect(REJECTS_LOAN.test(t) || WANTS_ANOTHER_LOAN.test(t)).toBe(false);
  });
});

describe("coming back part way through", () => {
  const { ONLY_GREETING, welcomeBack } = jest.requireActual("./chat-signals");
  it("knows a bare greeting from a message that says something", () => {
    for (const t of ["hi", "Hello!", "namaste", "good morning sir", "नमस्ते"]) expect(ONLY_GREETING.test(t)).toBe(true);
    for (const t of ["hi i need a car loan", "hello what is the rate", "Thane"]) expect(ONLY_GREETING.test(t)).toBe(false);
  });
  it("offers to continue, start a new loan or reach the team", () => {
    const r = welcomeBack("Home Loan", "en");
    expect(r.text).toContain("Home Loan");
    expect(r.options.buttons.map((b: { id: string }) => b.id)).toEqual(["back:continue", "back:new", "back:team"]);
    expect(r.options.buttons.every((b: { title: string }) => b.title.length <= 20)).toBe(true);
  });
});
