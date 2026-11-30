import { describe, expect, it } from "vitest";
import { fitted, panelStyle, spotAt } from "./float-spot";

describe("the floating assistant button", () => {
  it("is held by the nearer side and never leaves the screen", () => {
    expect(spotAt(-50, -50, 1000, 800)).toEqual({ side: "left", x: 8, bottom: 732 });
    expect(spotAt(5000, 5000, 1000, 800)).toEqual({ side: "right", x: 8, bottom: 8 });
  });
  it("comes back inside a smaller window", () => {
    expect(fitted({ side: "right", x: 900, bottom: 700 }, 400, 500)).toEqual({ side: "right", x: 332, bottom: 432 });
  });
  it("opens the chat towards the side with room", () => {
    expect(panelStyle({ side: "right", x: 16, bottom: 16 }, 1200, 800)).toEqual({ right: 16, bottom: 84, maxHeight: 708 });
    expect(panelStyle({ side: "left", x: 16, bottom: 720 }, 1200, 800)).toEqual({ left: 16, top: 88, maxHeight: 704 });
  });
});
