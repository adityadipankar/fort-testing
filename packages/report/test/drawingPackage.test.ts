import { describe, expect, it } from "vitest";
import { fillRack, packageCables, PackageDoc, SAMPLE_PRODUCTS, packageContent, packageParts, productLookup, sampleDesign, siteSchedule, withFloorParts, withNotes, type PackageContent, type PackageVersionInfo } from "@signal/core";
import { changedSheets, planSheet, rackSvg, renderPackage } from "../src/index";

const lookup = productLookup(SAMPLE_PRODUCTS);
let n = 0;
const newId = (p: string) => `${p}_${++n}`;

function content(change: (d: ReturnType<typeof sampleDesign>) => void = () => {}, rooms = 1): PackageContent {
  const design = sampleDesign();
  change(design);
  const ids = Array.from({ length: rooms }, (_, i) => `o${i}`);
  n = 0;
  return packageContent({
    doc: PackageDoc.parse({ parts: packageParts(ids, newId) }),
    project: { name: "HQ <fit-out>", client: "Acme", site: "1 Main St" },
    companyName: "Northline AV",
    rooms: ids.map((id, i) => ({ id: `r${i}`, name: `Room ${i}`, code: `RM-${i}` })),
    options: ids.map((id, i) => ({ id, roomId: `r${i}`, name: "Option A", status: "approved", design })),
    lookup,
  });
}
const issue = (rev: string, purpose: PackageVersionInfo["purpose"], name = ""): PackageVersionInfo => ({ name, rev, date: "2026-12-24", description: `Issue ${rev}`, by: "AD", purpose });

