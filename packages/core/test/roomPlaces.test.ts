import { describe, expect, it } from "vitest";
import {
  RoomDesign,
  applySketchHeights,
  areaWalls,
  deriveOptionDesign,
  diffSketch,
  itemTypeOf,
  keepPlaces,
  moveObjectToArea,
  objectSurface,
  setCeilingHeight,
  setObjectSurface,
  setTypeHeight,
  sketchHeights,
  updateArea,
  updateObject,
  usualHeight,
  type Product,
} from "../src";

const wall = (id: string, name: string, side?: string) => ({ id, name, kind: "wall", ...(side ? { wall: side } : {}) });
const thing = (id: string, areaId: string | null, objectType: string, extra = {}) => ({ id, ref: id.toUpperCase(), name: id, objectType, placement: areaId ? { kind: "area", areaId } : { kind: "room" }, ...extra });
const room = (areas: object[], objects: object[] = []) => RoomDesign.parse({ areas, objects });
const none = () => undefined;
const sides = (d: RoomDesign, lookup: (id: string) => Product | undefined = none) => Object.fromEntries(areaWalls(d, lookup));
const obj = (d: RoomDesign, id: string) => d.objects.find((o) => o.id === id)!;

describe("which wall an area is", () => {
  it("takes the display wall as the front, and the rest from their compass names", () => {
    const d = room([wall("n", "North Wall"), wall("e", "East Wall"), wall("s", "South Wall"), wall("w", "West Wall")], [thing("tv", "e", "flat_panel_display", { mount: "wall" })]);
    // Facing east, south is on the right and north on the left.
    expect(sides(d)).toEqual({ e: "front", s: "right", w: "back", n: "left" });
  });
  it("goes by a name that says so, and by what someone picked before that", () => {
    expect(sides(room([wall("a", "Front wall"), wall("b", "Rear Wall"), wall("c", "Side")]))).toEqual({ a: "front", b: "back" });
    expect(sides(room([wall("a", "Front wall", "left"), wall("b", "Wall 2", "front")]))).toEqual({ a: "left", b: "front" });
  });
  it("knows a display by its product", () => {
    const d = room([wall("a", "Wall"), wall("b", "Wall 2")], [thing("tv", "b", "wall_object", { productId: "type_display_55" })]);
    expect(sides(d, itemTypeOf)).toEqual({ b: "front" });
  });
  it("doesn't guess between two walls with a display each, or two of the same name", () => {
    expect(sides(room([wall("a", "Wall"), wall("b", "Wall 2")], [thing("x", "a", "flat_panel_display"), thing("y", "b", "flat_panel_display")]))).toEqual({});
    expect(sides(room([wall("a", "Left wall 1"), wall("b", "Left wall 2")]))).toEqual({});
  });
});

describe("where a device is", () => {
  const d = room([wall("a", "Front wall"), wall("b", "Left wall"), { id: "c", name: "Ceiling", kind: "ceiling" }], [thing("cam", "a", "ptz_camera", { mount: "wall", alongWallMm: 1000 }), thing("mic", "c", "ceiling_mic_array", { mount: "ceiling" })]);

  it("follows its area until it is put somewhere else", () => {
    expect(objectSurface(d, obj(d, "cam"), none)).toEqual({ kind: "wall", side: "front" });
    const back = setObjectSurface(d, "cam", "back", none);
    expect(obj(back, "cam")).toMatchObject({ wall: "back", mount: "wall" });
    // A distance along the old wall says nothing about the new one.
    expect(obj(back, "cam").alongWallMm).toBeUndefined();
    const again = setObjectSurface(back, "cam", "front", none);
    expect(obj(again, "cam").wall).toBeUndefined();
    expect(objectSurface(updateArea(again, "a", { wall: "right" }), obj(again, "cam"), none)?.side).toBe("right");
  });
  it("keeps the distance when the wall is picked again, and forgets both when moved to another area", () => {
    expect(obj(setObjectSurface(d, "cam", "front", none), "cam").alongWallMm).toBe(1000);
    const moved = moveObjectToArea(setObjectSurface(d, "cam", "back", none), "cam", "b");
    expect(objectSurface(moved, obj(moved, "cam"), none)).toEqual({ kind: "wall", side: "left" });
  });
  it("can go on the ceiling, and nothing in a rack has a surface", () => {
    const up = setObjectSurface(setObjectSurface(d, "cam", "back", none), "cam", "ceiling", none);
    expect(objectSurface(up, obj(up, "cam"), none)).toEqual({ kind: "ceiling", side: undefined });
    expect(obj(up, "cam").wall).toBeUndefined();
    const racked = updateObject(d, "cam", { placement: { kind: "rack", rackId: "r", startU: 1 } });
    expect(objectSurface(racked, obj(racked, "cam"), none)).toBeUndefined();
  });
});

