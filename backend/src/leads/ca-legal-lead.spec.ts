import { serviceFromCategories, serviceFromAnswers, serviceFromDetail, serviceList } from "./ca-legal-lead";

const list = serviceList(
  { itr: { division: "CA Services", title: "ITR Filing" }, gone: { division: "CA Services", title: "Old" } },
  { custom: [{ slug: "x", division: "Legal Services", title: "Rent Agreement" }], hidden: ["gone"] },
);

describe("CA and legal enquiries", () => {
  it("lists what the website shows", () => {
    expect(list).toEqual([{ division: "CA", title: "ITR Filing" }, { division: "Legal", title: "Rent Agreement" }]);
  });

  it("reads the call questionnaire", () => {
    expect(serviceFromAnswers({})).toBeUndefined();
    expect(serviceFromAnswers({ "2.0": "Loan", "2.0a": "ITR Filing" })).toEqual({ serviceDivision: null, serviceName: null });
    expect(serviceFromAnswers({ "2.0": "CA service", "2.0a": "ITR Filing" })).toEqual({ serviceDivision: "CA", serviceName: "ITR Filing" });
    expect(serviceFromAnswers({ "2.0": "Legal service", "2.0a": "Other", "2.0b": "Name change" })).toEqual({ serviceDivision: "Legal", serviceName: "Name change" });
  });

  it("reads a CIBIL request", () => {
    expect(serviceFromAnswers({ "2.0": "CIBIL service", "2.0a": "CIBIL advisory" })).toEqual({ serviceDivision: "CIBIL", serviceName: "CIBIL advisory" });
  });

  it("tags what WhatsApp or a call understood", () => {
    expect(serviceFromCategories(["GST & Compliance"])).toEqual({ serviceDivision: "CA", serviceName: "GST & Compliance" });
    expect(serviceFromCategories(["Redevelopment"]).serviceDivision).toBe("Legal");
    expect(serviceFromCategories(["CA & Legal"])).toEqual({ serviceDivision: "CA & Legal", serviceName: null });
  });

  it("reads a website enquiry", () => {
    expect(serviceFromDetail("Service: Rent Agreement\nMessage: hi", list)).toEqual({ serviceDivision: "Legal", serviceName: "Rent Agreement" });
    expect(serviceFromDetail("Message: hi", list)).toEqual({ serviceDivision: "CA & Legal", serviceName: null });
  });
});
