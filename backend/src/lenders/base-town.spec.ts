import { baseTown } from "./lender-contacts.service";

describe("baseTown", () => {
  it.each([
    ["Mumbai - Bandra", "Mumbai"], ["Mumbai-Andheri", "Mumbai"], ["Surat-3", "Surat"], ["Agra 2", "Agra"],
    ["Mumbai Head Office", "Mumbai"], ["Mumbai/Navi Mumbai", "Mumbai"], ["Navi Mumbai - Vashi", "Navi Mumbai"], ["Nagpur", "Nagpur"],
  ])("%s → %s", (a, b) => expect(baseTown(a)).toBe(b));
});
