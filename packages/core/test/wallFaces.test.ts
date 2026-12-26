import { describe, expect, it } from "vitest";
import { dimOn, FloorPlan, placeOnPlan, placeOnWall, planDevices, planElevations, planWalls, RoomDesign, setWallLength, type Placing } from "../src";

const none = () => undefined;
const obj = (id: string, objectType: string, x: object = {}) => ({ id, ref: id.toUpperCase(), name: id, objectType, placement: { kind: "room" as const }, ...x });
const pts = (...xy: [number, number][]) => xy.map(([x, y]) => ({ x, y }));
/** At 10 mm to a unit. */
const plan = (room: { x: number; y: number }[], x: Partial<FloorPlan> = {}): FloorPlan => FloorPlan.parse({ key: "k", width: 1000, height: 800, crop: { x: 0, y: 0, width: 1000, height: 800 }, mmPerUnit: 10, room, ...x });
const design = RoomDesign.parse({ objects: [obj("tv", "flat_panel_display"), obj("cam", "ptz_camera"), obj("wp", "wall_plate", { bomQuantity: 2 })] });
const put = (now: Placing, key: string, x: number, y: number) => placeOnPlan(now, key, { x, y, angle: 0 }, 30, none);
const on = (now: Placing) => planElevations(now.plan, now.design, none).walls.map((w) => [w.key, w.label, w.lengthMm, w.devices.map((d) => `${d.id}#${d.unit}@${d.xMm}`)]);
const at = (now: Placing, key: string) => planDevices(now.plan, now.design, none).placed.find((p) => p.key === key)!;
/** 6 m across the top; the right side steps in 2 m, halfway down. */
const L = pts([100, 100], [700, 100], [700, 300], [500, 300], [500, 500], [100, 500]);
/** Open to the top between two arms, so two walls that face left are level with each other. */
const U = pts([100, 100], [300, 100], [300, 400], [500, 400], [500, 100], [700, 100], [700, 600], [100, 600]);

