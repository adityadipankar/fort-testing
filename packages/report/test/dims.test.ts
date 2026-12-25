import { describe, expect, it } from "vitest";
import { carryDims, FloorPlan, PackageDoc, packageContent, placeOnPlan, RoomDesign, type SheetDim } from "@signal/core";
import { dimLine, dimText, packageWalls, planDims, planSheet, renderPackage, wallDims, elevationFrame, elevationLayout } from "../src/index";

const none = () => undefined;
const obj = (id: string, objectType: string, x: object = {}) => ({ id, ref: id.toUpperCase(), name: id, objectType, placement: { kind: "room" as const }, ...x });
const base = FloorPlan.parse({ key: "plans/p/a.svg", width: 1000, height: 800, crop: { x: 0, y: 0, width: 1000, height: 800 }, mmPerUnit: 10, room: [{ x: 100, y: 100 }, { x: 700, y: 100 }, { x: 700, y: 500 }, { x: 100, y: 500 }] });
const content = (design: RoomDesign, dims: SheetDim[], place?: [number, number], angle = 0) => {
  const now = place ? placeOnPlan({ plan: base, design }, "fb", { x: place[0], y: place[1], angle }, 0, none) : { plan: base, design };
  return packageContent({
    doc: PackageDoc.parse({ parts: [{ id: "a", kind: "floor", optionId: "o", plan: { ...now.plan, dims } }, { id: "e", kind: "elevations", optionId: "o", dims }] }),
    project: { name: "HQ" }, companyName: "C", rooms: [{ id: "r", name: "Room" }], options: [{ id: "o", roomId: "r", name: "A", status: "approved", design: now.design }], lookup: none,
  });
};
const floor = (c: ReturnType<typeof content>) => {
  const s = planSheet(c.doc.parts[0]!.plan!, "o", c);
  return planDims(c.doc.parts[0]!.plan!, s.frame, s.devices!.placed);
};
const box = RoomDesign.parse({ objects: [obj("fb", "floor_box")] });

describe("dimensions on a floor plan", () => {
  const wide: SheetDim = { a: { x: 100, y: 100 }, b: { x: 700, y: 100 }, way: "x", off: -8 };
  it("say how long what they measure really is", () => {
    const c = content(box, [wide]);
    expect(dimText(wide, floor(c), "mm")).toBe("6000 mm");
    const html = renderPackage({ content: c, name: "D", issues: [], draft: true, plans: {} }).pages.find((p) => p.kind === "floor")!.html;
    expect(html).toContain('data-dim="0"');
    expect(html).toContain(">6000 mm<");
  });
  it("measure across or up only when asked to, else straight", () => {
    const d = { a: { x: 100, y: 100 }, b: { x: 400, y: 500 }, off: 5 };
    const s = floor(content(box, []));
    expect(dimText(d, s, "mm")).toBe("5000 mm");
    expect(dimText({ ...d, way: "x" }, s, "mm")).toBe("3000 mm");
    expect(dimText({ ...d, way: "y" }, s, "mm")).toBe("4000 mm");
    const l = dimLine({ ...d, way: "x" }, s)!;
    expect(l.p.y).toBeCloseTo(l.q.y);
    expect(l.p.y - l.a.y).toBeCloseTo(5);
  });
  it("follow a device, and go when it isn't on the plan", () => {
    const d: SheetDim = { a: { x: 100, y: 300 }, b: { x: 0, y: 0, on: "fb" }, way: "x", off: 0 };
    expect(dimText(d, floor(content(box, [], [400, 300])), "mm")).toBe("3000 mm");
    expect(dimText(d, floor(content(box, [], [500, 350])), "mm")).toBe("4000 mm");
    expect(dimLine(d, floor(content(box, [])))).toBeNull();
  });
  it("turn with a device, and with their drawing", () => {
    const edge = { x: 1, y: 0, on: "fb" };
    const [flat, up] = [0, 90].map((a) => floor(content(box, [], [400, 300], a)));
    const mid = flat!.spot({ x: 0, y: 0, on: "fb" })!;
    expect(flat!.spot(edge)!.y).toBeCloseTo(mid.y);
    expect(up!.spot(edge)!.x).toBeCloseTo(mid.x);
    expect(carryDims([{ ...wide, b: edge }], (p) => ({ x: -p.y, y: p.x }), 90)).toEqual([{ a: { x: -100, y: 100 }, b: edge, way: "y", off: -8 }]);
  });
});

describe("dimensions on a wall", () => {
  const sheet = (design: RoomDesign) => {
    const c = content(design, []);
    const wall = packageWalls(design, c)[0]!;
    return wallDims(wall, elevationFrame(wall, elevationLayout(wall, "mm", { paper: "A3" }).opts));
  };
  const tv = (x: object, sketch: object = { wallLengthsMm: { front: 6000 }, ceilingHeightMm: 3000 }) => RoomDesign.parse({ sketch, objects: [obj("tv", "flat_panel_display", { mount: "wall", wall: "front", ...x })] });
  const height = { a: { x: 0, y: 1, on: "wall" }, b: { x: 0, y: 0, on: "tv#1" }, way: "y" as const, off: 4 };
  it("measure heights from the floor and distances from the wall's ends", () => {
    const s = sheet(tv({ alongWallMm: 2000, heightAffMm: 1500 }));
    const key = s.points.map((p) => p.end.on).find((on) => on && on !== "wall")!;
    const b = { x: 0, y: 0, on: key };
    expect(dimText({ ...height, b }, s, "mm")).toBe("1500 mm");
    expect(dimText({ a: { x: -1, y: 1, on: "wall" }, b, way: "x", off: 0 }, s, "mm")).toBe("2000 mm");
    expect(dimText({ a: { x: -1, y: 1, on: "wall" }, b: { x: 1, y: 1, on: "wall" }, way: "x", off: 0 }, s, "mm")).toBe("6000 mm");
  });
  it("give no number for what nobody has set", () => {
    const s = sheet(tv({}, {}));
    expect(dimText({ a: { x: -1, y: 1, on: "wall" }, b: { x: 1, y: 1, on: "wall" }, way: "x", off: 0 }, s, "mm")).toBe("Not set");
  });
});

describe("dimensions on a turned plan", () => {
  it("turn with it, and still say the same", () => {
    const d: SheetDim = { a: { x: 100, y: 100 }, b: { x: 700, y: 300 }, way: "x", off: -8 };
    const c = content(box, [d]);
    const plan = { ...c.doc.parts[0]!.plan!, angle: 30 };
    const sheet = planDims(plan, planSheet(plan, "o", c).frame, []);
    expect(dimText(d, sheet, "mm")).toBe("6000 mm");
    const l = dimLine(d, sheet)!;
    expect((Math.atan2(l.q.y - l.p.y, l.q.x - l.p.x) * 180) / Math.PI).toBeCloseTo(30);
    // Put there when it was turned, it is level until the plan turns on.
    const later = dimLine({ ...d, turn: -30 }, sheet)!;
    expect(later.q.y).toBeCloseTo(later.p.y);
  });
});
