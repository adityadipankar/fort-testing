import { describe, expect, it } from "vitest";
import {
  RoomDesign,
  UNSCALED_PLAN_WIDTH_MM,
  backgroundBounds,
  calibrateBackground,
  ceilingSpeakerRadiusMm,
  coverageGeometry,
  coverageOf,
  removeBackground,
  setBackground,
} from "../src";

const file = { key: "plans/p1/a.png", name: "Level 4.pdf", page: 1, widthPx: 2000, heightPx: 1000 };

describe("imported floor plan", () => {
  it("lays a new plan out unscaled at the origin, locked", () => {
    const d = setBackground(RoomDesign.parse({}), file);
    const bg = d.sketch.background!;
    expect(bg.locked).toBe(true);
    expect(bg.scaled).toBe(false);
    expect(backgroundBounds(bg)).toEqual({ minX: 0, minY: 0, maxX: UNSCALED_PLAN_WIDTH_MM, maxY: UNSCALED_PLAN_WIDTH_MM / 2 });
    // It survives a save round trip.
    expect(RoomDesign.parse(JSON.parse(JSON.stringify(d))).sketch.background).toEqual(bg);
  });

  it("sets the scale from two points and a distance, keeping the first point in place", () => {
    const d = setBackground(RoomDesign.parse({}), file);
    // 1000 px apart on the image = 10 000 mm unscaled; really 25 m.
    const a = { x: 2000, y: 1000 };
    const b = { x: 12000, y: 1000 };
    const next = calibrateBackground(d, a, b, 25000, false).sketch.background!;
    expect(next.scaled).toBe(true);
    expect(next.mmPerPx).toBeCloseTo(25);
    expect(next.widthPx * next.mmPerPx).toBeCloseTo(50000);
    // Point a was image pixel (200, 100); it is still at a.
    expect(next.origin.x + 200 * next.mmPerPx).toBeCloseTo(a.x);
    expect(next.origin.y + 100 * next.mmPerPx).toBeCloseTo(a.y);
  });

  it("can resize what is drawn on the plan with it", () => {
    let d = RoomDesign.parse({
      sketch: { shapes: [{ id: "s", kind: "rectangle", points: [{ x: 0, y: 0 }, { x: 1000, y: 1000 }] }] },
      areas: [{ id: "f", name: "Floor", kind: "floor", shapeId: "s" }],
      objects: [{ id: "o", ref: "SP-01", name: "Speaker", objectType: "ceiling_speaker", placement: { kind: "area", areaId: "f", position: { x: 500, y: 500 } } }],
    });
    d = setBackground(d, file);
    const kept = calibrateBackground(d, { x: 0, y: 0 }, { x: 1000, y: 0 }, 2000, false);
    expect(kept.sketch.shapes[0]!.points[1]).toEqual({ x: 1000, y: 1000 });
    const moved = calibrateBackground(d, { x: 0, y: 0 }, { x: 1000, y: 0 }, 2000, true);
    expect(moved.sketch.shapes[0]!.points[1]).toEqual({ x: 2000, y: 2000 });
    expect(moved.objects[0]!.placement).toMatchObject({ position: { x: 1000, y: 1000 } });
  });

  it("keeps the place and real size when a plan is replaced", () => {
    const d = calibrateBackground(setBackground(RoomDesign.parse({}), file), { x: 0, y: 0 }, { x: 1000, y: 0 }, 500, false);
    const r = setBackground(d, { ...file, key: "plans/p1/b.png", widthPx: 4000, heightPx: 2000 }).sketch.background!;
    expect(r.widthPx * r.mmPerPx).toBeCloseTo(d.sketch.background!.widthPx * d.sketch.background!.mmPerPx);
    expect(r.scaled).toBe(true);
    expect(removeBackground(d).sketch.background).toBeNull();
  });
});

describe("coverage", () => {
  const obj = (objectType: string, mount: string, extra: Record<string, unknown> = {}) =>
    RoomDesign.parse({
      objects: [{ id: "o", ref: "X-01", name: "X", objectType, mount, placement: { kind: "area", areaId: "a", position: { x: 0, y: 0 } }, ...extra }],
    }).objects[0]!;

  it("only speakers and cameras out in the room have coverage", () => {
    expect(coverageOf(obj("flat_panel_display", "wall"))).toBeNull();
    expect(coverageOf(obj("amplifier", "rack"))).toBeNull();
    expect(coverageOf(obj("ptz_camera", "wall"))?.shape).toBe("cone");
    expect(coverageOf(obj("ceiling_speaker", "ceiling"))?.shape).toBe("circle");
    expect(coverageOf(obj("ceiling_speaker", "wall"))?.shape).toBe("cone");
  });

  it("a ceiling speaker covers a circle at ear height", () => {
    // 90° from 2.7 m down to 1.2 m ears: 1.5 m radius.
    expect(ceilingSpeakerRadiusMm(90)).toBeCloseTo(1500);
    const g = coverageGeometry(obj("ceiling_speaker", "ceiling", { heightAffMm: 3200 }));
    expect(g).toMatchObject({ shape: "circle" });
    expect(g?.shape === "circle" && g.radiusMm).toBeCloseTo(2000);
  });

  it("a camera's cone points where it faces", () => {
    const g = coverageGeometry(obj("ptz_camera", "wall", { coverage: { angleDeg: 90, rangeMm: 1000, directionDeg: 90 } }));
    if (g?.shape !== "cone") throw new Error("expected a cone");
    // Facing right (90°): edges at 45° and 135°.
    expect(g.from.x).toBeCloseTo(Math.SQRT1_2 * 1000);
    expect(g.from.y).toBeCloseTo(-Math.SQRT1_2 * 1000);
    expect(g.to.y).toBeCloseTo(Math.SQRT1_2 * 1000);
    expect(coverageGeometry(obj("ptz_camera", "wall", { coverage: { hidden: true } }))).toBeNull();
  });
});

describe("saves from older app builds", () => {
  it("keep the saved plan and coverage when the incoming sketch leaves them out", async () => {
    const { keepNewerSketchFields } = await import("../src");
    const o = { id: "o", ref: "CA-01", name: "Cam", objectType: "ptz_camera", placement: { kind: "area", areaId: "a", position: { x: 0, y: 0 } } };
    const saved = setBackground(RoomDesign.parse({ objects: [{ ...o, coverage: { directionDeg: 90 } }] }), file);
    const old = RoomDesign.parse({ objects: [o] });
    const kept = keepNewerSketchFields(saved, old);
    expect(kept.sketch.background?.key).toBe(file.key);
    expect(kept.objects[0]!.coverage).toEqual({ directionDeg: 90 });
    expect(keepNewerSketchFields(saved, removeBackground(saved)).sketch.background).toBeNull();
  });
});
