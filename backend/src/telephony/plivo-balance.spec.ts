import { PlivoClient } from "./plivo.client";

const reply = (status: number, body: unknown) => Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) } as Response);

describe("Plivo balance", () => {
  const env = { ...process.env };
  let fetchMock: jest.SpyInstance;
  beforeEach(() => {
    process.env.PLIVO_AUTH_ID = "  MAXXXXXXXXXXXXXXXXXX \n";
    process.env.PLIVO_AUTH_TOKEN = " secret-token ";
    fetchMock = jest.spyOn(globalThis, "fetch");
  });
  afterEach(() => {
    fetchMock.mockRestore();
    process.env = { ...env };
  });

  it("reads the dollars left, ignoring stray spaces in the saved login", async () => {
    fetchMock.mockReturnValue(reply(200, { cash_credits: "25.51000", account_type: "standard" }));
    const b = await new PlivoClient().balance();
    expect(b).toMatchObject({ ok: true, amount: 25.51, currency: "INR", symbol: "₹", lowBelow: 300 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://api.plivo.com/v1/Account/MAXXXXXXXXXXXXXXXXXX/");
    expect(init.headers.authorization).toBe(`Basic ${Buffer.from("MAXXXXXXXXXXXXXXXXXX:secret-token").toString("base64")}`);
  });

  it("uses dollars and a dollar low-balance line for a dollar account", async () => {
    process.env.PLIVO_CURRENCY = "usd";
    fetchMock.mockReturnValue(reply(200, { cash_credits: "7.5" }));
    expect(await new PlivoClient().balance()).toMatchObject({ ok: true, amount: 7.5, currency: "USD", symbol: "$", lowBelow: 3 });
  });

  it("says it is not connected when the login is missing", async () => {
    delete process.env.PLIVO_AUTH_TOKEN;
    const b = await new PlivoClient().balance();
    expect(b).toMatchObject({ ok: false, reason: "not_configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says when Plivo refuses the login, and when it cannot be reached", async () => {
    fetchMock.mockReturnValueOnce(reply(401, {}));
    expect(await new PlivoClient().balance()).toMatchObject({ ok: false, reason: "rejected" });
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    expect(await new PlivoClient().balance()).toMatchObject({ ok: false, reason: "unreachable" });
    fetchMock.mockReturnValueOnce(reply(500, {}));
    expect(await new PlivoClient().balance()).toMatchObject({ ok: false, reason: "error" });
  });

  it("explains a sub-account, which has no balance of its own", async () => {
    process.env.PLIVO_AUTH_ID = "SAXXXXXXXXXXXXXXXXXX";
    fetchMock.mockReturnValue(reply(200, { account_type: "standard" }));
    expect(await new PlivoClient().balance()).toMatchObject({ ok: false, reason: "sub_account" });
  });

  it("keeps a good reading for two minutes but never keeps a failure", async () => {
    const c = new PlivoClient();
    fetchMock.mockReturnValueOnce(reply(500, {}));
    expect((await c.balance()).ok).toBe(false);
    fetchMock.mockReturnValueOnce(reply(200, { cash_credits: "10" }));
    expect(await c.balance()).toMatchObject({ ok: true, amount: 10 });
    expect(await c.balance()).toMatchObject({ ok: true, amount: 10 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fetchMock.mockReturnValueOnce(reply(200, { cash_credits: "9" }));
    expect(await c.balance(true)).toMatchObject({ amount: 9 });
  });
});
