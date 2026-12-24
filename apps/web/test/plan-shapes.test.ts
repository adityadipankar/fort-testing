import { describe, expect, it } from "vitest";
import { extrasOf, goneFrom, keptPart, shapesIn, shapesLike, splitPath, writePlanShapes, type PlanShapes } from "../src/drawings/planShapes";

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
    // Half in the box is not in it.
    expect(shapesIn(page, new Set(), { x: 15, y: 15 }, { x: 35, y: 25 })).toEqual([]);
    expect([...shapesLike(page, new Set([1]), new Set([0]))]).toEqual([0, 3]);
    expect(keptPart(page, new Set([0, 3]))).toEqual({ x: 19, y: 9, width: 12, height: 12 });
    expect(keptPart(page, new Set([0, 1, 2, 3]))).toBeNull();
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
});
