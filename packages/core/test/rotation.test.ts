import { describe, expect, it } from "vitest";
import { formatRotation, normaliseDeg, rotateObject, ROTATION_STEP_DEG, setObjectRotation, snapRotation } from "../src/survey";
import type { DeviceObject, RoomDesign } from "../src/model";

const obj = (over: Partial<DeviceObject> = {}): DeviceObject =>
  ({ id: "o1", ref: "CAM-01", name: "Camera", objectType: "ptz_camera", placement: { kind: "room", position: { x: 0, y: 0 } }, notes: "", media: [], bomQuantity: 1, ports: [], ...over }) as DeviceObject;
const design = (o: DeviceObject) => ({ objects: [o] }) as unknown as RoomDesign;

describe("object rotation", () => {
  it("snaps to 12.5° steps", () => {
    expect(ROTATION_STEP_DEG).toBe(12.5);
    expect(snapRotation(14)).toBe(12.5);
    expect(snapRotation(31)).toBe(25);
    expect(snapRotation(-12)).toBe(347.5);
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
