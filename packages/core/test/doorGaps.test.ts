import { describe, expect, it } from "vitest";
import { doorGaps, type Sketch } from "../src";

const room = { id: "s1", kind: "rectangle" as const, points: [{ x: 0, y: 0 }, { x: 5000, y: 4000 }], closed: false, edgeLengthsMm: {} };
const sketch = (fixtures: Sketch["fixtures"]): Sketch => ({ shapes: [room], fixtures, annotations: [] });

describe("door gaps", () => {
  it("breaks the wall under a door on an edge", () => {
    expect(doorGaps(sketch([{ id: "d", kind: "door", position: { x: 1000, y: 0 }, rotationDeg: 0 }]), 50)).toEqual([[{ x: 1000, y: 0 }, { x: 1900, y: 0 }]]);
  });
  it("leaves walls alone for doors off an edge", () => {
    expect(doorGaps(sketch([{ id: "d", kind: "door", position: { x: 1000, y: 1000 }, rotationDeg: 0 }]), 50)).toEqual([]);
    // A window on a wall breaks it too, centred on its position.
    expect(doorGaps(sketch([{ id: "w", kind: "window", position: { x: 1000, y: 0 }, rotationDeg: 0 }]), 50)).toEqual([[{ x: 550, y: 0 }, { x: 1450, y: 0 }]]);
  });
});
