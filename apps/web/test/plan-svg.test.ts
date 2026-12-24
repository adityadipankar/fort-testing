import { describe, expect, it } from "vitest";
import { grayOf, planSvg, type PlanSvgInput } from "../src/drawings/planSvg";

const OPS = Object.fromEntries(
  ["save", "restore", "transform", "setLineWidth", "setFillRGBColor", "setStrokeRGBColor", "clip", "constructPath", "stroke", "closeStroke", "fill", "eoFill", "fillStroke", "eoFillStroke", "closeFillStroke", "closeEOFillStroke", "endPath", "beginText", "setFont", "setTextMatrix", "showText", "beginMarkedContentProps", "endMarkedContent", "paintImageXObject"].map((k, i) => [k, i + 1]),
) as Record<string, number>;

const letter = { width: 500, fontChar: "A", unicode: "A" };
const fonts: Record<string, unknown> = {
  g_f1: { loadedName: "g_f1" },
  g_f2: { loadedName: "g_f2", missingFile: true },
  g_f1_path_A: { path: [0, 0, 0, 1, 1, 0, 1, 1, 1, 4] },
};
/** A 100 × 100 page, drawn from the bottom left as PDFs are. */
const draw = (steps: [string, ...unknown[]][], more: Partial<PlanSvgInput> = {}) =>
  planSvg({
    list: { fnArray: steps.map(([k]) => OPS[k]!), argsArray: steps.map(([, ...a]) => a) },
    ops: OPS,
    width: 100,
    height: 100,
    transform: [1, 0, 0, -1, 0, 100],
    objs: { get: () => ({ width: 4, height: 2 }) },
    commonObjs: { get: (id) => fonts[id] ?? null },
    ...more,
  });
const line = (x: number): [string, ...unknown[]] => ["constructPath", OPS.stroke, [[0, x, 10, 1, x, 90]], null];

describe("a PDF page as its own lines", () => {
  it("puts points where they are on the page, and lines that look alike in one path", () => {
    const { svg, shapes } = draw([["setLineWidth", 0], line(10), line(20)]);
    expect(shapes).toBe(2);
    expect(svg).toContain('viewBox="0 0 5000 5000"');
    // 50 steps to a point: x 10, from 90 down the page up to 10.
    expect(svg).toContain('d="M500 4500l0-4000M1000 4500l0-4000"');
    // "As thin as it goes" still prints.
    expect(Number(/stroke-width="(\d+)"/.exec(svg)![1])).toBeGreaterThan(0);
  });

  it("is in shades of gray", () => {
    expect(grayOf("#ffffff")).toBeCloseTo(1);
    const { svg } = draw([["setStrokeRGBColor", "#ff0000"], line(10)]);
    expect(svg).toContain('stroke="#4c4c4c"');
  });

  it("writes letters as shapes, and as words when the file leaves the font out", () => {
    const text = (font: string): [string, ...unknown[]][] => [["beginText"], ["setFont", font, 10], ["setTextMatrix", [1, 0, 0, 1, 10, 10]], ["showText", [letter, letter]]];
    const shaped = draw(text("g_f1"));
    expect(shaped.shapes).toBe(2);
    expect(shaped.svg).not.toContain("<text");
    // The second letter starts half of 10 points on.
    expect(shaped.svg).toMatch(/M500 4500.*M750 4500/);
    expect(draw(text("g_f2")).svg).toMatch(/<text [^>]*>AA<\/text>/);
  });

  it("clips, and leaves out hidden layers and what is off the page", () => {
    const box = [0, 0, 0, 1, 50, 0, 1, 50, 50, 1, 0, 50, 4];
    expect(draw([["clip"], ["constructPath", OPS.endPath, [box], null], line(20)]).svg).toMatch(/<clipPath id="b0">.*clip-path="url\(#b0\)"/);
    expect(draw([["beginMarkedContentProps", "OC", "layer"], line(20), ["endMarkedContent"], line(30)], { visible: () => false }).shapes).toBe(1);
    expect(draw([line(400)]).shapes).toBe(0);
  });

  it("counts pictures, so a scan can be told from a drawing", () => {
    expect(draw([["paintImageXObject", "img"]], { image: () => "data:x" })).toMatchObject({ shapes: 0, images: 1 });
  });
});
