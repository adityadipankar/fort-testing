import { describe, expect, it } from "vitest";
import { doorsInWalls, quarterCircle, type PlanArc, type Point } from "../src";

/** 6 x 4 m, at 10 mm to a unit. */
const room: Point[] = [{ x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 400 }, { x: 0, y: 400 }];
const turn = (x: number, y: number, r: number, from: number, to: number, n = 8): Point[] => Array.from({ length: n + 1 }, (_, i) => ((from + ((to - from) * i) / n) * Math.PI) / 180).map((a) => ({ x: x + r * Math.cos(a), y: y + r * Math.sin(a) }));
const arc = (x: number, y: number, r: number, from: number, to: number, open?: 0 | 1): PlanArc => ({ ...quarterCircle(turn(x, y, r, from, to))!, ...(open === undefined ? {} : { open }) });
const doors = (...arcs: PlanArc[]) => doorsInWalls(arcs, room, 10).map((d) => ({ ...d, a: [Math.round(d.a.x), Math.round(d.a.y)], b: [Math.round(d.b.x), Math.round(d.b.y)] }));

describe("doors read from their swings", () => {
  it("knows a quarter circle from any other line", () => {
    const q = quarterCircle(turn(100, 50, 90, 0, 90))!;
    expect([q.center.x, q.center.y].map(Math.round)).toEqual([100, 50]);
    expect(quarterCircle(turn(100, 50, 90, 0, 180))).toBeNull();
    expect(quarterCircle(turn(100, 50, 90, 0, 40))).toBeNull();
    // The long way round has the same two ends.
    expect(quarterCircle(turn(100, 50, 90, 90, 360, 16))).toBeNull();
    expect(quarterCircle([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 9, y: 0 }, { x: 20, y: 0 }])).toBeNull();
  });

  it("puts a door where the leaf shuts, with its hinge and its way of opening", () => {
    // Hinge at 100 on the top wall, shut to the right, opening into the room.
    expect(doors(arc(100, 0, 90, 0, 90))).toEqual([{ kind: "door", a: [100, 0], b: [190, 0] }]);
    expect(doors(arc(190, 0, 90, 180, 90))).toEqual([{ kind: "door", a: [100, 0], b: [190, 0], flipX: true }]);
    // Out of the room, from the back of a thick wall.
    expect(doors(arc(100, -20, 90, 0, -90, 1))).toEqual([{ kind: "door", a: [100, 0], b: [190, 0], flipY: true }]);
  });

  it("leaves out what is no door of this room", () => {
    // In the middle of the floor, too small, and too big.
    expect(doors(arc(300, 200, 90, 0, 90), arc(100, 0, 20, 0, 90), arc(100, 0, 250, 0, 90))).toEqual([]);
    // The next room's door, in line with this wall when open.
    expect(doors(arc(610, 100, 90, 90, 0, 0))).toEqual([]);
    expect(doors(arc(610, 100, 90, 0, 90))).toEqual([]);
  });

  it("takes one drawn twice for one door, and two leaves for two", () => {
    expect(doors(arc(100, 0, 90, 0, 90), arc(101, -2, 90, 0, 90))).toHaveLength(1);
    expect(doors(arc(100, 0, 80, 0, 90), arc(260, 0, 80, 180, 90))).toHaveLength(2);
  });
});
