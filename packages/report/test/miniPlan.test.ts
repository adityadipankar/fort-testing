import { describe, expect, it } from "vitest";
import { FloorPlan, packageContent, PackageDoc, packageParts, placeOnPlan, productLookup, RoomDesign, SAMPLE_PRODUCTS, setCeilingHeight } from "@signal/core";
import { elevationFrame, elevationLayout, elevationsDxf, packageCloseUps, packageWalls, renderPackage } from "../src/index";

const lookup = productLookup(SAMPLE_PRODUCTS);
const obj = (id: string, objectType: string) => ({ id, ref: id.toUpperCase(), name: id, objectType, placement: { kind: "room" as const } });
const corners = [[100, 100], [700, 100], [700, 300], [500, 300], [500, 500], [100, 500]].map(([x, y]) => ({ x: x!, y: y! }));

/** An L-shaped room with a display on its front wall and a camera on the second of its right ones. */
function content({ mm = 10, ceiling, plan: more = {} }: { mm?: number; ceiling?: number; plan?: object } = {}) {
  const plan = FloorPlan.parse({ key: "k", width: 1000, height: 800, crop: { x: 0, y: 0, width: 1000, height: 800 }, mmPerUnit: mm, clean: true, traced: true, room: corners, ...more });
  let now = { plan, design: RoomDesign.parse({ objects: [obj("tv", "flat_panel_display"), obj("cam", "ptz_camera")] }) };
  if (ceiling) now.design = setCeilingHeight(now.design, ceiling);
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

  it("never lies under the elevation, whatever the wall's shape", () => {
    for (const mm of [2, 5, 10, 20, 40])
      for (const ceiling of [2400, 3000, 6000, 12000]) {
        const c = content({ mm, ceiling });
        for (const w of packageWalls(c.flowmaps.o!.design, c, "o")) {
          const { opts } = elevationLayout(w, "mm", { paper: "A3" });
          const f = elevationFrame(w, opts);
          // The small plan of this room is 45 wide and about 31 high.
          const top = f.floor - Math.max(w.heightMm, ...w.devices.map((d) => d.heightMm + (d.size?.h ?? 0) / 2)) * f.scale;
          expect(f.x - 21 >= 45 || top - 6 >= 30, `${mm} ${ceiling} ${w.label}`).toBe(true);
          expect(f.x + w.lengthMm * f.scale).toBeLessThanOrEqual(opts.width);
          expect(f.floor).toBeLessThanOrEqual(opts.height);
        }
      }
  });

  it("stays out of the DXF", () => {
    const c = content();
    const { design } = c.flowmaps.o!;
    const { miniPlans: _m, ...before } = c;
    const dxf = (x: Content | typeof before) => elevationsDxf(packageWalls(design, x, "o"), "mm", packageCloseUps(design, x, x.doc.parts[1]!));
    expect(dxf(c)).toBe(dxf(before));
  });
});
