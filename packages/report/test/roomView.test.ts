import { describe, expect, it } from "vitest";
import { FloorPlan, packageContent, PackageDoc, placeOnPlan, productLookup, RoomDesign, SAMPLE_PRODUCTS, withViewParts } from "@signal/core";
import { bestCorner, coverViewsOf, renderPackage, roomViewInput } from "../src/index";

const lookup = productLookup(SAMPLE_PRODUCTS);
const obj = (id: string, objectType: string) => ({ id, ref: id.toUpperCase(), name: id, objectType, placement: { kind: "room" as const } });
const corners = [[100, 100], [900, 100], [900, 650], [100, 650]].map(([x, y]) => ({ x: x!, y: y! }));

/** A room for each flowmap, with a display on its front wall, a speaker in its ceiling and a floor box. */
function content({ rooms = ["a"], plan: more = {}, heightMm, mics = 0 }: { rooms?: string[]; plan?: object; heightMm?: number; mics?: number } = {}) {
  const plan = FloorPlan.parse({ key: "k", width: 1000, height: 800, crop: { x: 0, y: 0, width: 1000, height: 800 }, mmPerUnit: 10, clean: true, traced: true, room: corners, openings: [{ kind: "door", a: { x: 750, y: 100 }, b: { x: 840, y: 100 } }], ...more });
  let now = { plan, design: RoomDesign.parse({ objects: [{ ...obj("tv", "flat_panel_display"), ...(heightMm ? { heightAffMm: heightMm } : {}) }, obj("sp", "ceiling_speaker"), obj("fb", "floor_box"), ...Array.from({ length: mics }, (_, i) => obj(`tm${i}`, "table_mic"))] }) };
  for (const [key, x, y] of [["tv", 400, 105], ["sp", 300, 300], ["fb", 500, 400]] as const) now = placeOnPlan(now, key, { x, y, angle: 0 }, 30, lookup);
  for (let i = 0; i < mics; i++) now = placeOnPlan(now, `tm${i}`, { x: 450 + i * 60, y: 350, angle: 0 }, 30, lookup);
  let n = 0;
  return packageContent({
    doc: withViewParts(PackageDoc.parse({ parts: rooms.map((optionId) => ({ id: `f-${optionId}`, kind: "floor", optionId, plan: now.plan })) }), () => `v${++n}`),
    project: { name: "HQ" },
    companyName: "Northline AV",
    rooms: rooms.map((id) => ({ id: `r-${id}`, name: `Room ${id}` })),
    options: rooms.map((id) => ({ id, roomId: `r-${id}`, name: "A", status: "approved" as const, design: now.design })),
    lookup,
  });
}
type Content = ReturnType<typeof content>;
const pages = (c: Content) => renderPackage({ content: c, name: "Drawings", issues: [], draft: true, plans: { k: "x" } }).pages;
const view = (c: Content) => pages(c).find((p) => p.kind === "view");
const cover = (c: Content) => pages(c)[0]!.html.match(/<div class="view">(.*?)<\/svg><\/div>/s)?.[1];
const withDoc = (c: Content, doc: Partial<Content["doc"]>): Content => ({ ...c, doc: { ...c.doc, ...doc } });
const turned = (c: Content, corner: number) => withDoc(c, { parts: c.doc.parts.map((p) => (p.kind === "view" ? { ...p, corner } : p)) });
const count = (html: string, re: RegExp) => [...html.matchAll(re)].length;

describe("the 3D view of a room", () => {
  it("is a sheet after the floor plans, with every device and its tag", () => {
    expect(pages(content()).map((p) => [p.number, p.kind])).toEqual([["AV-001", "cover"], ["AV-101", "floor"], ["AV-102", "view"]]);
    const { html } = view(content())!;
    expect(html).toContain("Not to scale");
    for (const key of ["tv", "sp", "fb"]) {
      expect(html).toContain(`data-key="${key}"`);
      expect(html).toContain(`>${key.toUpperCase()}</text>`);
    }
  });

  it("has two solid walls and two see-through ones, from every corner", () => {
    for (const corner of [0, 1, 2, 3]) {
      const { html } = view(turned(content(), corner))!;
      expect(count(html, /class="rv-wall near"/g)).toBeGreaterThan(0);
      expect(count(html, /class="rv-wall"/g)).toBeGreaterThan(0);
      expect(html).not.toContain("NaN");
    }
  });

  it("is seen from the corner across from the displays until another is picked", () => {
    const c = content();
    const best = bestCorner(roomViewInput(c, "a")!);
    expect(view(c)!.html).toBe(view(turned(c, best))!.html);
    expect(view(turned(c, (best + 2) % 4))!.html).not.toBe(view(c)!.html);
  });

  it("says when the ceiling height is assumed", () => {
    expect(view(content())!.html).toContain("ceiling height isn");
  });

  it("needs a room and a scale", () => {
    expect(view(content({ plan: { room: undefined, traced: false } }))).toBeUndefined();
    expect(view(content({ plan: { unscaled: true } }))).toBeUndefined();
  });
});

