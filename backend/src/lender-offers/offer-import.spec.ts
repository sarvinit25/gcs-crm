import { salvageList } from "./offer-reader.service";
import { cleanDetails, cleanCards, cleanLeads, matchSegment, mergeSamePhone } from "./offer-import";

describe("offer-import cleaners", () => {
  it("keeps anyone with a name or a phone, so halves can be merged on screen", () => {
    const out = cleanLeads({ leads: [{ name: "Ravi Shah", phone: "98200 12345", amount: 500000 }, { name: "No Phone" }, { phone: "9820012345" }] });
    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({ name: "Ravi Shah", amount: 500000 });
  });
  it("reads cards, lower-cases email, skips nameless cards", () => {
    const out = cleanCards({ cards: [{ name: "Anita Rao", company: "HDFC Bank", email: "Anita@HDFC.com", phone: "9820012345 / 9820054321" }, { company: "X" }] });
    expect(out).toHaveLength(1);
    expect(out[0]!.email).toBe("anita@hdfc.com");
    expect(out[0]!.phone).toBeTruthy();
  });
  it("returns nothing for junk", () => {
    expect(cleanLeads(null)).toEqual([]);
    expect(cleanCards({ cards: "x" })).toEqual([]);
  });
});

describe("card address, branch and product", () => {
  it("keeps address, branch, branch address and product", () => {
    const [c] = cleanCards({ cards: [{ name: "Sandeep S", company: "IDFC FIRST Bank", address: "BKC, Mumbai", branch: "BKC", branchAddress: "G Block", product: "LAP" }] });
    expect(c).toMatchObject({ address: "BKC, Mumbai", branch: "BKC", branchAddress: "G Block", product: "Loan Against Property", products: ["Loan Against Property"] });
  });
  it("matches LAP to the Loan Against Property segment", () => {
    const segs = ["Business Loan", "Home Loan", "Loan Against Property"];
    expect(matchSegment("LAP", segs)).toBe("Loan Against Property");
    expect(matchSegment("Home Loan", segs)).toBe("Home Loan");
    expect(matchSegment(null, segs)).toBeNull();
  });
  it("merges the same phone on two rows into one person", () => {
    const out = mergeSamePhone([
      { name: "Vikram Kumar", phone: "9323366672", product: "POWER HOME VANILLA BRE", details: [{ label: "Application ID", value: "17000624" }] },
      { name: "Vikram Kumar", phone: "9323366672", product: "POWER HOME VANILLA BRE", details: [{ label: "Application ID", value: "17000727" }] },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]!.details).toHaveLength(2);
  });
});

describe("the three sample uploads, as the reader would return them", () => {
  it("credit memo: one person, no phone, amount and details kept", () => {
    const [p] = cleanLeads({ leads: [{ name: "ABHISHEK GIRISH INNANI", phone: "", city: "Mumbai", product: "POWER HOME VANILLA BRE", amount: 10200000, details: [{ label: "Application ID", value: "18869063" }, { label: "CIBIL score", value: "702" }, { label: "Monthly income", value: "321143" }, { label: "PAN", value: "ABCDE1234F" }] }] });
    expect(p).toMatchObject({ name: "ABHISHEK GIRISH INNANI", phone: "", amount: 10200000 });
    expect(p!.details!.map((d) => d.label)).toEqual(["Application ID", "CIBIL score", "Monthly income"]);
  });
  it("portal list: ten rows, repeated phone merged to nine", () => {
    const rows = cleanLeads({ leads: Array.from({ length: 10 }, (_, i) => ({ name: `P${i}`, phone: i >= 9 ? "9323366672" : i === 8 ? "9323366672" : `98000000${i}0`, details: [{ label: "Application ID", value: String(17000000 + i) }, { label: "Branch", value: "THANE RAC" }] })) });
    expect(rows).toHaveLength(10);
    expect(mergeSamePhone(rows)).toHaveLength(9);
  });
  it("visiting card with no company: two numbers, address, designation", () => {
    const [c] = cleanCards({ cards: [{ name: "Arun Plumber", designation: "Technician", company: null, phone: "7905068927", altPhone: "9670661420", address: "Surya Nagar, Vikhroli (West), Mumbai - 400083", city: "Mumbai" }] });
    expect(c).toMatchObject({ phone: "7905068927", altPhone: "9670661420", designation: "Technician", address: "Surya Nagar, Vikhroli (West), Mumbai - 400083" });
  });
});

describe("card products", () => {
  it("keeps every product, spells LAP out and drops repeats", () => {
    const [c] = cleanCards({ cards: [{ name: "Raj Shah", products: ["LAP", "loan against property", "Home Loan"] }] });
    expect(c.products).toEqual(["Loan Against Property", "Home Loan"]);
  });
  it("still reads a single product", () => {
    const [c] = cleanCards({ cards: [{ name: "Raj Shah", product: "LAP" }] });
    expect(c.products).toEqual(["Loan Against Property"]);
  });
});

describe("scanned list formats", () => {
  it("keeps loan account numbers but still drops bank and ID numbers", () => {
    const d = cleanDetails([{ label: "Loan A/C No", value: "PHR006302197398" }, { label: "LAN", value: "601807510473110" }, { label: "Bank account", value: "123456789012" }, { label: "PAN", value: "ABCDE1234F" }]);
    expect(d.map((x) => x.label)).toEqual(["Loan A/C No", "LAN"]);
  });
  it("uses the mobile, not the landline, and keeps the rest as alternate numbers", () => {
    const [a, b] = cleanLeads({ leads: [{ name: "Shilpa Joshi", phone: "28445242 / 9820642681" }, { name: "Harish Shetty", phone: "28122579 /8422012173 /02226464404" }] });
    expect(a.phone).toBe("9820642681");
    expect(a.details).toContainEqual({ label: "Alternate phone", value: "28445242" });
    expect(b.phone).toBe("8422012173");
  });
  it("keeps the finished rows of a cut-off answer", () => {
    const v = salvageList('{"leads":[{"name":"A"},{"name":"B"},{"name":"C","pho') as { leads: { name: string }[] };
    expect(v.leads.map((x) => x.name)).toEqual(["A", "B"]);
  });
});
