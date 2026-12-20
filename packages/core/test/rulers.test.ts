import { describe, expect, it } from "vitest";
import { RoomDesign, addShape, moveShape, deleteGuide, emptyDesign, gridStepMm, keepNewerSketchFields, rulerTicks, setGuide, snapToGrid } from "../src";

describe("grid and rulers", () => {
  it("keeps grid dots at least 16 px apart", () => {
    expect(gridStepMm(0.2)).toBe(100);
    expect(gridStepMm(0.05)).toBe(500);
    expect(snapToGrid({ x: 1260, y: -40 }, 100)).toEqual({ x: 1300, y: 0 });
  });

  it("labels major ticks and fills minor ones between", () => {
    const t = rulerTicks(-150, 2100, 0.1);
    expect(t.major).toEqual([0, 1000, 2000]);
    expect(t.minor).toContain(100);
    expect(t.minor).not.toContain(1000);
  });

  it("adds, moves and deletes guides, and an older build keeps them", () => {
    let d = setGuide(emptyDesign(), { id: "g", axis: "x", at: 100 });
    d = setGuide(d, { id: "g", axis: "x", at: 250 });
    expect(d.sketch.guides).toEqual([{ id: "g", axis: "x", at: 250 }]);
    expect(keepNewerSketchFields(d, emptyDesign()).sketch.guides).toHaveLength(1);
    expect(deleteGuide(d, "g").sketch.guides).toEqual([]);
  });
});

describe("guides stay put", () => {
  it("survive moving an item and a save round trip through the schema", () => {
    let d = setGuide(emptyDesign(), { id: "g", axis: "y", at: 500 });
    d = addShape(d, { id: "s", kind: "rectangle", points: [{ x: 0, y: 0 }, { x: 100, y: 100 }], closed: false, edgeLengthsMm: {} });
    d = moveShape(d, "s", 50, 50);
    expect(RoomDesign.parse(JSON.parse(JSON.stringify(d))).sketch.guides).toEqual([{ id: "g", axis: "y", at: 500 }]);
  });
});
