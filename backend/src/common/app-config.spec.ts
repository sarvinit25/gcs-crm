import { Body, Controller, Post, Put } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { AddressInfo } from "node:net";
import { configureApp } from "./app-config";

@Controller()
class EchoController {
  @Post("echo")
  echo(@Body() body: { url?: string }) {
    return { got: body?.url ?? null };
  }

  @Put("dsa-partners/sheets/one")
  sheet(@Body() body: { url?: string }) {
    return { got: body?.url?.length ?? null };
  }
}

describe("app settings", () => {
  it("still reads JSON on every route, and a large payout sheet on its own route", async () => {
    const module = await Test.createTestingModule({ controllers: [EchoController] }).compile();
    const app = module.createNestApplication({ rawBody: true });
    configureApp(app, "/crm/api");
    await app.listen(0);
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/crm/api`;
    const send = async (path: string, method: string, url: string) =>
      (await fetch(base + path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) })).json();
    expect(await send("/echo", "POST", "hello")).toEqual({ got: "hello" });
    expect(await send("/dsa-partners/sheets/one", "PUT", "x".repeat(4000))).toEqual({ got: 4000 });
    await app.close();
  });
});
