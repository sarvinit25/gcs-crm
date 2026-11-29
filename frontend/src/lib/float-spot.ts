// Where the floating assistant button sits. It is kept as a distance from the nearer side and from the bottom, so the button
// grows towards the middle of the screen and stays put when the window changes size.

export type Spot = { side: "left" | "right"; x: number; bottom: number };

export const BUTTON = 60;
const EDGE = 8;
const PANEL_WIDTH = 384;
export const HOME: Spot = { side: "right", x: 16, bottom: 16 };

const clamp = (n: number, low: number, high: number) => Math.min(Math.max(n, low), Math.max(low, high));

/** The spot for a button whose top left corner was dragged to (left, top), kept wholly on the screen. */
export function spotAt(left: number, top: number, width: number, height: number): Spot {
  const l = clamp(left, EDGE, width - BUTTON - EDGE);
  const t = clamp(top, EDGE, height - BUTTON - EDGE);
  const side = l + BUTTON / 2 < width / 2 ? "left" : "right";
  return { side, x: side === "left" ? l : width - BUTTON - l, bottom: height - BUTTON - t };
}

/** The same spot pulled back inside a window that may have become smaller. */
export function fitted(s: Spot, width: number, height: number): Spot {
  return { side: s.side, x: clamp(s.x, EDGE, width - BUTTON - EDGE), bottom: clamp(s.bottom, EDGE, height - BUTTON - EDGE) };
}

/** Where the chat window opens: beside the button's side, above it or below it, whichever has more room. */
export function panelStyle(s: Spot, width: number, height: number) {
  const x = clamp(s.x, EDGE, width - Math.min(PANEL_WIDTH, width - 32) - EDGE);
  const above = height - s.bottom - BUTTON - 2 * EDGE;
  const below = s.bottom - 2 * EDGE;
  const up = above >= below;
  return {
    [s.side]: x,
    ...(up ? { bottom: s.bottom + BUTTON + EDGE } : { top: height - s.bottom + EDGE }),
    maxHeight: Math.max(240, up ? above : below),
  };
}

const KEY = "gcs.ria.spot";

export function savedSpot(): Spot {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Spot | null;
    if (s && (s.side === "left" || s.side === "right") && Number.isFinite(s.x) && Number.isFinite(s.bottom)) return s;
  } catch {
    // storage may be blocked: the button then starts in its usual corner
  }
  return HOME;
}

export function saveSpot(s: Spot) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // not remembered, nothing else is lost
  }
}
