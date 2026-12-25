import { describe, expect, it } from "vitest";
import { barButtons, barPlace, cleansUp } from "../src/drawings/PlanBar";
import { startHint, traceHint, type Starting, type Tracing } from "../src/drawings/TraceBar";

const now = (to: Partial<Tracing> = {}): Tracing => ({ marking: "room", doors: 0, corner: false, openings: { picked: undefined, first: null, kind: "window" }, ...to });

describe("the line under the tracing buttons", () => {
  it("goes along with the outline", () => {
    expect(traceHint(now({ doors: 2 }))).toBe("Rigg marked 2 doors. Drag the corners and the walls' outer edges. Press Delete to start over.");
    expect(traceHint(now({ corner: true }))).toBe("Drag the corner to move it.");
  });
  it("says while it is drawn that it can close or stay open", () => {
    const drawn = (corners: number, to: Partial<Tracing> = {}) => traceHint(now({ open: true, drawing: true, corners, ...to }));
    expect(drawn(0)).toBe("Click each corner, then the first one again.");
    expect(drawn(0, { notFound: true })).toBe("Rigg couldn't find the walls. Click each corner, then the first one again.");
    expect(drawn(2)).toBe("Click the next corner, or Done if this is all.");
    expect(drawn(3)).toBe("Click the first corner to close the room, or Done to leave it open.");
    expect(drawn(3, { drawing: false })).toBe("Drag the corners and the walls' outer edges. Outline goes on from the last corner.");
  });
  it("tells which edge comes next, by what is marked", () => {
    const openings = { picked: undefined, first: null, kind: "door" as const };
    expect(traceHint(now({ marking: "door", openings }))).toBe("Click one edge of a door on a wall.");
    expect(traceHint(now({ marking: "door", openings: { ...openings, first: { wall: 0, along: 1 } } }))).toBe("Now click the door's other edge.");
  });
});

const start = (to: Partial<Starting> = {}): Starting => ({ way: null, look: null, looking: false, ...to });

describe("the line under the two ways to start", () => {
  it("recommends one, and says why", () => {
    expect(startHint(start({ look: "clear" }))).toEqual({ head: "Recommended: Auto detect", text: "The room looks empty." });
    expect(startHint(start({ look: "busy" }))).toEqual({ head: "Recommended: Mark corners", text: "The room has a lot drawn in it." });
    expect(startHint(start({ look: "several" })).head).toBe("Recommended: Mark corners");
    expect(startHint(start({ look: "unclear" })).head).toBe("Recommended: Mark corners");
  });
  it("then says what to do, for the one that is picked", () => {
    expect(startHint(start({ way: "auto", looking: true })).text).toBe("Finding the walls…");
    expect(startHint(start({ way: "auto", look: "several" })).text).toBe("Click inside your room.");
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
    expect(barButtons({ open: false, unscaled: true, opens: true, crops: true, cropped: true, cleans: true, rooms: true }).map((b) => b.tool)).toEqual(["scale"]);
    expect(barButtons({ open: true, unscaled: false, opens: true, crops: true, cropped: true, cleans: true, rooms: true }).map((b) => b.tool)).toEqual(["crop", "trace", "scale", "clean", "rooms", "door", "window"]);
    expect(barButtons({ open: true, unscaled: false, opens: false, crops: true, cropped: true, cleans: true, rooms: true }).map((b) => b.tool)).toEqual(["crop", "trace", "scale", "clean", "rooms"]);
    const crop = (cropped: boolean) => barButtons({ open: true, unscaled: false, opens: false, crops: true, cropped, cleans: false, rooms: false })[0]!.label;
    expect([crop(false), crop(true)]).toEqual(["Crop", "Recrop"]);
  });
  it("offers Clean up only for lines with a room among them, and grays it out once nothing is left inside", () => {
    const clean = (messy?: boolean) => barButtons({ open: true, unscaled: false, opens: false, crops: true, cropped: true, cleans: true, messy, rooms: false }).find((b) => b.tool === "clean");
    expect(clean()).toMatchObject({ label: "Clean up", disabled: false });
    expect(clean(true)!.disabled).toBe(false);
    expect(clean(false)).toMatchObject({ disabled: true, title: "Nothing is drawn inside the room" });
    expect(barButtons({ open: true, unscaled: false, opens: false, crops: true, cropped: false, cleans: false, rooms: false }).some((b) => b.tool === "clean")).toBe(false);
    expect(cleansUp({ key: "plans/a.svg", room: [1, 2, 3] })).toBe(true);
    expect(cleansUp({ key: "plans/a.png", room: [1, 2, 3] })).toBe(false);
    expect(cleansUp({ key: "plans/a.svg", picture: true, room: [1, 2, 3] })).toBe(false);
    expect(cleansUp({ key: "plans/a.svg", room: [] })).toBe(false);
  });
});