describe("usual heights", () => {
  const d = setCeilingHeight(room([wall("a", "Front wall")], [thing("tv", "a", "flat_panel_display"), thing("ap", "a", "wireless_ap")]), 2700);
  const display = itemTypeOf("type_display_55")!;
  it("has a display at 60 inches, unless the team says otherwise", () => {
    expect(usualHeight(d, obj(d, "tv"), undefined, { kind: "wall" })).toBe(1524);
    expect(usualHeight(d, obj(d, "tv"), display, { kind: "wall" })).toBe(1524);
    const team = setTypeHeight(undefined, "display", 1400);
    expect(usualHeight(d, obj(d, "tv"), display, { kind: "wall" }, team)).toBe(1400);
    expect(setTypeHeight(team, "display", undefined)).toEqual({});
    expect(setTypeHeight(team, "display", 1524)).toEqual({});
  });
  it("puts ceiling devices at the ceiling, and says nothing where nothing is usual", () => {
    expect(usualHeight(d, obj(d, "ap"), undefined, { kind: "ceiling" })).toBe(2700);
    expect(usualHeight(d, obj(d, "ap"), undefined, { kind: "wall" })).toBeUndefined();
    expect(usualHeight(d, obj(d, "tv"), display, { kind: "floor" })).toBeUndefined();
  });
});

describe("a second survey", () => {
  const first = setCeilingHeight(room([wall("a", "Front wall")], [thing("tv", "a", "flat_panel_display", { heightAffMm: 1500 }), thing("cam", "a", "ptz_camera", { heightAffMm: 1800 })]), 2700);
  it("brings in only the heights it measured", () => {
    const flowmap = updateObject(deriveOptionDesign(first), "cam", { heightAffMm: 2000 });
    expect(flowmap.sketch.ceilingHeightMm).toBe(2700);
    const second = setCeilingHeight(updateObject(first, "tv", { heightAffMm: 1466 }), 2743);
    const found = sketchHeights(flowmap, first, second);
    expect(found).toEqual({ objects: { tv: 1466 }, ceilingHeightMm: 2743, count: 2 });
    const next = applySketchHeights(flowmap, found);
    expect([obj(next, "tv").heightAffMm, obj(next, "cam").heightAffMm, next.sketch.ceilingHeightMm]).toEqual([1466, 2000, 2743]);
    expect(sketchHeights(next, first, second).count).toBe(0);
    expect(diffSketch(first, second).map((c) => c.text)).toContain("Ceiling height 2700 mm → 2743 mm");
    const feet = { ...second, sketch: { ...second.sketch, unit: "ft-in" as const } };
    expect(diffSketch(first, feet).map((c) => c.text)).toContain(`Ceiling height 8'-10 1/4" → 9'-0"`);
  });
});

it("puts back what an older app drops when it saves", () => {
  const saved = setCeilingHeight(room([wall("a", "Wall", "front"), wall("b", "Wall 2")], [thing("cam", "a", "ptz_camera", { mount: "wall", wall: "back", alongWallMm: 500 })]), 2700);
  const { ceilingHeightMm: _c, ...sketch } = saved.sketch;
  const old = { ...saved, sketch, areas: saved.areas.map(({ wall: _w, ...a }) => a), objects: saved.objects.map(({ wall: _w, alongWallMm: _a, ...o }) => ({ ...o, name: "Renamed" })) };
  const kept = keepPlaces(saved, old);
  expect(kept.objects[0]).toMatchObject({ name: "Renamed", wall: "back", alongWallMm: 500 });
  expect([kept.areas[0]!.wall, kept.sketch.ceilingHeightMm]).toEqual(["front", 2700]);
  // Moved to another area there: its old wall doesn't come back.
  expect(keepPlaces(saved, moveObjectToArea(old, "cam", "b")).objects[0]!.wall).toBeUndefined();
  expect(keepPlaces(saved, setCeilingHeight(old, undefined)).sketch.ceilingHeightMm).toBeNull();
});
