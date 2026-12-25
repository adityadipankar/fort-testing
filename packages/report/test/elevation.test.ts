import { designLookup, productLookup, sampleDesign, SAMPLE_PRODUCTS, setCeilingHeight, updateObject, wallElevations } from "@signal/core";
import { describe, expect, it } from "vitest";
import { elevationFrame, elevationHeight, elevationsDxf, elevationSheetsHtml, elevationSvg } from "../src";

const sample = setCeilingHeight(updateObject(sampleDesign(), "ob_fp01", { alongWallMm: 4500, heightAffMm: 1524 }), 2700);
const { walls } = wallElevations(sample, designLookup(sample, productLookup(SAMPLE_PRODUCTS)));
const wall = walls[0]!;
const box = { width: 396, height: 200 };

describe("elevation drawings", () => {
  it("names heights and the distance from the nearest corner", () => {
    const svg = elevationSvg(wall, { ...box, unit: "ft-in" });
    expect(svg).toContain(`>5&#39;-0&quot;<`);
    expect(svg).toContain(`>4&#39;-11&quot;<`); // 1500 mm from the right corner
    expect(svg).toContain(`data-id="ob_fp01"`);
    expect(svg).not.toContain("NaN");
  });

  it("is to a standard scale on a sheet, and fills the space on screen", () => {
    expect(elevationFrame(wall, { ...box, unit: "mm", toScale: true })).toMatchObject({ scale: 1 / 20, scaleLabel: "1:20" });
    expect(elevationFrame(wall, { ...box, unit: "ft-in", toScale: true })).toMatchObject({ scale: 1 / 24, scaleLabel: `1/2" = 1'-0"` });
    expect(elevationFrame(wall, { ...box, unit: "mm" }).scale).toBeGreaterThan(1 / 20);
  });

  it("keeps its size on screen when a device gets its first distance", () => {
    const none = { ...wall, devices: wall.devices.map((d) => ({ ...d, xSet: false })) };
    const at = (w: typeof wall) => elevationFrame(w, { width: 260, height: elevationHeight(w, 260, 95), unit: "mm" });
    expect(at(wall)).toEqual(at(none));
  });

  it("never claims a scale for a wall nobody has measured", () => {
    expect(elevationFrame({ ...wall, length: "none" }, { ...box, unit: "mm", toScale: true }).scaleLabel).toBeUndefined();
    const html = elevationSheetsHtml({ walls: [{ ...wall, heightKnown: false }], unit: "mm", name: "Option A" });
    expect(html).toContain("Not to scale");
    expect(html).toContain("Dashed: not set yet");
  });

  it("makes a numbered sheet for each wall", () => {
    const html = elevationSheetsHtml({ walls: [wall, { ...wall, side: "back", label: "Back wall", areaName: undefined }], unit: "mm", name: "Option A", room: "Boardroom" });
    expect(html.match(/class="page"/g)).toHaveLength(2);
    expect(html).toContain("EL-02");
    expect(html).toContain("Elevation · Back wall");
    expect(html).toContain("1500 mm from right");
  });

  it("draws the floor plan's doors and windows on the wall, dashed, since their heights are a guess", () => {
    const svg = elevationSvg({ ...wall, openings: [{ kind: "door", fromMm: 1000, toMm: 1900 }, { kind: "window", fromMm: 3000, toMm: 4500 }] }, { ...box, unit: "mm" });
    expect(svg.match(/class="el-opening"/g)).toHaveLength(2);
    expect(svg).toContain("Door, 900 mm wide. Height not set");
    expect(svg).toContain("Window, 1500 mm wide. Height not set");
    expect(svg).not.toContain("NaN");
    expect(elevationSvg(wall, { ...box, unit: "mm" })).not.toContain("el-opening");
  });

  it("goes to CAD at full size", () => {
    const dxf = elevationsDxf(walls, "mm");
    expect(dxf).toContain("DEVICES");
    expect(dxf).toContain("\r\n6000\r\n");
    expect(dxf).toContain("1524 mm AFF, 1500 mm from right");
  });
});
