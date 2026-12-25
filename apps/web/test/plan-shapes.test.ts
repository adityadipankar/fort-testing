import { describe, expect, it } from "vitest";
import { closedShapes, extrasOf, goneFrom, keptPart, quarterCircles, shapesIn, shapesInside, shapesLike, splitPath, writePlanShapes, type PlanShapes } from "../src/drawings/planShapes";

describe("a page's lines, one by one", () => {
  it("takes a path apart where each shape starts, and lines further, at every move", () => {
    const d = "M10 10l5 0m5 5l0-5zM100 100l-20 30";
    expect(splitPath(d, false)).toEqual([
      { d: "M10 10l5 0m5 5l0-5z", box: [10, 10, 20, 15] },
      { d: "M100 100l-20 30", box: [80, 100, 100, 130] },
    ]);
    // Each says where it starts, as the one before it may be gone.
    expect(splitPath(d, true).map((s) => s.d)).toEqual(["M10 10l5 0", "M20 15l0-5z", "M100 100l-20 30"]);
  });

  it("closes back to where the shape started", () => {
    expect(splitPath("M10 10l5 0l0 5zm1 1l1 0", true)[1]).toEqual({ d: "M11 11l1 0", box: [11, 11, 12, 11] });
  });

  const line = (x: number, look = "thin"): PlanShapes["shapes"][number] => ({ style: `fill="none" stroke-width="${look}"`, d: `M${x} 100l0 100`, wrap: "", box: [x, 100, x, 200], look, line: 1, words: false });
  const page: PlanShapes = { width: 100, height: 50, steps: 10, open: "<svg>", defs: "", shapes: [line(100), line(200), line(300, "thick"), { ...line(400), wrap: '<g clip-path="url(#c1)">' }] };

  it("writes what is kept, alike ones together, inside their clips", () => {
    expect(writePlanShapes(page, new Set([0]))).toBe('<svg><path fill="none" stroke-width="thin" d="M200 100l0 100"/><path fill="none" stroke-width="thick" d="M300 100l0 100"/><g clip-path="url(#c1)"><path fill="none" stroke-width="thin" d="M400 100l0 100"/></g></svg>');
    expect(writePlanShapes(page, new Set([2, 3]))).toContain('d="M100 100l0 100M200 100l0 100"/></svg>');
  });

  it("picks by box, by look, and knows what is left", () => {
    expect(shapesIn(page, new Set(), { x: 35, y: 25 }, { x: 15, y: 5 })).toEqual([1, 2]);
    // Touching a part of one is enough.
    expect(shapesIn(page, new Set(), { x: 15, y: 15 }, { x: 25, y: 18 })).toEqual([1]);
    expect(shapesIn(page, new Set(), { x: 21, y: 15 }, { x: 29, y: 18 })).toEqual([]);
    expect([...shapesLike(page, new Set([1]), new Set([0]))]).toEqual([0, 3]);
    expect(keptPart(page, new Set([0, 3]))).toEqual({ x: 19, y: 9, width: 12, height: 12 });
    expect(keptPart(page, new Set([0, 1, 2, 3]))).toBeNull();
  });

  it("picks what a box touches, not what it only lies in the corner of", () => {
    const shape = (d: string, box: [number, number, number, number], style = `fill="none"`) => ({ ...line(0), d, box, style });
    const at = (s: PlanShapes["shapes"][number], x: number, y: number) => shapesIn({ ...page, shapes: [s] }, new Set(), { x, y }, { x: x + 2, y: y + 2 }).length === 1;
    const slope = shape("M100 100l200 200", [100, 100, 300, 300]);
    expect([at(slope, 19, 19), at(slope, 25, 12)]).toEqual([true, false]);
    // A quarter of a circle: the arc, not the straight way across.
    const swing = shape("M100 100c110 0 200 90 200 200", [100, 100, 300, 300]);
    expect([at(swing, 23.5, 15), at(swing, 19, 19)]).toEqual([true, false]);
    // An outline is only its lines. A fill is all of it, but for its holes.
    const ring = "M100 100l200 0l0 200l-200 0zm50 50l100 0l0 100l-100 0z";
    expect([at(shape(ring, [100, 100, 300, 300]), 12, 12), at(shape(ring, [100, 100, 300, 300]), 9, 20)]).toEqual([false, true]);
    const wall = shape(ring, [100, 100, 300, 300], `fill="#888" fill-rule="evenodd"`);
    expect([at(wall, 12, 12), at(wall, 19, 19)]).toEqual([true, false]);
    // The white behind the whole drawing isn't picked with what is on it.
    expect(at(shape("M0 0l1000 0l0 500l-1000 0z", [0, 0, 1000, 500], `fill="#fff"`), 20, 20)).toBe(false);
  });

  it("starts with furniture, text and dimensions off, by the names of their layers", () => {
    const on = (...layers: string[]) => ({ ...page, shapes: layers.map((layer, i) => ({ ...line(i), layer })) });
    const names = ["A-WALL", "A-FURN", "Cabinetry", "Dim @ 24", "Struc_Section_Dim", "A-ANNO-TEXT", "RoomLabels", "Staircase", "Doors", "Dimmer panels"];
    expect([...extrasOf(on(...names))].map((i) => names[i])).toEqual(["A-FURN", "Cabinetry", "Dim @ 24", "Struc_Section_Dim", "A-ANNO-TEXT", "RoomLabels"]);
    expect(extrasOf(on("Text", "Dims")).size).toBe(0);
    expect(extrasOf(page).size).toBe(0);
  });

  it("knows what is gone from the page in what was kept of it", () => {
    const kept = { ...page, shapes: [page.shapes[1]!, page.shapes[3]!] };
    expect(goneFrom(page, kept)).toEqual(new Set([0, 2]));
    expect(goneFrom(kept, page)).toBeNull();
  });

  it("finds the shapes that close, with every corner, and not a line that ends elsewhere", () => {
    const shape = (d: string): PlanShapes["shapes"][number] => ({ ...line(0), d, box: [0, 100, 200, 300] });
    const all = closedShapes({ ...page, shapes: [shape("M100 100l200 0l0 200l-200 0z"), shape("M400 100l100 0l100 0l0 200l-200 0l0-200"), shape("M700 100l200 0l0 200l-200 0")] });
    expect(all).toEqual([
      [{ x: 10, y: 10 }, { x: 30, y: 10 }, { x: 30, y: 30 }, { x: 10, y: 30 }],
      [{ x: 40, y: 10 }, { x: 60, y: 10 }, { x: 60, y: 30 }, { x: 40, y: 30 }],
    ]);
  });

  describe("cleaning up a room", () => {
    // A room 60 by 40 page units, its inside faces from (10,10) to (70,50), on a page in tenths.
    const ring = [{ x: 10, y: 10 }, { x: 70, y: 10 }, { x: 70, y: 50 }, { x: 10, y: 50 }];
    const shape = (d: string, more: Partial<PlanShapes["shapes"][number]> = {}): PlanShapes["shapes"][number] => {
      const box = splitPath(d, false).reduce((b, s) => [Math.min(b[0], s.box[0]), Math.min(b[1], s.box[1]), Math.max(b[2], s.box[2]), Math.max(b[3], s.box[3])] as typeof s.box, [Infinity, Infinity, -Infinity, -Infinity] as PlanShapes["shapes"][number]["box"]);
      return { style: 'fill="none" stroke-width="1"', d, wrap: "", box, look: "thin", line: 1, words: false, ...more };
    };
    // A door swinging into the room from a hinge on the top wall: a quarter circle in short lines, and its leaf.
    const swing = Array.from({ length: 11 }, (_, i) => ({ x: 300 + 90 * Math.cos((Math.PI / 2) * (1 - i / 10)), y: 100 + 90 * Math.sin((Math.PI / 2) * (1 - i / 10)) }));
    const arc = `M${swing[0]!.x} ${swing[0]!.y}` + swing.slice(1).map((p, i) => `l${(p.x - swing[i]!.x).toFixed(3)} ${(p.y - swing[i]!.y).toFixed(3)}`).join("");
    const shapes = [
      shape("M100 100l600 0"), // 0 the top wall's inside face
      shape("M100 100l0 400l600 0l0-400"), // 1 the other three
      shape("M300 250l100 0l0 60l-100 0z"), // 2 a table
      shape("M100 300l60 0l0 80l-60 0z"), // 3 a cabinet against the left wall
      shape("M50 480l170 0", { look: "dim" }), // 4 a dimension line that runs out through the wall
      shape("M120 480l580 0", { look: "dim" }), // 5 one that stays within
      shape("M120 480l0 100", { look: "dim" }), // 6 one that runs out
      { ...shape("M400 400l40 0l0 20l-40 0z"), style: null, words: true }, // 7 the room's name
      shape(arc), // 8 the door's swing
      shape("M300 100l0 90"), // 9 its leaf
      shape("M500 200l20 0", { group: "chair", nth: 0 }), // 10 a chair block, in pieces
      shape("M500 200l0 20", { group: "chair", nth: 1 }), // 11
      shape("M650 450l40 0", { group: "plant", nth: 0 }), // 12 a block that reaches out through the wall
      shape("M650 450l0 60", { group: "plant", nth: 1 }), // 13
      shape("M800 200l50 0l0 50l-50 0z"), // 14 next door
      shape("M100 400l100 100"), // 15 a hatch line across the corner, from one wall to the next
    ];
    const page: PlanShapes = { width: 100, height: 80, steps: 10, open: "<svg>", defs: "", shapes };
    it("finds the door's swing with the shapes that draw it", () => {
      const doors = quarterCircles(page, new Set());
      expect(doors).toHaveLength(1);
      expect(doors[0]!.of).toEqual([8]);
      expect(doors[0]!.center.x).toBeCloseTo(30, 2);
      expect(doors[0]!.center.y).toBeCloseTo(10, 2);
    });
    it("takes what lies wholly inside, and leaves the walls, the door and what reaches out", () => {
      expect(shapesInside(page, new Set(), [ring])).toEqual([2, 3, 5, 7, 10, 11, 15]);
    });
    it("leaves alone what is gone already, and finds nothing without a room", () => {
      expect(shapesInside(page, new Set([2, 3, 5, 7, 10, 11, 15]), [ring])).toEqual([]);
      expect(shapesInside(page, new Set(), [])).toEqual([]);
    });
    it("cleans each of several rooms", () => {
      expect(shapesInside(page, new Set(), [ring, [{ x: 78, y: 18 }, { x: 87, y: 18 }, { x: 87, y: 27 }, { x: 78, y: 27 }]])).toEqual([2, 3, 5, 7, 10, 11, 14, 15]);
    });
  });
});
