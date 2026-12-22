import { describe, expect, it } from "vitest";
import { alongAxis, dragRectCorner, duplicateItems, duplicateSketchItem, evenDraw, evenScale, holdPins, moveObjectToArea, productLookup, pullHandle, resizeFixture, SAMPLE_PRODUCTS, sampleDesign, validateDesign, type Comment, type RoomDesign, type Shape } from "../src";

const box = { x: 100, y: 100, w: 200, h: 100 };
let n = 0;
const newId = (p: string) => `${p}_c${++n}`;
const lookup = productLookup(SAMPLE_PRODUCTS);

describe("resize handles", () => {
  it("pulls each side from the opposite one", () => {
    expect(pullHandle(box, { hx: 1, hy: 1 }, 10, 20)).toEqual({ x: 100, y: 100, w: 210, h: 120 });
    expect(pullHandle(box, { hx: -1, hy: -1 }, -10, -20)).toEqual({ x: 90, y: 80, w: 210, h: 120 });
    expect(pullHandle(box, { hx: -1, hy: 0 }, -10, 99)).toEqual({ x: 90, y: 100, w: 210, h: 100 });
    expect(pullHandle(box, { hx: 0, hy: -1 }, 99, 10)).toEqual({ x: 100, y: 110, w: 200, h: 90 });
  });
  it("grows from the middle in every direction with Alt", () => {
    expect(pullHandle(box, { hx: 1, hy: 1 }, 10, 20, { fromCentre: true })).toEqual({ x: 90, y: 80, w: 220, h: 140 });
    expect(pullHandle(box, { hx: -1, hy: 0 }, -10, 0, { fromCentre: true })).toEqual({ x: 90, y: 100, w: 220, h: 100 });
  });
  it("keeps proportions with Shift, on an edge too", () => {
    expect(pullHandle(box, { hx: 1, hy: 1 }, 100, 0, { keepRatio: true })).toEqual({ x: 100, y: 100, w: 300, h: 150 });
    expect(pullHandle(box, { hx: 1, hy: 0 }, 100, 0, { keepRatio: true })).toEqual({ x: 100, y: 75, w: 300, h: 150 });
    expect(pullHandle(box, { hx: 1, hy: 1 }, 50, 0, { keepRatio: true, fromCentre: true })).toEqual({ x: 50, y: 75, w: 300, h: 150 });
  });
  it("stops where it would no longer hold what's inside", () => {
    const hold = { x: 120, y: 110, w: 60, h: 50 };
    expect(pullHandle(box, { hx: -1, hy: 0 }, 500, 0, { hold })).toEqual({ x: 120, y: 100, w: 180, h: 100 });
    expect(pullHandle(box, { hx: 1, hy: 0 }, -500, 0, { hold })).toEqual({ x: 100, y: 100, w: 80, h: 100 });
    // From the middle (200), the far side of the contents (120) sets the smallest half.
    expect(pullHandle(box, { hx: 1, hy: 0 }, -500, 0, { hold, fromCentre: true })).toEqual({ x: 120, y: 100, w: 160, h: 100 });
    expect(pullHandle(box, { hx: 1, hy: 0 }, -500, 0, { minW: 150 }).w).toBe(150);
    expect(pullHandle(box, { hx: 1, hy: 0 }, 500, 0, { maxW: 300 }).w).toBe(300);
  });
  it("evens out scale factors, keeping a flip", () => {
    expect(evenScale({ hx: 1, hy: 1 }, 2, -1)).toEqual({ sx: 2, sy: -2 });
    expect(evenScale({ hx: 1, hy: 0 }, 0.5, 1)).toEqual({ sx: 0.5, sy: 0.5 });
  });
  it("drags a rectangle's corner from the middle and in proportion", () => {
    const s: Shape = { id: "s", kind: "rectangle", points: [{ x: 0, y: 0 }, { x: 200, y: 100 }], closed: false, edgeLengthsMm: {} };
    expect(dragRectCorner(s, 2, { x: 220, y: 130 }).points).toEqual([{ x: 0, y: 0 }, { x: 220, y: 130 }]);
    expect(dragRectCorner(s, 2, { x: 220, y: 130 }, { fromCentre: true }).points).toEqual([{ x: -20, y: -30 }, { x: 220, y: 130 }]);
    expect(dragRectCorner(s, 0, { x: -200, y: 0 }, { keepRatio: true }).points).toEqual([{ x: -200, y: -100 }, { x: 200, y: 100 }]);
  });
  it("holds a move to one axis and draws evenly", () => {
    expect(alongAxis(5, -9)).toEqual({ dx: 0, dy: -9, axis: "y" });
    expect(evenDraw("rectangle", { x: 0, y: 0 }, { x: -30, y: 10 })).toEqual({ x: -30, y: 30 });
    expect(evenDraw("line", { x: 0, y: 0 }, { x: 100, y: 8 })).toEqual({ x: 100, y: 0 });
  });
  it("keeps pins by what they are about when the corner moves, not when the area does", () => {
    const pin = { id: "c", target: { kind: "canvas", pinned: true, areaId: "a", position: { x: 50, y: 50 } } } as Comment;
    const before = { a: { x: 100, y: 100, w: 200, h: 100 } };
    const resized = { a: { x: 80, y: 90, w: 220, h: 110 } };
    const out = holdPins([pin], before, resized);
    expect((out[0]!.target as { position: unknown }).position).toEqual({ x: 70, y: 60 });
    expect((holdPins(out, resized, before)[0]!.target as { position: unknown }).position).toEqual({ x: 50, y: 50 });
    expect(holdPins([pin], before, { a: { x: 0, y: 0, w: 200, h: 100 } })[0]).toBe(pin);
  });
});

