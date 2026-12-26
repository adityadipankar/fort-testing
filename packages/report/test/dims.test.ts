import { describe, expect, it } from "vitest";
import { carryDims, FloorPlan, PackageDoc, packageContent, placeOnPlan, RoomDesign, type SheetDim } from "@signal/core";
import { dimLine, dimText, packageWalls, planDims, planFrame, planSheet, renderPackage, roomDims, wallDims, elevationFrame, elevationLayout } from "../src/index";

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

describe("all room dimensions at once (Aditya, 2026-12-26)", () => {
  const space = { width: 380, height: 240 };
  const box = (x: number, wide: number) => [{ x, y: 200 }, { x: x + wide, y: 200 }, { x: x + wide, y: 600 }, { x, y: 600 }];
  const made = (more: object = {}) => FloorPlan.parse({ key: "a.svg", width: 1600, height: 1000, crop: { x: 0, y: 0, width: 1600, height: 1000 }, mmPerUnit: 10, room: box(200, 500), walls: [15, 15, 15, 15], sheet: { scale: 50, x: 0, y: 0 }, ...more });
  const add = (plan: FloorPlan) => roomDims(plan, planFrame(plan, space, "mm"), space, "mm");
  const texts = (plan: FloorPlan) => add(plan).map((d) => dimText(d, planDims(plan, planFrame(plan, space, "mm"), []), "mm"));
  /** How far each line is from the inside of its wall on the paper, out of the room. */
  const offs = (plan: FloorPlan) => add(plan).map((d) => Math.abs(d.off));

  it("puts one beside each wall, as far from every one of them", () => {
    expect(texts(made())).toEqual(["5000 mm", "4000 mm", "5000 mm", "4000 mm"]);
    // 150 mm of wall is 3 mm at 1:50, and 8 more.
    expect(offs(made())).toEqual([11, 11, 11, 11]);
    const { spot } = planDims(made(), planFrame(made(), space, "mm"), []);
    const top = dimLine(add(made())[0]!, { spot })!;
    expect(top.p.y).toBeLessThan(top.a.y);
    // Whichever way round the corners go.
    const back = made({ room: box(200, 500).reverse() });
    expect(dimLine(add(back).find((d) => d.a.y === 200 && d.b.y === 200)!, planDims(back, planFrame(back, space, "mm"), []))!.p.y).toBeLessThan(top.a.y);
  });

  it("adds only the ones that are missing, and none without a scale", () => {
    const all = add(made());
    expect(add(made({ dims: all }))).toEqual([]);
    expect(add(made({ dims: all.slice(1) }))).toEqual([all[0]]);
    // Moved by hand, it is still that wall's.
    expect(add(made({ dims: all.map((d) => ({ ...d, off: 30 })) }))).toEqual([]);
    expect(add(made({ unscaled: true }))).toEqual([]);
  });

  it("measures a wall with a gap cut out of it as one, and leaves out a short one", () => {
    const gap = made({ room: [{ x: 200, y: 200 }, { x: 400, y: 200 }, { x: 500, y: 200 }, ...box(200, 500).slice(1)], walls: [15, 0, 15, 15, 15, 15] });
    expect(texts(gap)).toEqual(["5000 mm", "4000 mm", "5000 mm", "4000 mm"]);
    const jog = made({ room: [{ x: 200, y: 200 }, { x: 700, y: 200 }, { x: 700, y: 560 }, { x: 660, y: 560 }, { x: 660, y: 600 }, { x: 200, y: 600 }], walls: undefined });
    expect(texts(jog)).toEqual(["5000 mm", "3600 mm", "4600 mm", "4000 mm"]);
  });

  it("goes inside where the room next door is", () => {
    const two = made({ moreRooms: [{ room: box(715, 400), walls: [15, 15, 15, 15] }], traced: true });
    const dims = add(two);
    expect(dims).toHaveLength(8);
    expect(dims.map((d) => Math.abs(d.off))).toEqual([11, 8, 11, 11, 11, 11, 11, 8]);
  });
});
