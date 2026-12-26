import { describe, expect, it } from "vitest";
import { FloorPlan, packageContent, PackageDoc, packageParts, placeOnPlan, productLookup, RoomDesign, SAMPLE_PRODUCTS } from "@signal/core";
import { elevationsDxf, packageCloseUps, packageWalls, renderPackage } from "../src/index";

const lookup = productLookup(SAMPLE_PRODUCTS);
const obj = (id: string, objectType: string) => ({ id, ref: id.toUpperCase(), name: id, objectType, placement: { kind: "room" as const } });
const corners = [[100, 100], [700, 100], [700, 300], [500, 300], [500, 500], [100, 500]].map(([x, y]) => ({ x: x!, y: y! }));

/** An L-shaped room with a display on its front wall and a camera on the second of its right ones. */
function content({ mm = 10, plan: more = {} }: { mm?: number; plan?: object } = {}) {
  const plan = FloorPlan.parse({ key: "k", width: 1000, height: 800, crop: { x: 0, y: 0, width: 1000, height: 800 }, mmPerUnit: mm, clean: true, traced: true, room: corners, ...more });
  let now = { plan, design: RoomDesign.parse({ objects: [obj("tv", "flat_panel_display"), obj("cam", "ptz_camera")] }) };
  for (const [key, x, y] of [["tv", 400, 105], ["cam", 495, 400]] as const) now = placeOnPlan(now, key, { x, y, angle: 0 }, 30, lookup);
  let n = 0;
  return packageContent({
    doc: PackageDoc.parse({ parts: [{ id: "f", kind: "floor", optionId: "o", plan: now.plan }, ...packageParts(["o"], (p) => `${p}_${++n}`, ["elevations"])] }),
    project: { name: "HQ" },
    companyName: "Northline AV",
    rooms: [{ id: "r", name: "Room" }],
    options: [{ id: "o", roomId: "r", name: "A", status: "approved", design: now.design }],
    lookup,
  });
}
type Content = ReturnType<typeof content>;
const sheets = (c: Content) => renderPackage({ content: c, name: "Drawings", issues: [], draft: true, plans: { k: "x" } }).pages.filter((p) => p.kind === "elevations");
const picked = (html: string) => [...html.matchAll(/class="mp-wall" data-wall="([^"]+)"/g)].map((m) => m[1]);
const dots = (html: string) => [...html.matchAll(/class="mp-dot"/g)].length;

describe("the small floor plan on elevations", () => {
  it("is on every elevation and close-up, with that page's wall picked out", () => {
    expect(sheets(content()).map((p) => [p.label.split(" · ")[0], picked(p.html), dots(p.html)])).toEqual([
      ["Front wall", ["front"], 0],
      ["Right wall 2", ["right:2"], 0],
      ["Close-up TV", ["front"], 1],
    ]);
  });

  it("leads to the room's floor plan page, wherever that is in the package", () => {
    const c = content();
    for (const parts of [c.doc.parts, [...c.doc.parts].reverse()]) {
      const { pages } = renderPackage({ content: { ...c, doc: { ...c.doc, parts } }, name: "Drawings", issues: [], draft: true, plans: { k: "x" } });
      const floor = pages.find((p) => p.kind === "floor")!;
      expect(floor.html).toContain(`id="sheet-${floor.number}"`);
      const to = pages.filter((p) => p.kind === "elevations").map((p) => /<a class="plan" href="#([^"]+)" data-to="([^"]+)"/.exec(p.html)?.slice(1));
      expect(to).toEqual([1, 2, 3].map(() => [`sheet-${floor.number}`, `sheet-${floor.number}`]));
    }
  });

  it("isn't on packages issued before, or without a floor plan", () => {
    const c = content();
    const { miniPlans: _m, ...before } = c;
    expect(sheets(before).some((p) => p.html.includes("mini-plan"))).toBe(false);
    const bare = sheets({ ...c, doc: { ...c.doc, parts: c.doc.parts.filter((p) => p.kind !== "floor") } });
    expect(bare.length).toBeGreaterThan(0);
    expect(bare.some((p) => p.html.includes("mini-plan"))).toBe(false);
  });

  it("gives an item on the ceiling only a dot", () => {
    const c = content();
    const { design } = c.flowmaps.o!;
    const [plan, part] = [c.doc.parts[0]!.plan!, c.doc.parts[1]!];
    const sp = { ...design.objects[0]!, id: "sp", ref: "SP", objectType: "ceiling_speaker", mount: "ceiling" as const, wall: undefined, alongWallMm: undefined };
    const now = placeOnPlan({ plan, design: { ...design, objects: [sp] } }, "sp", { x: 300, y: 300, angle: 0 }, 0, lookup);
    const doc = { ...c.doc, parts: [{ ...c.doc.parts[0]!, plan: now.plan }, part] };
    const [up] = packageCloseUps(now.design, { ...c, doc }, { ...part, closeUps: { sp: true } });
    expect(up!.mini).toMatchObject({ walls: [], dots: [{ x: 300, y: 300 }] });
  });

  it("picks the wall before the plan has a scale", () => {
    expect(sheets(content({ plan: { unscaled: true } })).map((p) => picked(p.html))).toContainEqual(["front"]);
  });

  it("is the first thing in the title block, and small enough for it", () => {
    for (const { html } of sheets(content())) {
      const [, width, height] = html.match(/<div class="tb [^"]*planned"><a class="plan" [^>]*><svg [^>]*width="([\d.]+)mm" height="([\d.]+)mm"/)!;
      expect(Number(width)).toBeLessThanOrEqual(35);
      expect(Number(height)).toBeLessThanOrEqual(17);
    }
  });

  it("points at the wall from outside the room", () => {
    // Up from below on a wall at the bottom, and so on: the tip is nearer to the wall than the back is.
    for (const { html } of sheets(content()).filter((p) => !p.label.startsWith("Close-up"))) {
      const line = html.match(/class="mp-wall"[^>]* x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/)!.slice(1).map(Number);
      const [x, y, bx, by] = html.match(/class="mp-arrow" d="M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)/)!.slice(1).map(Number) as [number, number, number, number];
      // The front wall is along the top, and right wall 2 has its room on the left.
      if (line[1] === line[3]) expect(by < y && y < line[1]!).toBe(true);
      else expect(bx > x && x > line[0]!).toBe(true);
    }
  });

  it("takes nothing from the drawing", () => {
    const c = content();
    const { miniPlans: _m, ...before } = c;
    const figures = (x: Content | typeof before) => sheets(x as Content).map((p) => p.html.slice(0, p.html.indexOf('<div class="tb')));
    expect(figures(c)).toEqual(figures(before));
  });

  it("stays out of the DXF", () => {
    const c = content();
    const { design } = c.flowmaps.o!;
    const { miniPlans: _m, ...before } = c;
    const dxf = (x: Content | typeof before) => elevationsDxf(packageWalls(design, x, "o"), "mm", packageCloseUps(design, x, x.doc.parts[1]!));
    expect(dxf(c)).toBe(dxf(before));
  });
});
