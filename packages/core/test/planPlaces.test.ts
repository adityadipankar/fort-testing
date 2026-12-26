import { describe, expect, it } from "vitest";
import { applyPlaces, carryPlan, carryReplaced, FloorPlan, landing, mergePlaces, moveOnWall, placeOnPlan, placesPatch, planDevices, planRoom, planWallOpenings, RoomDesign, setPlanFront, takeCeiling, takeOffPlan, takePlanLengths, turnOnPlan, wallClashes, wallElevations, type Placing } from "../src";

const none = () => undefined;
const obj = (id: string, objectType: string, x: object = {}) => ({ id, ref: id.toUpperCase(), name: id, objectType, placement: { kind: "room" as const }, ...x });
/** 6 m × 4 m, at 10 mm to a unit, with its corner at 100, 100. */
const plan = (x: Partial<FloorPlan> = {}): FloorPlan => FloorPlan.parse({ key: "k", width: 1000, height: 800, crop: { x: 0, y: 0, width: 1000, height: 800 }, mmPerUnit: 10, room: [{ x: 100, y: 100 }, { x: 700, y: 100 }, { x: 700, y: 500 }, { x: 100, y: 500 }], ...x });
const design = RoomDesign.parse({
  objects: [obj("tv", "flat_panel_display"), obj("cam", "ptz_camera"), obj("sp", "wall_object", { bomQuantity: 3 }), obj("fb", "floor_box"), obj("cs", "ceiling_speaker", { bomQuantity: 4 }), obj("amp", "amplifier", { placement: { kind: "rack", rackId: "rk", startU: 1 } })],
  racks: [{ id: "rk", ref: "RK-01", name: "Rack", sizeU: 12 }],
});
const start: Placing = { plan: plan(), design };
const put = (now: Placing, key: string, x: number, y: number) => placeOnPlan(now, key, { x, y, angle: 0 }, 30, none);
const at = (now: Placing, key: string) => planDevices(now.plan, now.design, none).placed.find((p) => p.key === key);