describe("every wall of a floor plan", () => {
  it("has one to a side in a plain room, by its own name", () => {
    const walls = planWalls(plan(pts([100, 100], [700, 100], [700, 500], [100, 500]), { front: 0 }), design);
    expect(walls.map((w) => [w.key, w.label, w.lengthMm, w.whole])).toEqual([["front", "Front wall", 6000, true], ["back", "Back wall", 6000, true], ["left", "Left wall", 4000, true], ["right", "Right wall", 4000, true]]);
    expect(planWalls(plan(L), design)).toEqual([]);
    expect(planWalls(plan(L, { front: 0, unscaled: true }), design)).toEqual([]);
  });

  it("numbers the walls that face the same way, from left to right as you face them", () => {
    const walls = planWalls(plan(L, { front: 0 }), design);
    expect(walls.map((w) => [w.label, w.lengthMm, w.fromMm])).toEqual([["Front wall", 6000, 0], ["Back wall 1", 2000, 0], ["Back wall 2", 4000, 2000], ["Left wall", 4000, 0], ["Right wall 1", 2000, 0], ["Right wall 2", 2000, 2000]]);
  });

  it("measures a device from the corner of its own wall, and moves it there on the plan", () => {
    let now = put({ plan: plan(L), design }, "tv", 400, 105);
    now = put(now, "cam", 495, 450);
    expect(on(now)).toEqual([["front", "Front wall", 6000, ["tv#1@3000"]], ["right:2", "Right wall 2", 2000, ["cam#1@1500"]]]);
    expect(now.design.objects[1]).toMatchObject({ wall: "right", alongWallMm: 3500 });
    const wall = planWalls(now.plan, now.design).find((w) => w.key === "right:2")!;
    now = placeOnWall(now, wall, "cam", { alongWallMm: 1234, heightAffMm: 1900 }, none);
    expect(on(now)[1]).toEqual(["right:2", "Right wall 2", 2000, ["cam#1@1234"]]);
    expect(at(now, "cam").y).toBeCloseTo(423.4, 5);
    expect(now.design.objects[1]!.heightAffMm).toBe(1900);
    // Only its height: it stays where it is.
    expect(placeOnWall(now, wall, "cam", { heightAffMm: 1000 }, none).plan).toBe(now.plan);
  });

  it("tells walls apart that are level with each other", () => {
    let now = put({ plan: plan(U), design }, "tv", 400, 595);
    const { front } = now.plan;
    expect(front).toBe(2);
    const facing = () => planWalls(now.plan, now.design).filter((w) => w.edges[0]!.out.x > 0.9);
    expect(facing()).toHaveLength(2);
    for (const wall of facing()) {
      now = placeOnWall(now, wall, "cam", { alongWallMm: 1000 }, none);
      expect(planElevations(now.plan, now.design, none).walls.find((w) => w.devices.some((d) => d.id === "cam"))!.key).toBe(wall.key);
      expect(at(now, "cam").angle).toBe(90);
    }
  });

  it("keeps a wall whole past a column, a shallow step and a gap", () => {
    // A column of 40 × 20 cm in the top wall, and a gap in the bottom one.
    const room = pts([100, 100], [300, 100], [300, 120], [340, 120], [340, 100], [700, 100], [700, 500], [500, 500], [400, 500], [100, 500]);
    const p = plan(room, { front: 0, walls: room.map((_, i) => (i === 7 ? 0 : 15)) });
    const walls = planWalls(p, design);
    expect(walls.filter((w) => w.side === "front").map((w) => [w.label, w.lengthMm])).toEqual([["Front wall", 6000]]);
    expect(walls.filter((w) => w.side === "left").map((w) => w.label)).toEqual(["Left wall", "Left wall 2"]);
    const now = put({ plan: p, design }, "cam", 200, 495);
    expect(planElevations(now.plan, now.design, none).walls).toMatchObject([{ key: "back", lengthMm: 6000, openings: [{ kind: "gap", fromMm: 2000, toMm: 3000 }] }]);
  });

  it("draws a slanted wall at its own length", () => {
    const now = put({ plan: plan(pts([100, 100], [500, 100], [700, 200], [700, 500], [100, 500]), { front: 0 }), design }, "cam", 600, 155);
    const [wall] = planElevations(now.plan, now.design, none).walls;
    expect([wall!.key, wall!.lengthMm]).toEqual(["front:2", 2236]);
    expect(Math.abs(wall!.devices[0]!.xMm - 1118)).toBeLessThan(40);
  });

  it("puts doors and windows on their own wall", () => {
    const p = plan(L, { front: 0, openings: [{ kind: "door", a: { x: 500, y: 350 }, b: { x: 500, y: 440 } }, { kind: "window", a: { x: 700, y: 150 }, b: { x: 700, y: 250 } }] });
    let now = put({ plan: p, design }, "cam", 495, 480);
    now = put(now, "wp", 695, 120);
    expect(planElevations(now.plan, now.design, none).walls.map((w) => [w.key, w.openings])).toEqual([
      ["right", [{ kind: "window", fromMm: 500, toMm: 1500 }]],
      ["right:2", [{ kind: "door", fromMm: 500, toMm: 1400 }]],
    ]);
  });

  it("has the walls of the other rooms on the drawing", () => {
    const p = plan(pts([100, 100], [400, 100], [400, 400], [100, 400]), { front: 0, moreRooms: [{ room: pts([450, 100], [900, 100], [900, 400], [450, 400]) }] });
    let now = put({ plan: p, design }, "tv", 250, 105);
    now = put(now, "cam", 500, 105);
    now = put(now, "wp#2", 895, 200);
    expect(on(now).map(([key, label, , list]) => [key, label, list])).toEqual([
      ["front", "Front wall", ["tv#1@1500"]],
      ["r2:front", "Front wall, room 2", ["cam#1@500"]],
      ["r2:right", "Right wall, room 2", ["wp#2@1000"]],
    ]);
    const wall = planWalls(now.plan, now.design).find((w) => w.key === "r2:front")!;
    now = placeOnWall(now, wall, "cam", { alongWallMm: 2000 }, none);
    expect(on(now)[1]![3]).toEqual(["cam#1@2000"]);
    expect(now.design.objects[1]!.alongWallMm).toBeUndefined();
  });

  it("shows a device nobody has put along its side on the longest wall there, as not set", () => {
    const d = { ...design, objects: design.objects.map((o) => (o.id === "cam" ? { ...o, wall: "back" as const, mount: "wall" as const } : o)) };
    const { walls, unplaced } = planElevations(plan(L, { front: 0 }), d, none);
    expect(walls.map((w) => [w.key, w.devices[0]!.xSet, w.devices[0]!.xMm])).toEqual([["back:2", false, 2000]]);
    expect(unplaced.map((o) => o.id)).toEqual(["tv", "wp"]);
  });

  it("goes by a length typed for a wall that is alone on its side", () => {
    const now = put({ plan: plan(L), design }, "tv", 400, 105);
    expect(on({ ...now, design: setWallLength(now.design, "front", 6100) })[0]![2]).toBe(6100);
  });

  it("keeps each wall's dimensions on its own sheet", () => {
    expect([dimOn({ wall: "left" }, { wall: "left" }), dimOn({ wall: "left" }, { wall: "left", on: "left:2" }), dimOn({ wall: "left", on: "left:2" }, { wall: "left", on: "left:2" })]).toEqual([true, false, true]);
  });
});
