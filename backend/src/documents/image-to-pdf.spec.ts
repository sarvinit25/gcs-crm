import sharp from "sharp";
import { imageToPdf } from "./image-to-pdf";

describe("a picture kept as a PDF", () => {
  it("makes a one-page PDF no larger than 2000 px", async () => {
    const png = await sharp({ create: { width: 3000, height: 2000, channels: 4, background: { r: 200, g: 200, b: 200, alpha: 1 } } }).png().toBuffer();
    const out = (await imageToPdf(png))!;
    expect(out.subarray(0, 5).toString()).toBe("%PDF-");
    expect(out.toString("latin1")).toContain("/Width 2000 /Height 1333");
  }, 30_000);
  it("gives up on something that is not a picture, so the original is kept", async () => {
    expect(await imageToPdf(Buffer.from("not a picture"))).toBeNull();
  });
});