describe("duplicating several things", () => {
  const design = sampleDesign();
  it("copies the cables between them, and their group", () => {
    const cable = design.connections.find((c) => {
      const at = [c.from, c.to].map((r) => design.objects.find((o) => o.id === r.objectId)!.placement);
      return at.every((x) => x.kind === "area" || x.kind === "rack") && JSON.stringify(at[0]) !== JSON.stringify(at[1]);
    })!;
    const homes = [cable.from, cable.to].map((r) => {
      const x = design.objects.find((o) => o.id === r.objectId)!.placement;
      return x.kind === "area" ? { kind: "area" as const, id: x.areaId } : { kind: "rack" as const, id: (x as { rackId: string }).rackId };
    });
    expect(homes[0]!.id).not.toBe(homes[1]!.id);
    const d: RoomDesign = { ...design, groups: [{ id: "g", ids: homes.map((h) => h.id) }] };
    const r = duplicateItems(d, homes.map((item, i) => ({ item, at: { x: 1000 * i, y: 5 } })), { newId, lookup });
    if ("error" in r) throw new Error(r.error);
    expect(r.select).toHaveLength(2);
    expect(r.design.layout[r.select[1]!.id]).toMatchObject({ x: 1000, y: 5 });
    expect(r.design.groups.at(-1)!.ids).toEqual(r.select.map((s) => s.id));
    const isCopy = (id: string) => !design.objects.some((o) => o.id === id);
    const copies = r.design.connections.slice(d.connections.length);
    expect(copies.length).toBeGreaterThan(0);
    expect(copies.every((c) => isCopy(c.from.objectId) && isCopy(c.to.objectId))).toBe(true);
    expect(validateDesign(r.design, lookup).filter((i) => i.severity === "error")).toEqual(validateDesign(d, lookup).filter((i) => i.severity === "error"));
  });
  it("doesn't copy a card twice when its area is copied too", () => {
    const o = design.objects.find((x) => x.placement.kind === "area")!;
    const area = (o.placement as { areaId: string }).areaId;
    const r = duplicateItems(design, [{ item: { kind: "object", id: o.id } }, { item: { kind: "area", id: area } }], { newId, lookup });
    if ("error" in r) throw new Error(r.error);
    expect(r.select).toEqual([{ kind: "area", id: expect.any(String) }]);
  });
  it("keeps half-width devices in their half when a rack is copied", () => {
    const o = design.objects.find((x) => x.placement.kind === "rack")!;
    const d: RoomDesign = { ...design, objects: design.objects.map((x) => (x.id === o.id && x.placement.kind === "rack" ? { ...x, placement: { ...x.placement, bay: "right" } } : x)) };
    const rackId = (o.placement as { rackId: string }).rackId;
    const r = duplicateItems(d, [{ item: { kind: "rack", id: rackId } }], { newId, lookup });
    if ("error" in r) throw new Error(r.error);
    expect(r.design.objects.some((x) => x.placement.kind === "rack" && x.placement.rackId === r.select[0]!.id && x.placement.bay === "right")).toBe(true);
  });
  it("puts a rack device's copy in the given units, and a card's in the given area", () => {
    const dev = design.objects.find((x) => x.placement.kind === "rack")!;
    const rackId = (dev.placement as { rackId: string }).rackId;
    const r = duplicateItems(design, [{ item: { kind: "object", id: dev.id }, slot: { rackId, startU: 3 } }], { newId, lookup });
    if ("error" in r) throw new Error(r.error);
    expect(r.design.objects.at(-1)!.placement).toEqual({ kind: "rack", rackId, startU: 3 });
    const card = design.objects.find((x) => x.placement.kind === "area")!;
    const loose = duplicateItems(design, [{ item: { kind: "object", id: card.id }, areaId: null, at: { x: 7, y: 8 } }], { newId, lookup });
    if ("error" in loose) throw new Error(loose.error);
    expect(loose.design.objects.at(-1)!.placement.kind).toBe("room");
    expect(loose.design.layout[loose.select[0]!.id]).toEqual({ x: 7, y: 8 });
    expect(moveObjectToArea(loose.design, card.id, null).objects.length).toBe(loose.design.objects.length);
  });
});

