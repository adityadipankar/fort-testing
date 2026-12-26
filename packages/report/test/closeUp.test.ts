import { describe, expect, it } from "vitest";
import type { CloseUp } from "@signal/core";
import { closeUpSheets, elevationsDxf } from "../src/index";

const tv: CloseUp = {
  key: "a",
  items: [{ id: "a", ref: "FP-01", name: "Main display", quantity: 1 }, { id: "b", ref: "FP-02", name: "Side display", quantity: 1 }],
  icon: "display",
  product: "LG 75UL3J",
  size: { widthMm: 1678, heightMm: 965, depthMm: 60 },
  known: { widthMm: true, heightMm: true, depthMm: true },
  weightKg: 31.8,
  holes: { widthMm: 600, heightMm: 400 },
  mount: "wall",
  centerMm: 1500,
};
const { weightKg: _w, holes: _h, centerMm: _c, ...unknown } = { ...tv, known: { widthMm: false, heightMm: false, depthMm: false } };
const sheet = (c: CloseUp, unit: "mm" | "ft-in" = "mm") => closeUpSheets({ closeUps: [c], unit })[0]!;

describe("close-up sheets", () => {
  it("gives the size, weight, holes and heights, to scale", () => {
    const s = sheet(tv);
    expect(s).toMatchObject({ kind: "Close-up", name: "FP-01, FP-02", scale: "1:10" });
    expect(s.legend!.rows).toEqual(["FP-01", "FP-02"].map((tag, i) => [tag, `${["Main", "Side"][i]} display (LG 75UL3J)`, "1678 mm × 965 mm × 60 mm", "31.8 kg", "600 mm × 400 mm", "1018 mm", "1500 mm", "1983 mm"]));
    for (const t of ["Bottom 1018 mm", "Center 1500 mm", "Top 1983 mm", "FRONT", "SIDE", "Wall"]) expect(s.svg).toContain(`>${t}<`);
    expect(s.svg.match(/class="cu-hole"/g)).toHaveLength(4);
    // The space under it is cut short, and marked so.
    expect(s.svg).toContain("cu-cut");
  });

  it("gives the weight in pounds too on a sheet in feet", () => {
    expect(sheet(tv, "ft-in").legend!.rows[0]![3]).toBe("70.1 lb (31.8 kg)");
  });

  it('says "Not set" for what nobody has given, and claims no scale', () => {
    const s = sheet(unknown);
    expect(s.scale).toBe("Not to scale");
    expect(s.legend!.rows[0]!.slice(2)).toEqual(["Not set × Not set × Not set", "Not set", "Not set", "Not set", "Not set", "Not set"]);
    expect(s.svg).toContain("Height not set");
    expect(s.svg).not.toContain("cu-hole");
    expect(s.svg).not.toContain("NaN");
  });

  it("marks a height nobody has set as the usual one", () => {
    const s = sheet({ ...tv, usual: true });
    expect(s.svg).toContain("Center 1500 mm (usual)");
    expect(s.legend!.note).toContain("nobody has set the height");
  });

  it("knows only the top of a ceiling item without a size", () => {
    const s = sheet({ ...unknown, mount: "ceiling", ceilingMm: 2700, centerMm: 2582, usual: true });
    expect(s.legend!.rows[0]!.slice(-3)).toEqual(["Not set", "Not set", "2700 mm (usual)"]);
  });

  it("goes in the DXF at full size, after the walls", () => {
    const dxf = elevationsDxf([], "mm", [tv]);
    for (const t of ["CLOSE-UPS", "CLOSE-UP-HOLES", "CLOSE-UP FP-01, FP-02", "Weight: 31.8 kg"]) expect(dxf).toContain(t);
    expect(elevationsDxf([], "mm")).not.toContain("CLOSE-UP");
  });
});
