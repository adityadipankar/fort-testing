import { describe, expect, it } from "vitest";
import type { ElevationDevice, WallElevation } from "@signal/core";
import { elevationLayout, elevationsDxf, elevationSvg } from "../src/index";

const dev = (id: string, x: Partial<ElevationDevice>): ElevationDevice => ({ id, unit: 1, ref: id.toUpperCase(), name: id, icon: "device", quantity: 1, xMm: 1000, xSet: true, heightMm: 500, height: "floor", size: { w: 600, h: 1000 }, typicalSize: false, awayMm: 0, ...x });
const wall: WallElevation = { key: "front", side: "front", label: "Front wall", lengthMm: 6000, length: "set", heightMm: 2700, heightKnown: true, devices: [dev("rk", {}), dev("lec", { xMm: 2500, awayMm: 1200 })] };

describe("what stands on the floor, on an elevation", () => {
  it("says so in the legend, with how far off the wall it is", () => {
    const { legend } = elevationLayout(wall, "mm", { paper: "A3" });
    expect(legend.rows.map((r) => r.slice(-2))).toEqual([["On the floor", "1000 mm from left"], ["On the floor", "2500 mm from left, 1200 mm off the wall"]]);
    expect(legend.note).toContain("Lighter: stands in front of the wall, not against it.");
  });

  it("draws what is off the wall lighter and see-through, and names no height for either", () => {
    const svg = elevationSvg(wall, elevationLayout(wall, "mm", { paper: "A3" }).opts);
    expect(svg.match(/el-off/g)).toHaveLength(1);
    expect(svg.split('el-off" data-id="lec"')[1]).toMatch(/^[^/]*<title>LEC lec<\/title><rect class="el-shape"[^>]*fill="none"/);
    expect(svg).not.toContain(">500 mm<");
  });

  it("puts it on its own layer in the DXF", () => {
    const dxf = elevationsDxf([wall], "mm");
    expect(dxf).toContain("DEVICES-OFF-WALL");
    expect(dxf).toContain("On the floor, 1000 mm from left");
    expect(elevationsDxf([{ ...wall, devices: [wall.devices[0]!] }], "mm")).not.toContain("DEVICES-OFF-WALL");
  });
});
