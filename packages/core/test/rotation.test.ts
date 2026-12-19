import { describe, expect, it } from "vitest";
import { formatRotation, normaliseDeg, rotateObject, ROTATION_STEP_DEG, setObjectRotation, snapRotation } from "../src/survey";
import type { DeviceObject, RoomDesign } from "../src/model";

const obj = (over: Partial<DeviceObject> = {}): DeviceObject =>
  ({ id: "o1", ref: "CAM-01", name: "Camera", objectType: "ptz_camera", placement: { kind: "room", position: { x: 0, y: 0 } }, notes: "", media: [], bomQuantity: 1, ports: [], ...over }) as DeviceObject;
const design = (o: DeviceObject) => ({ objects: [o] }) as unknown as RoomDesign;

describe("object rotation", () => {
  it("snaps to 22.5° steps", () => {
    expect(ROTATION_STEP_DEG).toBe(22.5);
    expect(snapRotation(20)).toBe(22.5);
    expect(snapRotation(70)).toBe(67.5);
    expect(snapRotation(-20)).toBe(337.5);
    expect(snapRotation(14, 12.5)).toBe(12.5);
  });
  it("pulls to right angles and diagonals", () => {
    expect(snapRotation(41)).toBe(45);
    expect(snapRotation(93)).toBe(90);
    expect(snapRotation(357)).toBe(0);
  });
  it("normalises and formats", () => {
    expect(normaliseDeg(450)).toBe(90);
    expect(formatRotation(37.5)).toBe("37.5°");
    expect(formatRotation(-90)).toBe("270°");
  });
  it("rotates an object and turns its coverage with it", () => {
    const d = rotateObject(design(obj({ coverage: { directionDeg: 180 } })), "o1");
    expect(d.objects[0]!.rotationDeg).toBe(90);
    expect(d.objects[0]!.coverage?.directionDeg).toBe(270);
    expect(setObjectRotation(d, "o1", 0).objects[0]!.rotationDeg).toBeUndefined();
  });
});

import { formatTurn, rotateShape } from "../src/survey";
import type { Shape } from "../src/model";

describe("area rotation", () => {
  const rect: Shape = { id: "s1", kind: "rectangle", points: [{ x: 0, y: 0 }, { x: 2000, y: 1000 }], closed: false, edgeLengthsMm: {} };
  const d = {
    sketch: { shapes: [rect], fixtures: [], annotations: [] },
    areas: [{ id: "a1", shapeId: "s1", name: "Wall", kind: "wall" }],
    objects: [obj({ placement: { kind: "area", areaId: "a1", position: { x: 1500, y: 500 } } })],
  } as unknown as RoomDesign;
  it("turns a rectangle into a polygon about its middle", () => {
    const s = rotateShape(d, "s1", 90).sketch.shapes[0]!;
    expect(s.kind).toBe("polygon");
    expect(s.closed).toBe(true);
    expect(s.points[0]!.x).toBeCloseTo(1500);
    expect(s.points[0]!.y).toBeCloseTo(-500);
  });
  it("turns the objects inside with it", () => {
    const o = rotateShape(d, "s1", 90).objects[0]!;
    expect(o.placement.kind === "area" && o.placement.position!.x).toBeCloseTo(1000);
    expect(o.placement.kind === "area" && o.placement.position!.y).toBeCloseTo(1000);
    expect(o.rotationDeg).toBe(90);
  });
  it("shows a turn with its direction", () => {
    expect(formatTurn(25)).toBe("+25°");
    expect(formatTurn(347.5)).toBe("−12.5°");
  });
});
