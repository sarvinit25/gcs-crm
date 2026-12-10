import ExcelJS from "exceljs";
import { cleanCity, pickNumbers, readCityRows, scanCityFile } from "./city-import";

async function book() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Mumbai Companies ");
  ws.addRow(["Id", "Company Name", "Add", "City", "Pin Code", "Phone1", "Phone2", "Mobile1", "Mobile2", "Email1", "Business Type"]);
  ws.addRow([1, "OM Electronic", "Vashi", "Navimumbai", 400703, "22-23000509", null, 9324236537, null, "info@om.in", "Electronics"]);
  ws.addRow([2, "Meditek", "Ambernath", " Thane ", null, "251-2620758", null, "9822092808\n", 9820855328, null, null]);
  ws.addRow([3, "No Mobile Co", "x", "Thane", null, "22 2222 2222", null, null, null, null, null]);
  ws.addRow([4, "Pune Co", "x", "PUNE", null, null, null, 9000000001, null, null, null]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe("city import", () => {
  it("merges spellings of a city", () => {
    expect(cleanCity(" Navimumbai ")).toBe("Navi Mumbai");
    expect(cleanCity("MUMBAI")).toBe("Mumbai");
  });
  it("takes the mobile, keeps the landline as a spare", () => {
    expect(pickNumbers(["9822092808\n", 9820855328, "251-2620758"])).toEqual({ mobile: "9822092808", spare: ["9820855328", "2512620758"] });
  });
  it("lists cities with their counts, and says how many have a mobile", async () => {
    const [s] = await scanCityFile(await book());
    expect(s.name).toBe("Mumbai Companies ");
    expect(s.rows).toBe(4);
    expect(s.usable).toBe(3);
    expect(s.cities.find((c) => c.city === "Thane")).toEqual({ city: "Thane", rows: 2, usable: 1 });
  });
  it("reads only the chosen cities that have a mobile", async () => {
    const { rows, noMobile } = await readCityRows(await book(), "Mumbai Companies ", ["Thane", "Navi Mumbai"]);
    expect(rows.map((r) => r.name)).toEqual(["OM Electronic", "Meditek"]);
    expect(noMobile).toBe(1);
    expect(rows[1]!.notes).toContain("Other numbers: 9820855328");
    expect(rows[0]!.notes).toContain("Business type: Electronics");
  });
});