describe("devices on a floor plan", () => {
  it("lists what belongs on it: a rack is one item, and the ceiling has a plan of its own", () => {
    const { items, placed, ceiling } = planDevices(start.plan, design, none);
    expect(items.map((i) => [i.ref, i.left])).toEqual([["CAM", ["cam"]], ["FB", ["fb"]], ["RK-01", ["rk"]], ["SP", ["sp", "sp#2", "sp#3"]], ["TV", ["tv"]]]);
    expect([placed.length, ceiling]).toEqual([0, 4]);
  });

  it("puts a display against the wall it is near, which becomes the front, and on its elevation", () => {
    const now = put(start, "tv", 420, 110);
    expect(now.plan.front).toBe(0);
    expect(at(now, "tv")).toMatchObject({ x: 420, y: 103.8, angle: 0, side: "front", alongMm: 3200 });
    expect(now.design.sketch.wallLengthsMm).toEqual({ front: 6000, right: 4000, back: 6000, left: 4000 });
    const [wall] = wallElevations(now.design, none).walls;
    expect([wall!.side, wall!.lengthMm, wall!.devices[0]!.xMm, wall!.devices[0]!.xSet]).toEqual(["front", 6000, 3200, true]);
  });

  it("follows the elevation when a device is moved there", () => {
    const now = put(start, "tv", 420, 110);
    const moved = { ...now, design: { ...now.design, objects: now.design.objects.map((o) => (o.id === "tv" ? { ...o, alongWallMm: 1500 } : o)) } };
    expect(at(moved, "tv")!.x).toBe(250);
  });

  it("moves one unit on its wall, and leaves the measurement it wasn't moved in", () => {
    const now = put(put(start, "tv", 420, 110), "sp#2", 200, 110);
    const moved = { ...now, design: moveOnWall(moveOnWall(now.design, "sp#2", { alongWallMm: 2000 }), "tv", { heightAffMm: 1400 }) };
    expect(at(moved, "sp#2")).toMatchObject({ x: 300, side: "front", alongMm: 2000 });
    expect(at(moved, "tv")).toMatchObject({ x: 420, alongMm: 3200 });
    expect(moved.design.objects.find((o) => o.id === "tv")!.heightAffMm).toBe(1400);
    expect(moved.design.objects.find((o) => o.id === "sp")!.heightAffMm).toBe(now.design.objects.find((o) => o.id === "sp")!.heightAffMm);
  });

  it("turns a device by a quarter, or to an angle", () => {
    const now = put(start, "fb", 400, 300);
    expect(at({ ...turnOnPlan(now, "fb") }, "fb")!.angle).toBe(90);
    expect(at({ ...turnOnPlan(now, "fb", 337.5) }, "fb")!.angle).toBe(337.5);
  });

  it("measures each wall from its left corner as you face it", () => {
    let now = put(start, "tv", 420, 110);
    now = put(now, "cam", 690, 200);
    expect(at(now, "cam")).toMatchObject({ side: "right", alongMm: 1000, angle: 90 });
    now = put(now, "cam", 200, 490);
    expect(at(now, "cam")).toMatchObject({ side: "back", alongMm: 5000, angle: 180 });
    now = put(now, "cam", 110, 200);
    expect(at(now, "cam")).toMatchObject({ side: "left", alongMm: 3000, angle: 270 });
  });

  it("leaves a device away from the walls where it was dropped", () => {
    const now = put(put(start, "tv", 420, 110), "tv", 400, 300);
    expect(at(now, "tv")).toMatchObject({ x: 400, y: 300 });
    expect(at(now, "tv")!.side).toBeUndefined();
    expect(now.design.objects[0]!.alongWallMm).toBeUndefined();
  });

  it("only stands a rack or floor box against a wall", () => {
    const now = put(put(start, "rk", 150, 480), "fb", 300, 105);
    expect(at(now, "rk")).toMatchObject({ angle: 180, x: 150 });
    expect(now.plan.front).toBeUndefined();
    expect(now.design).toBe(design);
  });

  it("places units one by one, apart on the elevation", () => {
    let now = put(start, "tv", 420, 110);
    now = put(now, "sp", 200, 105);
    now = put(now, "sp#2", 695, 300);
    expect(planDevices(now.plan, now.design, none).items.find((i) => i.id === "sp")!.left).toEqual(["sp#3"]);
    expect(at(now, "sp#2")).toMatchObject({ side: "right", alongMm: 2000 });
    const { walls } = wallElevations(now.design, none);
    expect(walls.flatMap((w) => w.devices.filter((d) => d.id === "sp").map((d) => [w.side, d.unit, d.quantity, d.xMm]))).toEqual([["front", 1, 2, 1000], ["right", 2, 1, 2000]]);
    now = takeOffPlan(now, "sp#2");
    expect(planDevices(now.plan, now.design, none).items.find((i) => i.id === "sp")!.left).toEqual(["sp#2", "sp#3"]);
    expect(now.design.objects.find((o) => o.id === "sp")!.moreUnits).toBeUndefined();
  });

  it("keeps a device where it is when another way is the front", () => {
    let now = put(put(start, "tv", 420, 110), "cam", 690, 200);
    now = setPlanFront(now, 1, none);
    expect(at(now, "tv")).toMatchObject({ x: 420, y: 103.8, side: "left" });
    expect(at(now, "cam")).toMatchObject({ side: "front", alongMm: 1000 });
    expect(now.design.sketch.wallLengthsMm).toEqual({ front: 4000, right: 6000, back: 4000, left: 6000 });
  });

  it("waits for the front wall with a device nobody can tell the side of", () => {
    let now = put(start, "cam", 690, 200);
    expect(at(now, "cam")!.side).toBeUndefined();
    now = put(now, "tv", 420, 110);
    expect(at(now, "cam")).toMatchObject({ side: "right", alongMm: 1000 });
  });

  it("reads the front wall from a side the flowmap already has", () => {
    const d = { ...design, objects: design.objects.map((o) => (o.id === "tv" ? { ...o, wall: "left" as const, mount: "wall" as const } : o)) };
    expect(put({ plan: plan(), design: d }, "tv", 420, 110).plan.front).toBe(1);
  });

  it("keeps a wall length someone measured, and the place along it", () => {
    const d = { ...design, sketch: { ...design.sketch, wallLengthsMm: { front: 6100 } } };
    const now = put({ plan: plan(), design: d }, "tv", 400, 110);
    expect(now.design.sketch.wallLengthsMm!.front).toBe(6100);
    expect(now.design.objects[0]!.alongWallMm).toBe(3050);
    expect(at(now, "tv")!.x).toBeCloseTo(400, 5);
  });

  it("says when the flowmap has another length for a wall, and can take the plan's without moving anything", () => {
    const d = { ...design, sketch: { ...design.sketch, wallLengthsMm: { front: 9000, right: 4010 } } };
    const now = put({ plan: plan(), design: d }, "tv", 250, 110);
    expect(now.design.objects[0]!.alongWallMm).toBe(2250);
    expect(wallClashes(now.plan, now.design)).toEqual([{ side: "front", planMm: 6000, flowmapMm: 9000 }]);
    const agreed = takePlanLengths(now, none);
    expect(wallClashes(agreed.plan, agreed.design)).toEqual([]);
    expect(agreed.design.objects[0]!.alongWallMm).toBe(1500);
    expect(at(agreed, "tv")!.x).toBeCloseTo(250, 5);
  });

  it("copes with a turned room, and one with a corner", () => {
    const turn = (x: number, y: number) => ({ x: x * Math.cos(0.3) - y * Math.sin(0.3) + 300, y: x * Math.sin(0.3) + y * Math.cos(0.3) + 100 });
    const turned = plan({ room: [turn(0, 0), turn(600, 0), turn(600, 400), turn(0, 400)] });
    expect(planRoom(turned)!.edges.map((e) => e.way)).toEqual([0, 1, 2, 3]);
    const p = turn(300, 5);
    const now = put({ plan: turned, design }, "tv", p.x, p.y);
    expect(at(now, "tv")).toMatchObject({ side: "front", alongMm: 3000 });
    expect(at(now, "tv")!.angle).toBeCloseTo(17.19, 1);
    // An L: two walls face down. The device stays on the one it was put on.
    const l = plan({ room: [{ x: 100, y: 100 }, { x: 700, y: 100 }, { x: 700, y: 500 }, { x: 400, y: 500 }, { x: 400, y: 300 }, { x: 100, y: 300 }] });
    const both = put(put({ plan: l, design }, "tv", 420, 110), "cam", 200, 295);
    expect(at(both, "cam")).toMatchObject({ side: "back", alongMm: 5000, x: 200 });
    expect(at(both, "cam")!.y).toBeLessThan(300);
  });

  it("keeps an outline inside the room's corners", () => {
    const to = landing(start.plan, { widthMm: 1000, depthMm: 100, heightMm: 100, typical: false }, { x: 105, y: 101, angle: 0 }, 30);
    expect([to.x, to.y]).toEqual([150, 105]);
  });

  it("takes devices along when the plan's scale or file changes", () => {
    const now = put(put(start, "tv", 400, 110), "fb", 300, 300);
    const rescaled = carryPlan(now.plan, { ...plan(), mmPerUnit: 20 }, now.design, none);
    expect(planDevices(rescaled.plan, rescaled.design, none).placed.map((p) => [p.key, p.x])).toEqual([["tv", 400], ["fb", 300]]);
    expect(rescaled.design.sketch.wallLengthsMm!.front).toBe(12000);
    const other = plan({ key: "k2", mmPerUnit: 5, room: [{ x: 0, y: 0 }, { x: 1200, y: 0 }, { x: 1200, y: 800 }, { x: 0, y: 800 }] });
    const swapped = carryPlan(now.plan, other, now.design, none);
    expect(planDevices(swapped.plan, swapped.design, none).placed.map((p) => [p.key, p.x, p.y].slice(0, 2))).toEqual([["tv", 600], ["fb", 400]]);
  });

  it("keeps devices as far from the corner of the room on a file that takes another's place, once its room is picked and its scale is set", () => {
    const now = put(put(start, "tv", 400, 110), "fb", 300, 300);
    const spots = (p: Placing) => p.plan.placed!.map((x) => [x.key, Math.round(x.x), Math.round(x.y)]);
    // It lands whole, at a guess.
    const whole = plan({ key: "k2", mmPerUnit: 20, unscaled: true, width: 2000, height: 2000, crop: { x: 0, y: 0, width: 2000, height: 2000 }, room: [] });
    const landed = carryPlan(now.plan, whole, now.design, none);
    const from = (p: Placing) => ({ from: now.plan, placed: p.plan.placed });
    const room = [{ x: 1000, y: 500 }, { x: 1300, y: 500 }, { x: 1300, y: 700 }, { x: 1000, y: 700 }];
    const picked = carryReplaced(from(landed), landed.plan, { ...whole, key: "k3", room, crop: { x: 990, y: 490, width: 320, height: 220 } }, landed.design, none);
    expect(spots(picked).at(-1)).toEqual(["fb", 1100, 600]);
    const scaled = carryReplaced(from(picked), picked.plan, { ...picked.plan, mmPerUnit: 10, unscaled: undefined }, picked.design, none);
    expect(spots(scaled).at(-1)).toEqual(["fb", 1200, 700]);
    expect(scaled.plan.front).toBe(now.plan.front);
    // Moved by hand, it stays where it was put on the drawing.
    const moved = put(picked, "fb", 1050, 550);
    expect(spots(carryReplaced(from(picked), moved.plan, { ...moved.plan, mmPerUnit: 10, unscaled: undefined }, moved.design, none))).toEqual(spots(moved));
  });

  it("turns one that stands free", () => {
    expect(at(turnOnPlan(put(start, "fb", 300, 300), "fb"), "fb")!.angle).toBe(90);
  });

  it("works on a plan nobody has outlined", () => {
    const now = put({ plan: plan({ room: [] }), design }, "tv", 420, 110);
    expect(at(now, "tv")).toMatchObject({ x: 420, y: 110 });
    expect(now.design).toBe(design);
  });
});

