import { describe, expect, it } from "vitest";
import { RoomDesign, diffSketch } from "../src";

const obj = (id: string, areaId: string, extra: Record<string, unknown> = {}) => ({
  id,
  ref: id.toUpperCase(),
  name: "Display",
  objectType: "flat_panel_display",
  placement: { kind: "area", areaId },
  ...extra,
});

describe("diffSketch", () => {
  const v1 = RoomDesign.parse({
    areas: [
      { id: "n", name: "North wall", kind: "wall" },
      { id: "c", name: "Ceiling", kind: "ceiling" },
    ],
    objects: [obj("fp1", "n", { heightAffMm: 1200 }), obj("sp1", "c")],
  });

  it("finds nothing between identical versions", () => {
    expect(diffSketch(v1, structuredClone(v1))).toEqual([]);
  });

  it("names added, removed, renamed and edited things", () => {
    const v2 = RoomDesign.parse({
      areas: [
        { id: "n", name: "Front wall", kind: "wall" },
        { id: "t", name: "Table", kind: "table" },
      ],
      objects: [
        obj("fp1", "t", { heightAffMm: 1400, notes: "Client wants it lower" }),
        obj("cam", "n"),
      ],
      sketch: { shapes: [{ id: "s1", kind: "rectangle", points: [{ x: 0, y: 0 }, { x: 10, y: 10 }] }] },
    });
    const text = diffSketch(v1, v2).map((c) => `${c.kind}: ${c.text}`);
    expect(text).toContain('changed: Area "North wall" renamed to "Front wall"');
    expect(text).toContain('added: Area "Table" added');
    expect(text).toContain('removed: Area "Ceiling" removed');
    expect(text).toContain("changed: FP1 Display: moved from North wall to Table, height 1200 mm → 1400 mm, notes changed");
    expect(text).toContain("added: CAM Display added to Front wall");
    // Renaming an area doesn't count as moving what's in it.
    expect(text.filter((t) => t.startsWith("changed: FP1"))).toHaveLength(1);
    expect(text).toContain("removed: SP1 Display removed from Ceiling");
    expect(text).toContain("changed: The drawing changed (walls, doors, windows or furniture)");
  });

  it("ignores engineering detail", () => {
    const mapped = structuredClone(v1);
    mapped.objects[0]!.productId = "prd_1";
    mapped.racks.push({ id: "r", ref: "RK-01", name: "Main", sizeU: 12, location: "", splitUs: [] });
    expect(diffSketch(v1, mapped)).toEqual([]);
  });
});

describe("diffSketch: renamed areas", () => {
  it("doesn't report objects as moved when only their area was renamed", () => {
    const a = RoomDesign.parse({ areas: [{ id: "n", name: "North wall", kind: "wall" }], objects: [obj("fp1", "n")] });
    const b = RoomDesign.parse({ areas: [{ id: "n", name: "Front wall", kind: "wall" }], objects: [obj("fp1", "n")] });
    expect(diffSketch(a, b).map((c) => c.text)).toEqual(['Area "North wall" renamed to "Front wall"']);
  });
});
