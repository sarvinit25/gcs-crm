import "reflect-metadata";
import { validateSync } from "class-validator";
import { plainToInstance } from "class-transformer";
import { TemplateDto } from "./customer-sheet.module";
describe("a saved list", () => {
  it("takes known details and own columns only", () => {
    const ok = (fields: string[]) => validateSync(plainToInstance(TemplateDto, { name: "HDFC", fields })).length === 0;
    expect(ok(["name", "loan.rate", "loan.lender", "custom:Foreclosure charges"])).toBe(true);
    expect(ok(["loanXrate"])).toBe(false);
    expect(ok(["custom:a,b"])).toBe(false);
  });
});
