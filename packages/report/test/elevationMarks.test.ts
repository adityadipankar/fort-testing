import { describe, expect, it } from "vitest";
import { FloorPlan, packageContent, PackageDoc, packageParts, placeOnPlan, productLookup, RoomDesign, SAMPLE_PRODUCTS } from "@signal/core";
import { renderPackage } from "../src/index";

const lookup = productLookup(SAMPLE_PRODUCTS);
const obj = (id: string, objectType: string) => ({ id, ref: id.toUpperCase(), name: id, objectType, placement: { kind: "room" as const } });
const plan = FloorPlan.parse({ key: "k", width: 1000, height: 800, crop: { x: 0, y: 0, width: 1000, height: 800 }, mmPerUnit: 10, clean: true, traced: true, room: [[100, 100], [700, 100], [700, 300], [500, 300], [500, 500], [100, 500]].map(([x, y]) => ({ x, y })) });

/** Two L-shaped rooms, each with something on the front wall and on both right ones. */
function content() {
  let now = { plan, design: RoomDesign.parse({ objects: [obj("tv", "flat_panel_display"), obj("cam", "ptz_camera"), obj("wp", "wall_plate")] }) };
  for (const [key, x, y] of [["tv", 400, 105], ["cam", 495, 400], ["wp", 695, 200]] as const) now = placeOnPlan(now, key, { x, y, angle: 0 }, 30, lookup);
  const ids = ["o0", "o1"];
  let n = 0;
  return packageContent({
    doc: PackageDoc.parse({ parts: [...ids.map((optionId) => ({ id: `f${optionId}`, kind: "floor", optionId, plan: now.plan })), ...packageParts(ids, (p) => `${p}_${++n}`, ["elevations"])] }),
    project: { name: "HQ" },
    companyName: "Northline AV",
    rooms: ids.map((id) => ({ id: `r${id}`, name: `Room ${id}` })),
    options: ids.map((id) => ({ id, roomId: `r${id}`, name: "A", status: "approved", design: now.design })),
    lookup,
  });
}
const render = (c: ReturnType<typeof content>) => renderPackage({ content: c, name: "Drawings", issues: [], draft: true, plans: { k: "x" } });
const marksOf = (html: string) => [...html.matchAll(/class="fp-mark" data-wall="([^"]+)"><title>([^<]+)</g)].map((m) => [m[1], m[2]]);

describe("elevation marks", () => {
  it("gives every wall its sheet, and marks each on its room's floor plan with that sheet's number", () => {
    const { pages } = render(content());
    expect(pages.filter((p) => p.kind === "elevations").map((p) => [p.number, p.label])).toEqual([
      ["AV-301", "Front wall · Room o0"],
      ["AV-302", "Right wall 1 · Room o0"],
      ["AV-303", "Right wall 2 · Room o0"],
      ["AV-304", "Close-up TV · Room o0"],
      ["AV-305", "Front wall · Room o1"],
      ["AV-306", "Right wall 1 · Room o1"],
      ["AV-307", "Right wall 2 · Room o1"],
      ["AV-308", "Close-up TV · Room o1"],
    ]);
    const floors = pages.filter((p) => p.kind === "floor");
    expect(marksOf(floors[0]!.html)).toEqual([["front", "Front wall: elevation AV-301"], ["right", "Right wall 1: elevation AV-302"], ["right:2", "Right wall 2: elevation AV-303"]]);
    expect(marksOf(floors[1]!.html).map((m) => m[1])).toEqual(["Front wall: elevation AV-305", "Right wall 1: elevation AV-306", "Right wall 2: elevation AV-307"]);
  });

  it("marks nothing without elevations in the package, or in one issued before", () => {
    const c = content();
    expect(marksOf(render({ ...c, doc: { ...c.doc, parts: c.doc.parts.filter((p) => p.kind === "floor") } }).html)).toEqual([]);
    const { walls: _walls, closeUps: _closeUps, ...before } = c;
    const old = render(before);
    expect(marksOf(old.html)).toEqual([]);
    expect(old.pages.filter((p) => p.kind === "elevations").map((p) => p.label)).toEqual(["Front wall · Room o0", "Right wall · Room o0", "Front wall · Room o1", "Right wall · Room o1"]);
  });

  it("draws a close-up of what was switched on, and none of what was switched off", () => {
    const c = content();
    const parts = c.doc.parts.map((p) => (p.kind === "elevations" ? { ...p, closeUps: { tv: false, cam: true } } : p));
    const labels = render({ ...c, doc: { ...c.doc, parts } }).pages.filter((p) => p.label.startsWith("Close-up")).map((p) => [p.number, p.label]);
    expect(labels).toEqual([["AV-304", "Close-up CAM · Room o0"], ["AV-308", "Close-up CAM · Room o1"]]);
  });
});
