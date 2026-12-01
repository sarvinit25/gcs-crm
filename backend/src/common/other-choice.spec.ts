import { cleanSectionPatch, visible, SECTIONS } from "../cam/cam-schema";
import { checkAnswer } from "../whatsapp/intake/intake.engine";
import { parseAnswer } from "../loan-profile/profile-schema";
import { choiceOf } from "./other-choice";

describe("what is typed for \"Other\"", () => {
  it("is kept on a CAM list, and counts as Other for follow-up questions", () => {
    const section = SECTIONS.find((s) => s.fields.some((f) => f.type === "select" && f.options?.includes("Other")))!;
    const field = section.fields.find((f) => f.type === "select" && f.options?.includes("Other"))!;
    expect(cleanSectionPatch(section, { [field.key]: "Other (a trust)" })[field.key]).toBe("Other (a trust)");
    expect(cleanSectionPatch(section, { [field.key]: "Something else" })[field.key]).toBeNull();
    expect(visible({ path: "a.b", in: ["Other"] }, { a: { b: "Other (a trust)" } })).toBe(true);
    expect(choiceOf("Other (a trust)")).toBe("Other");
  });

  it("is kept in the second form and the customer's questions", () => {
    const options = ["Salaried", "Other"];
    expect(checkAnswer({ key: "k", label: "L", kind: "choice", options } as never, "Other (farmer)")).toEqual({ ok: true, value: "Other (farmer)" });
    expect(checkAnswer({ key: "k", label: "L", kind: "multi", options } as never, "Salaried, Other (farmer)")).toEqual({ ok: true, value: "Salaried, Other (farmer)" });
    expect(parseAnswer({ kind: "choice", options } as never, "Other (farmer)")).toEqual({ ok: true, value: "Other (farmer)" });
  });
});
