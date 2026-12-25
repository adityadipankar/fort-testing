import { describe, expect, it } from "vitest";
import { barButtons, barPlace } from "../src/drawings/PlanBar";
import { traceHint, type Tracing } from "../src/drawings/TraceBar";

const now = (to: Partial<Tracing> = {}): Tracing => ({ marking: "room", closed: true, byHand: false, looking: false, notFound: false, doors: 0, corner: false, openings: { picked: undefined, first: null, kind: "window" }, walls: { on: false, picked: null }, ...to });

describe("the line under the tracing buttons", () => {
  it("goes along with the outline", () => {
    expect(traceHint(now({ closed: false }))).toBe("Click inside the room.");
    expect(traceHint(now({ closed: false, looking: true }))).toBe("Finding the walls…");
    expect(traceHint(now({ closed: false, byHand: true, notFound: true }))).toMatch(/^Rigg couldn't find all the walls\. Click each corner/);
    expect(traceHint(now({ doors: 2 }))).toBe("Rigg marked 2 doors. Drag a corner, or click a wall to add one.");
    expect(traceHint(now({ corner: true }))).toBe("Drag the corner to move it.");
  });
  it("tells which edge comes next, by what is marked", () => {
    const openings = { picked: undefined, first: null, kind: "door" as const };
    expect(traceHint(now({ marking: "door", openings }))).toBe("Click one edge of a door on a wall.");
    expect(traceHint(now({ marking: "door", openings: { ...openings, first: { wall: 0, along: 1 } } }))).toBe("Now click the door's other edge.");
    expect(traceHint(now({ marking: "window", walls: { on: true, picked: 1 } }))).toMatch(/^Type how thick/);
  });
});

describe("the toolbar above a room", () => {
  const sheet = { x: 100, y: 50, width: 800 };
  it("sits over its middle, within the sheet", () => {
    expect(barPlace({ room: { x: 300, y: 300, width: 200 }, sheet }, { w: 100, h: 40 })).toEqual({ left: 350, top: 238 });
    expect(barPlace({ room: { x: 100, y: 300, width: 20 }, sheet }, { w: 100, h: 40 }).left).toBe(101);
    expect(barPlace({ room: { x: 880, y: 300, width: 20 }, sheet }, { w: 100, h: 40 }).left).toBe(799);
  });
  it("goes just inside where there is no space above", () => {
    expect(barPlace({ room: { x: 300, y: 60, width: 200 }, sheet }, { w: 100, h: 40 }).top).toBe(72);
  });
  it("offers a locked room its scale only", () => {
    expect(barButtons({ open: false, unscaled: true, crops: true, cropped: true, rooms: true }).map((b) => b.tool)).toEqual(["scale"]);
    expect(barButtons({ open: true, unscaled: false, crops: true, cropped: true, rooms: true }).map((b) => b.tool)).toEqual(["crop", "trace", "scale", "rooms"]);
    const crop = (cropped: boolean) => barButtons({ open: true, unscaled: false, crops: true, cropped, rooms: false })[0]!.label;
    expect([crop(false), crop(true)]).toEqual(["Crop", "Recrop"]);
  });
});