describe("the 3D view on the cover", () => {
  it("is the first room that can be, without tags", () => {
    const c = content({ rooms: ["a", "b"] });
    expect(coverViewsOf(c)).toEqual(["a", "b"]);
    expect(cover(c)).toContain('data-key="tv"');
    expect(cover(c)).not.toContain("rv-");
    expect(pages(c)[0]!.html).toContain("Illustrative. Devices are not shown as the exact models.");
  });

  it("follows the corner of the room's own sheet, and stays when that sheet is deleted", () => {
    const c = content();
    expect(cover(turned(c, 0))).not.toBe(cover(turned(c, 2)));
    expect(cover(withDoc(c, { parts: c.doc.parts.filter((p) => p.kind !== "view") }))).toBe(cover(c));
  });

  it("is the room picked, or none", () => {
    const c = content({ rooms: ["a", "b"] });
    const parts = c.doc.parts.map((p) => (p.kind === "view" && p.optionId === "b" ? { ...p, corner: 3 } : p));
    expect(cover(withDoc(c, { parts, coverView: "b" }))).toBe(cover(turned(c, 3)));
    expect(cover(withDoc(c, { coverView: null }))).toBeUndefined();
    // The light behind it goes with it.
    expect([c, withDoc(c, { coverView: null })].map((x) => pages(x)[0]!.html.includes("cover-sheet wide lit"))).toEqual([true, false]);
    // A room that has gone gives way to the first.
    expect(cover(withDoc(c, { coverView: "gone" }))).toBe(cover(c));
  });

  it("is a case of glass: every wall shows, two of them near, from every corner", () => {
    for (const corner of [0, 1, 2, 3]) {
      const svg = cover(turned(content(), corner))!;
      expect([count(svg, /class="cv-wall"/g), count(svg, /class="cv-wall near"/g)]).toEqual([2, 2]);
      expect(svg).not.toMatch(/NaN|Infinity/);
    }
  });

  it("puts a table only under what is on one", () => {
    expect(cover(content())).not.toContain("cv-table");
    expect(count(cover(content({ mics: 2 }))!, /class="cv-table"/g)).toBe(1);
  });

  it("has the list of sheets beside it in two columns, with each room over its drawings", () => {
    const { html } = pages(content())[0]!;
    expect(html).toContain("<tr><th>Sheet</th><th>Drawing</th></tr>");
    expect(html).toMatch(/<tr class="room"><th colspan="2">Room a<\/th><\/tr><tr data-to="sheet-AV-101">/);
    // Under its drawing on packages issued before the headings.
    const { roomHeadings: _, ...before } = content();
    expect(pages(before)[0]!.html).toContain("Floor plan<small>Room a</small>");
  });

  it("runs a long list on to a sheet of its own, without losing a row", () => {
    const all = pages(content({ rooms: [..."abcdefghijklmnopqrst"] }));
    const covers = all.filter((p) => p.kind === "cover");
    expect(covers.length).toBeGreaterThan(1);
    const listed = covers.flatMap((p) => [...p.html.matchAll(/data-to="sheet-([^"]+)"/g)].map((m) => m[1]));
    expect(listed).toEqual(all.map((p) => p.number));
  });

  it("asks for the next step while no room can be shown, only to the team", () => {
    const c = content();
    const withPlan = (change: (p: FloorPlan) => FloorPlan | undefined, more: object = {}): Content => ({ ...c, doc: { ...c.doc, ...more, parts: c.doc.parts.map((p) => (p.kind === "floor" ? { ...p, plan: change(p.plan!) } : p)) } });
    const render = (x: Content, who: object = { team: true, waiting: true }) => renderPackage({ content: x, name: "Drawings", issues: [], draft: true, ...who });
    const asks = (x: Content) => /class="view ask">.*?<p>(.*?)<\/p>/.exec(render(x).pages[0]!.html)?.[1];
    const unscaled = withPlan((p) => ({ ...p, unscaled: true }));
    expect(asks(c)).toBeUndefined();
    expect(asks(withPlan(() => undefined))).toBe("Add a floor plan to show the room here.");
    expect(asks(withPlan((p) => ({ ...p, room: [], unscaled: true })))).toBe("Trace the room on its floor plan to show the room here.");
    expect(asks(unscaled)).toBe("Set the scale on the floor plan to show the room here.");
    expect(asks(withPlan((p) => ({ ...p, unscaled: true }), { coverView: "a" }))).toBe("Set the scale on the Room a floor plan to show the room here.");
    expect(asks(withPlan((p) => ({ ...p, unscaled: true }), { coverView: null }))).toBeUndefined();
    expect(render(unscaled, { team: true }).pages[0]!.html).toContain("The picture appears here once the room is set up.");
    // Not in what prints, or for clients.
    expect(render(unscaled).html).not.toContain("view ask\"");
    expect(render(unscaled).html).toBe(render(unscaled, {}).html);
    expect(render(unscaled, {}).pages[0]!.html).not.toContain("view ask\"");
  });

  it("isn't on packages issued before", () => {
    const { coverViews: _c, ...before } = content();
    expect(cover(before)).toBeUndefined();
    expect(pages(before)[0]!.html).toContain("<th>Room</th>");
  });
});