describe("saving positions alone", () => {
  it("sends only what moved, and says what was cleared", () => {
    const now = put(start, "tv", 420, 110);
    const patch = placesPatch(design, now.design);
    expect(Object.keys(patch.objects!)).toEqual(["tv"]);
    expect(applyPlaces(design, patch)).toEqual(now.design);
    const off = takeOffPlan(now, "tv");
    const more = placesPatch(now.design, off.design);
    expect(more).toEqual({ objects: { tv: { alongWallMm: null } } });
    expect(applyPlaces(design, mergePlaces(patch, more))).toEqual(off.design);
    expect(applyPlaces({ ...design, objects: [] }, patch).objects).toEqual([]);
  });
});

describe("devices on a ceiling plan", () => {
  const above = (now: Placing) => planDevices(now.plan, now.design, none, undefined, "ceiling");

  it("lists only what is on the ceiling, a unit at a time", () => {
    const { items, ceiling } = above(start);
    expect(items.map((i) => [i.ref, i.left])).toEqual([["CS", ["cs", "cs#2", "cs#3", "cs#4"]]]);
    expect(ceiling).toBe(0);
  });

  it("leaves a device right where it is put, also next to a wall, and off the floor plan", () => {
    const now = put(start, "cs#2", 420, 104);
    expect(above(now).placed).toMatchObject([{ key: "cs#2", x: 420, y: 104 }]);
    expect(now.design).toBe(start.design);
    expect(at(now, "cs#2")).toBeUndefined();
    expect(above(takeOffPlan(now, "cs#2")).placed).toEqual([]);
  });

  it("takes the places over from another page, going by the room", () => {
    const floor = put(start, "tv", 420, 110).plan;
    // The same room at twice the size, 50 further.
    const page = { ...put(start, "cs", 0, 0).plan, key: "k2", mmPerUnit: 5, room: plan().room.map((p) => ({ x: p.x * 2 + 50, y: p.y * 2 + 50 })), placed: [{ key: "cs", x: 850, y: 650, angle: 0 }] };
    const now = takeCeiling(floor, page, design, none);
    expect(now.placed!.map((p) => [p.key, p.x, p.y])).toEqual([["tv", 420, 103.8], ["cs", 400, 300]]);
    expect(now.key).toBe("k");
  });
});

