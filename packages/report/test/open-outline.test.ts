import { describe, expect, it } from "vitest";
import { hasWalls, isOpen, landing, nearestWall, openingsOnWalls, planRoom, wallLine } from "@signal/core";
import { cleanRoom, isClean, outerCorners, planPart, wallShapes } from "../src/index";

const L = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }];
const lone = L.slice(0, 2);
const same = (p: { x: number; y: number }) => p;
const plan = (room: typeof L, walls: number[], openings: any[] = []) => ({ room, walls, openings, mmPerUnit: 10, clean: true, crop: { x: 0, y: 0, width: 500, height: 400 } });
const frame = { x: 0, y: 0, width: 500, height: 400, perUnit: 1, scaleLabel: "" };

describe("an outline that is open", () => {
  it("has walls from one up, and a closed one from three", () => {
    expect(isOpen(plan(L, [20, 20, 0]))).toBe(true);
    expect(isOpen(plan(L, [20, 20, 20]))).toBe(false);
    expect([hasWalls(plan(lone, [20, 0])), hasWalls(plan(lone, [20, 20])), isClean(plan(lone, [20, 0]))]).toEqual([true, false, true]);
  });
  it("ends its walls square, with none on its open side", () => {
    expect(outerCorners(plan(L, [20, 30, 0]))).toEqual([{ x: 0, y: 0 }, { x: 0, y: -20 }, { x: 430, y: -20 }, { x: 430, y: 300 }, { x: 400, y: 300 }]);
    const { face, back } = wallShapes(plan(L, [20, 30, 0]), [], same, 1);
    expect(face).toBe("M400 300M0 0L0 0L400 0L400 300".replace("L0 0L400", "L0 0L400"));
    expect(back.endsWith("L400 300")).toBe(true);
    expect(back).not.toContain("Z");
  });
  it("puts a single wall on the side its corners say", () => {
    const at = (room: typeof L) => wallLine(room, 0)!.out.y;
    expect(at(lone)).toBe(-at([lone[1]!, lone[0]!]));
    expect(planPart(plan(lone, [20, 0]))).toEqual({ x: -20, y: -20, width: 440, height: 40 });
  });
  it("takes doors in its walls only, and cuts them out", () => {
    const door = { kind: "gap" as const, a: { x: 100, y: 0 }, b: { x: 200, y: 0 } };
    // Halfway along the open side.
    const beside = { kind: "gap" as const, a: { x: 160, y: 120 }, b: { x: 240, y: 180 } };
    const on = openingsOnWalls(plan(L, [20, 20, 0], [door, beside]));
    expect(on.map((o) => [o.wall, o.opening])).toEqual([[0, door]]);
    expect(nearestWall(L, { x: 180, y: 160 }, [20, 20, 0])!.wall).not.toBe(2);
    expect(wallShapes(plan(L, [20, 20, 0]), on, same, 1).face).toContain("L100 0M200 0");
    expect(cleanRoom(plan(lone, [20, 0], [door]), frame)).toContain('data-kind="gap"');
  });
  it("holds devices against the walls it has", () => {
    expect(planRoom(plan(L, [20, 20, 0]))!.edges).toHaveLength(2);
    expect(planRoom(plan(lone, [20, 0]))!.edges).toHaveLength(1);
    const at = landing(plan(lone, [20, 0]), { widthMm: 100, depthMm: 100, heightMm: 100 } as any, { x: 200, y: 8, angle: 0 }, 20);
    expect(at.edge).toBeDefined();
  });
});