describe("drawing package", () => {
  it("numbers sheets by kind, across rooms, and lists them all on the cover", () => {
    const r = renderPackage({ content: content(undefined, 2), name: "Drawings", issues: [], draft: true });
    const numbers = r.pages.map((p) => p.number);
    expect(numbers[0]).toBe("AV-001");
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(numbers.filter((x) => x.startsWith("AV-4"))).toEqual(["AV-401", "AV-402"]);
    const covers = r.pages.filter((p) => p.kind === "cover").map((p) => p.html).join("");
    for (const x of numbers) expect(covers).toContain(`<a href="#sheet-${x}">${x}</a>`);
    expect(r.html).toContain("HQ &lt;fit-out&gt;");
    expect(r.html).not.toContain("HQ <fit-out>");
  });

  it("asks for each room's floor plan on a sheet that never prints, has no number and isn't a change", () => {
    const c = content();
    const now = { ...c, doc: withFloorParts(c.doc, ["o0"], newId) };
    const input = { name: "Drawings", issues: [], draft: true };
    const before = renderPackage({ ...input, content: c });
    const asking = renderPackage({ ...input, content: now, waiting: true });
    const sheet = asking.pages.find((p) => p.waiting)!;
    expect(sheet.number).toBe("");
    expect(sheet.html).toContain("Drag and drop the Room 0 floor plan here");
    expect(asking.html).not.toContain("Drag and drop");
    expect(asking.pages.filter((p) => !p.waiting).map((p) => p.number)).toEqual(before.pages.map((p) => p.number));
    expect(changedSheets(before, asking)).toEqual({ changed: [], removed: [] });
    expect(renderPackage({ ...input, content: now }).pages).toHaveLength(before.pages.length);
    expect(asking.empty).toEqual(before.empty);
  });

  it("carries a version's name and letter, and no status while it is live", () => {
    const draft = renderPackage({ content: content(), name: "Drawings", issues: [], draft: true });
    expect(draft.html).not.toMatch(/Draft|Status/);
    const issues = [issue("A", "review"), issue("B", null, "Sent for <construction>")];
    const sent = renderPackage({ content: content(), name: "Drawings", issues, draft: false });
    expect(sent.pages[1]!.html).toContain("Sent for &lt;construction&gt;");
    expect(sent.pages[0]!.html).toContain("Issue A");
    // Issued before versions had names.
    expect(sent.pages[0]!.html).toContain("For review");
    expect(renderPackage({ content: content(), name: "Drawings", issues, draft: true }).pages[1]!.html).toContain("After B");
  });

  it("runs a long schedule and a long index over more sheets, losing no row", () => {
    const r = renderPackage({
      content: content((d) => {
        const o = d.objects.find((x) => x.placement.kind !== "rack") ?? d.objects[0]!;
        for (let i = 0; i < 90; i++) d.objects.push({ ...o, id: `x${i}`, ref: `ZZ-${String(i).padStart(3, "0")}` });
      }, 14),
      name: "Drawings",
      issues: [],
      draft: true,
    });
    expect(r.pages.filter((p) => p.kind === "cover").length).toBeGreaterThan(1);
    const one = r.pages.filter((p) => p.kind === "devices" && p.room.startsWith("Room 0 "));
    expect(one.length).toBeGreaterThan(1);
    const all = one.map((p) => p.html).join("");
    for (let i = 0; i < 90; i++) expect(all.split(`<td>ZZ-${String(i).padStart(3, "0")}</td>`)).toHaveLength(2);
    expect(one[0]!.title).toContain(`(1 of ${one.length})`);
    const covers = r.pages.filter((p) => p.kind === "cover").map((p) => p.html).join("");
    // Each row leads to its sheet, from the second index sheet too.
    for (const p of r.pages) {
      expect(covers).toContain(`<a href="#sheet-${p.number}">${p.number}</a>`);
      expect(r.html.split(`id="sheet-${p.number}"`)).toHaveLength(2);
    }
  });

  it("lists each room's sheets under its name, said again where they run on to another sheet of the index", () => {
    const c = content(undefined, 14);
    // As in a package saved before rooms were kept together.
    const mixed = { ...c, doc: { ...c.doc, parts: [...c.doc.parts].sort((a, b) => a.kind.localeCompare(b.kind)) } };
    const r = renderPackage({ content: mixed, name: "Drawings", issues: [], draft: true });
    const covers = r.pages.filter((p) => p.kind === "cover").map((p) => p.html);
    expect(covers.length).toBeGreaterThan(1);
    const names = covers.map((html) => [...html.matchAll(/<tr class="room"><th colspan="2">(.*?)<\/th>/g)].map((m) => m[1]!));
    expect(new Set(names.flat()).size).toBe(14);
    for (const [i, on] of names.entries()) {
      expect(new Set(on).size).toBe(on.length);
      // Never a name alone at the foot, and every sheet starts with whose sheets come first.
      expect(covers[i]).not.toMatch(/<th colspan="2">[^<]*<\/th><\/tr>(<tr class="room">|<\/table>)/);
      if (i) expect(covers[i]).toMatch(/<th>Drawing<\/th><\/tr><tr (class="room"|data-to="sheet-AV-0)/);
    }
    const drawn = r.pages.filter((p) => p.kind !== "cover");
    expect(drawn.map((p) => p.heading!.id).filter((id, i, all) => id !== all[i - 1])).toHaveLength(14);
    expect(drawn.some((p) => p.short!.includes("Room "))).toBe(false);

    const { roomHeadings: _, ...before } = c;
    const old = renderPackage({ content: before, name: "Drawings", issues: [], draft: false });
    expect(old.pages[0]!.html).toContain("<small>");
    expect(old.pages[0]!.html).not.toContain('class="room"');
    expect(old.pages.some((p) => p.heading)).toBe(false);
  });

  it("says which parts have nothing to draw instead of printing empty sheets", () => {
    const r = renderPackage({ content: content((d) => ((d.racks = []), (d.objects = d.objects.filter((o) => o.placement.kind !== "rack")), (d.connections = []))), name: "Drawings", issues: [], draft: true });
    expect(r.empty.map((p) => p.kind)).toEqual(expect.arrayContaining(["racks", "cables"]));
    expect(r.pages.some((p) => p.kind === "racks")).toBe(false);
  });

  it("finds the sheets that changed since an issue", () => {
    const render = (c: PackageContent) => renderPackage({ content: c, name: "Drawings", issues: [], draft: true });
    expect(changedSheets(render(content()), render(content()))).toEqual({ changed: [], removed: [] });
    const { changed } = changedSheets(render(content()), render(content((d) => (d.objects[0]!.name = "Renamed device"))));
    expect(changed).toContain("AV-601");
    expect(changed).not.toContain("AV-001");
  });

  it("draws every cable on its own with its number, and lists them all in the legend", () => {
    // Several cables between the same two places, which a proposal would draw as one bundle.
    const c = content((d) => {
      const first = d.connections[0]!;
      const [from, to] = [first.from, first.to].map((r) => d.objects.find((o) => o.id === r.objectId)!);
      for (let i = 0; i < 12; i++) {
        from!.ports.push({ ...from!.ports.find((p) => p.id === first.from.portId)!, id: `out${i}` });
        to!.ports.push({ ...to!.ports.find((p) => p.id === first.to.portId)!, id: `in${i}` });
        d.connections.push({ ...first, id: `x${i}`, from: { ...first.from, portId: `out${i}` }, to: { ...first.to, portId: `in${i}` }, cable: { ...first.cable, tag: `X-${100 + i * 2}` } });
      }
    });
    const flow = renderPackage({ content: c, name: "Drawings", issues: [], draft: true }).pages.find((p) => p.kind === "flowmap")!;
    const [drawing, legend] = flow.html.split('<div class="legend');
    const ids = packageCables(c.flowmaps.o0!.design, c).map((r) => r.id);
    expect(ids.length).toBeGreaterThan(12);
    for (const id of ids) {
      expect(drawing).toContain(`>${id}</text>`);
      expect(legend).toContain(id);
    }
    expect(drawing).not.toMatch(/\d+ (×|cables)/);
  });

  it("names connectors on the flow and cable sheets, and leaves packages issued before that as they were", () => {
    const now = content();
    const { connectors: _c, ...before } = now;
    const drawn = (c: PackageContent, kind: string) => renderPackage({ content: c, name: "Drawings", issues: [], draft: true }).pages.filter((p) => p.kind === kind).map((p) => p.html).join("");
    expect(drawn(now, "flowmap")).toContain(">RJ45</text>");
    expect(drawn(now, "cables")).toContain("<th>Connector</th>");
    expect(drawn(before, "flowmap")).not.toContain(">RJ45</text>");
    expect(drawn(before, "cables")).not.toContain("<th>Connector</th>");
  });

  it("splits a large room's flow by system, losing no cable and no device", () => {
    const c = content((d) => {
      const [objects, connections] = [[...d.objects], [...d.connections]];
      const inArea = new Set(objects.filter((o) => o.placement.kind === "area").map((o) => o.id));
      for (let k = 1; k <= 5; k++) {
        for (const o of objects) if (inArea.has(o.id)) d.objects.push({ ...o, id: `${o.id}_${k}`, ref: `${o.ref}${k}` });
        for (const x of connections) {
          const end = (r: typeof x.from) => (inArea.has(r.objectId) ? { ...r, objectId: `${r.objectId}_${k}` } : r);
          d.connections.push({ ...x, id: `${x.id}_${k}`, from: end(x.from), to: end(x.to), cable: { ...x.cable, tag: undefined } });
        }
      }
    });
    const flow = renderPackage({ content: c, name: "Drawings", issues: [], draft: true }).pages.filter((p) => p.kind === "flowmap");
    expect(flow.map((p) => p.title.split(" · ").pop())).toEqual(["Video", "Audio", "Network", "Control", "No cables yet"]);
    expect(flow[1]!.label).toBe("Signal flow, audio · Room 0");
    const design = c.flowmaps.o0!.design;
    // Each cable is on one sheet, under its number; every device is on at least one.
    for (const { id } of packageCables(design, c)) expect(flow.filter((p) => p.html.includes(`>${id}</text>`))).toHaveLength(1);
    for (const o of design.objects) expect(flow.some((p) => p.html.includes(`>${o.ref}</text>`) || p.html.includes(`>${o.ref} `))).toBe(true);
    // A room that fits stays on one sheet.
    expect(renderPackage({ content: content(), name: "Drawings", issues: [], draft: true }).pages.filter((p) => p.kind === "flowmap")).toHaveLength(1);
  });

  it("draws who supplies and installs, and what is needed on site, with totals", () => {
    const c = content((d) => {
      d.objects[0]!.suppliedBy = "client";
      d.objects[0]!.siteNeeds = { outlets: 7 };
    });
    const r = renderPackage({ content: c, name: "Drawings", issues: [], draft: true });
    const [parties, site] = [r.pages.find((p) => p.kind === "parties")!, r.pages.filter((p) => p.kind === "site")];
    expect([parties.number, site[0]!.number]).toEqual(["AV-801", "AV-901"]);
    expect(parties.html).toContain("<td>Client</td><td>AV integrator</td>");
    const rows = siteSchedule(c.flowmaps.o0!.design, () => undefined);
    const all = site.map((p) => p.html).join("");
    for (const x of rows) expect(all).toContain(`<td>${x.ref}</td>`);
    expect(all).toContain("Set for device");
    expect(all).toContain("<td>Total</td>");
    expect(all).toContain(`<td>${rows.reduce((t, x) => t + x.outlets, 0)}</td>`);
  });

  it("draws blank panels plain, without their tag", () => {
    let blank = 0;
    const design = sampleDesign();
    const filled = fillRack(design, design.racks[0]!.id, productLookup(SAMPLE_PRODUCTS), { newId: () => `ob_bp${++blank}` });
    const svg = rackSvg(filled, productLookup(SAMPLE_PRODUCTS));
    expect(blank).toBeGreaterThan(0);
    expect(svg.match(/>Blank</g)?.length).toBe(blank);
    expect(svg).not.toContain("BP-01");
  });

  it("draws a room's floor plan first, at a standard scale that fits, from its stored file", () => {
    const c = content();
    // 24 × 12 m of a page, at 20 mm a point.
    const plan = { key: "plans/p/a&b.svg", name: "Level 2.pdf", page: 3, width: 1684, height: 1191, crop: { x: 100, y: 50, width: 1200, height: 600 }, mmPerUnit: 20, room: [] };
    c.doc = { ...c.doc, parts: [{ id: "f", kind: "floor", optionId: "o0", plan }, ...c.doc.parts] };
    const at = (href: string, unit: "mm" | "ft-in" = "mm", p = plan) =>
      renderPackage({ content: { ...c, doc: { ...c.doc, unit, parts: c.doc.parts.map((x) => (x.plan ? { ...x, plan: p } : x)) } }, name: "Drawings", issues: [], draft: true, plans: { [plan.key]: href } });
    const r = at("https://files.test/1?a=1&b=$&");
    const sheet = r.pages.find((x) => x.kind === "floor")!;
    expect([sheet.number, sheet.title, sheet.label]).toEqual(["AV-101", "Floor plan", "Floor plan · Room 0"]);
    expect(sheet.html).toContain("1:75");
    expect(sheet.html).toContain('viewBox="100 50 1200 600"');
    expect(sheet.html).toContain('href="https://files.test/1?a=1&amp;b=$&amp;"');
    expect(at("x", "ft-in").pages[1]!.html).toContain("3/16&quot; = 1&#39;-0&quot;");
    // A new link to the same file is not a change; a new crop is.
    expect(changedSheets(r, at("https://files.test/2")).changed).toEqual([]);
    expect(changedSheets(r, at("https://files.test/2", "mm", { ...plan, crop: { ...plan.crop, x: 0 } })).changed).toEqual(["AV-101"]);
  });

  it("shows the floor plan's doors and windows on the room's wall elevations", () => {
    const c = content();
    const room = [{ x: 100, y: 100 }, { x: 700, y: 100 }, { x: 700, y: 500 }, { x: 100, y: 500 }];
    const openings = [{ kind: "door" as const, a: { x: 200, y: 100 }, b: { x: 290, y: 100 } }];
    const plan = { key: "plans/p/a.svg", name: "a.pdf", width: 1000, height: 800, crop: { x: 0, y: 0, width: 1000, height: 800 }, mmPerUnit: 10, room, front: 0 as const, openings };
    const at = (p: Omit<typeof plan, "front"> & { front?: 0 }) => renderPackage({ content: { ...c, doc: { ...c.doc, parts: [{ id: "f", kind: "floor", optionId: "o0", plan: p }, ...c.doc.parts] } }, name: "Drawings", issues: [], draft: true, plans: { [plan.key]: "x" } });
    const front = (r: ReturnType<typeof at>) => r.pages.find((x) => x.kind === "elevations" && x.title.includes("Front"))!.html;
    expect(front(at(plan))).toContain('class="el-opening" data-kind="door"');
    expect(front(at({ ...plan, front: undefined }))).not.toContain("el-opening");
  });

  it("has added pages with a name of their own, numbered with the floor plans, that print empty until something is on them", () => {
    const c = content();
    const plan = { key: "plans/p/1.svg", name: "Level 2.pdf", page: 3, width: 1684, height: 1191, crop: { x: 100, y: 50, width: 1200, height: 600 }, mmPerUnit: 20, room: [] };
    const draw = (parts: PackageContent["doc"]["parts"], waiting: boolean) => renderPackage({ content: { ...c, doc: { ...c.doc, parts } }, name: "D", issues: [], draft: true, waiting, plans: {} });
    const page = { id: "p", kind: "page" as const, optionId: "o0", name: "Furniture plan" };
    const parts = [{ id: "f", kind: "floor" as const, optionId: "o0", plan }, page, { ...page, id: "q", name: " ", plan }];
    const [editing, printed] = [draw(parts, true), draw(parts, false)];
    expect(printed.pages.map((p) => [p.number, p.title])).toEqual([["AV-001", "Cover and sheet index"], ["AV-101", "Floor plan"], ["AV-102", "Furniture plan"], ["AV-103", "Drawing page"]]);
    expect(editing.pages[2]!.html).toContain("Drag and drop a drawing here");
    // The formats it takes are on the line below (Aditya, 2026-12-26).
    expect(editing.pages[2]!.html).toContain("<br/>PDF, DWG, DXF, PNG, JPG or WebP</p>");
    expect(printed.pages[2]!.html).not.toContain("plan-drop");
    expect(printed.pages[2]!.label).toBe("Furniture plan · Room 0");
    expect(changedSheets(printed, editing)).toEqual({ changed: [], removed: [] });
    // They are the room's floor plan's only by name: its devices stay on that.
    expect(planSheet(plan, "o0", { ...c, sizes: true }, "page").devices).toBeUndefined();
  });

  it("puts notes on the sheet they were written on, the cover too, and says which sheets that changes", () => {
    const c = content();
    const note = { id: "n", page: 0, x: 0.5, y: 0.25, width: 0.2, text: "Moved <b>\nto the left" };
    const draw = (doc: PackageContent["doc"]) => renderPackage({ content: { ...c, doc }, name: "D", issues: [], draft: true });
    const on = c.doc.parts.find((p) => p.kind === "flowmap")!;
    const [was, now, cover] = [draw(c.doc), draw(withNotes(c.doc, on.id, (n) => [...n, note])), draw(withNotes(c.doc, null, () => [note]))];
    const html = '<div class="note" data-note="n" style="left:50%;top:25%;width:20%">Moved &lt;b&gt;\nto the left</div>';
    expect(now.pages.filter((p) => p.html.includes(html)).map((p) => p.number)).toEqual(["AV-401"]);
    expect(now.html).toContain(html);
    expect(changedSheets(was, now).changed).toEqual(["AV-401"]);
    expect(cover.pages[0]!.html).toContain(html);
    // With fewer sheets than there were, it is on the last one.
    expect(draw(withNotes(c.doc, on.id, () => [{ ...note, page: 4 }])).pages.filter((p) => p.html.includes(html)).map((p) => p.number)).toEqual(["AV-401"]);
    const both = withNotes(withNotes(c.doc, on.id, () => [note]), null, () => [note]);
    expect(PackageDoc.parse(both)).toEqual(both);
    expect(withNotes(withNotes(both, on.id, () => []), null, () => [])).toEqual(c.doc);
  });
});