describe("duplicating on the sketch", () => {
  const base = sampleDesign();
  const area = { id: "ar_x", name: "Wall 2", kind: "wall" as const, shapeId: "shp_x", notes: "" };
  const obj = { ...base.objects[0]!, id: "ob_x", placement: { kind: "area" as const, areaId: "ar_x", position: { x: 500, y: 500 } } };
  const d: RoomDesign = {
    ...base,
    areas: [area],
    objects: [obj],
    connections: [],
    sketch: {
      ...base.sketch,
      shapes: [{ id: "shp_x", kind: "rectangle", points: [{ x: 0, y: 0 }, { x: 2000, y: 1000 }], closed: false, edgeLengthsMm: {} }],
      fixtures: [{ id: "fx_x", kind: "window", position: { x: 1000, y: 0 }, rotationDeg: 0, widthMm: 600 }],
      annotations: [{ id: "an_x", kind: "text", position: { x: 9000, y: 9000 }, text: "far" }],
    },
  };
  it("copies an area with what's in it and leaves the original alone", () => {
    const r = duplicateSketchItem(d, { kind: "shape", id: "shp_x" }, newId, 100, 50)!;
    expect(r.design.sketch.shapes[0]).toEqual(d.sketch.shapes[0]);
    expect(r.design.sketch.shapes[1]!.points).toEqual([{ x: 100, y: 50 }, { x: 2100, y: 1050 }]);
    expect(r.design.areas[1]).toMatchObject({ name: "Wall 1", shapeId: r.item.id });
    expect(r.design.objects[1]!.placement).toEqual({ kind: "area", areaId: r.design.areas[1]!.id, position: { x: 600, y: 550 } });
    expect(r.design.sketch.fixtures.map((f) => f.position)).toEqual([{ x: 1000, y: 0 }, { x: 1100, y: 50 }]);
    expect(r.design.sketch.annotations).toHaveLength(1);
  });
  it("copies objects, doors and notes", () => {
    expect(duplicateSketchItem(d, { kind: "object", id: "ob_x" }, newId, 10, 0)!.design.objects[1]!.placement).toMatchObject({ position: { x: 510, y: 500 } });
    expect(duplicateSketchItem(d, { kind: "fixture", id: "fx_x" }, newId, 10, 0)!.design.sketch.fixtures).toHaveLength(2);
    expect(duplicateSketchItem(d, { kind: "annotation", id: "an_x" }, newId)!.design.sketch.annotations).toHaveLength(2);
    expect(duplicateSketchItem(d, { kind: "object", id: "nope" }, newId)).toBeNull();
  });
  it("widens a window from its middle", () => {
    const f = resizeFixture(d, "fx_x", 1, { x: 1500, y: 0 }, true).sketch.fixtures[0]!;
    expect(f).toMatchObject({ widthMm: 1000, position: { x: 1000, y: 0 } });
  });
});