describe("a plan with more than one room, or without a scale", () => {
  const next = [{ x: 720, y: 100 }, { x: 900, y: 100 }, { x: 900, y: 500 }, { x: 720, y: 500 }];
  it("holds a device to a wall of another room, without an elevation for it", () => {
    const now = put({ ...start, plan: plan({ moreRooms: [{ room: next }] }) }, "tv", 800, 110);
    expect(at(now, "tv")).toMatchObject({ x: 800, y: 103.8, angle: 0 });
    expect(now.plan.front).toBeUndefined();
    expect(now.design.sketch.wallLengthsMm).toBeUndefined();
  });
  it("gives no wall lengths until the scale is set, and then the right ones", () => {
    const now = put({ ...start, plan: plan({ unscaled: true }) }, "tv", 420, 110);
    expect(now.design.sketch.wallLengthsMm).toBeUndefined();
    const scaled = carryPlan(now.plan, { ...now.plan, mmPerUnit: 5, unscaled: undefined }, now.design, none);
    expect(scaled.design.sketch.wallLengthsMm).toMatchObject({ front: 3000, left: 2000 });
    expect(at(scaled, "tv")).toMatchObject({ x: 420, alongMm: 1600 });
  });

  it("puts the plan's doors and windows on the elevation of their wall, from its left corner as you face it", () => {
    const openings = [
      { kind: "door" as const, a: { x: 200, y: 100 }, b: { x: 290, y: 100 } }, // top wall, the front
      { kind: "window" as const, a: { x: 700, y: 400 }, b: { x: 700, y: 250 } }, // right wall
      { kind: "gap" as const, a: { x: 150, y: 500 }, b: { x: 250, y: 500 } }, // bottom wall, the back: left is east
    ];
    expect(planWallOpenings(plan({ front: 0, openings }), design)).toEqual({
      front: [{ kind: "door", fromMm: 1000, toMm: 1900 }],
      right: [{ kind: "window", fromMm: 1500, toMm: 3000 }],
      back: [{ kind: "gap", fromMm: 4500, toMm: 5500 }],
    });
    // A wall the flowmap measured longer stretches them with it; no front or no scale, and there are none.
    const longer = { ...design, sketch: { ...design.sketch, wallLengthsMm: { front: 12000 } } };
    expect(planWallOpenings(plan({ front: 0, openings }), longer).front).toEqual([{ kind: "door", fromMm: 2000, toMm: 3800 }]);
    expect(planWallOpenings(plan({ openings }), design)).toEqual({});
    expect(planWallOpenings(plan({ front: 0, openings, unscaled: true }), design)).toEqual({});
  });
});
