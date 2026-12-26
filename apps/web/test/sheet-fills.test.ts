import { describe, expect, it } from "vitest";
import type { FloorPlan, PlanArea } from "@signal/core";
import { fillTarget, withFill } from "../src/drawings/useSheetFills";

const box = (x: number, y: number, w: number, h: number) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
const plan = { key: "plans/a.svg", width: 100, height: 100, crop: { x: 0, y: 0, width: 100, height: 100 }, mmPerUnit: 50, room: [] } as unknown as FloorPlan;
const table: PlanArea = { ring: box(40, 40, 10, 10), holes: [] };
const room: PlanArea = { ring: box(10, 10, 80, 80), holes: [table.ring] };
const areas = [table, room];
const [floor, top, out] = [{ x: 20, y: 20 }, { x: 45, y: 45 }, { x: 5, y: 5 }];
const click = (p: FloorPlan, at: { x: number; y: number }, color: Parameters<typeof withFill>[3]) => withFill(p, fillTarget(p, areas, at), at, color);

describe("the sheet's Fill tool", () => {
  it("fills the closed area under the pointer, around what stands in it", () => {
    expect(fillTarget(plan, areas, floor)?.rings).toEqual([room.ring, table.ring]);
    expect(fillTarget(plan, areas, top)?.rings).toEqual([table.ring]);
    expect(fillTarget(plan, areas, out)).toBeNull();
    expect(click(plan, out, "red")).toBe(plan);
  });

  it("changes a color with another click, and leaves the areas beside it", () => {
    const both = click(click(plan, floor, "green"), top, "blue");
    expect(both.fills?.map((f) => f.color)).toEqual(["green", "blue"]);
    expect(click(both, floor, "green")).toBe(both);
    expect(click(both, floor, "red").fills?.map((f) => f.color)).toEqual(["blue", "red"]);
  });

  it("takes a color off with No fill", () => {
    const both = click(click(plan, floor, "green"), top, "blue");
    expect(click(both, top, null).fills?.map((f) => f.color)).toEqual(["green"]);
    expect(click(click(both, top, null), floor, null).fills).toBeUndefined();
    expect(click(plan, floor, null)).toBe(plan);
  });
});
