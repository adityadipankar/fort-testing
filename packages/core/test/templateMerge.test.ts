import { describe, expect, it } from "vitest";
import { SAMPLE_PRODUCTS, STARTER_TEMPLATES, addTemplateToDesign, productLookup, starterTemplateDesign, validateDesign, type RoomDesign } from "../src";

let n = 0;
const newId = (p: string) => `${p}_m${++n}`;
const opts = { at: { x: 100, y: 2000 }, areaW: 400, rackW: 300, cardW: 260, gap: 48 };

describe("add a template into an existing flowmap", () => {
  const id = STARTER_TEMPLATES[0]!.id;
  const base = starterTemplateDesign(id, newId)!;
  const src = starterTemplateDesign(id, newId)!;

  it("keeps what's there and adds the template with fresh ids and refs", () => {
    const { design, added } = addTemplateToDesign(base, src, newId, opts);
    expect(design.objects).toHaveLength(base.objects.length + src.objects.length);
    expect(design.racks).toHaveLength(base.racks.length + src.racks.length);
    expect(design.areas).toHaveLength(base.areas.length + src.areas.length);
    expect(design.connections).toHaveLength(base.connections.length + src.connections.length);
    for (const list of [design.objects, design.racks, design.areas, design.connections]) expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
    const refs = [...design.objects.map((o) => o.ref), ...design.racks.map((r) => r.ref)];
    expect(new Set(refs).size).toBe(refs.length);
    const ports = new Set(design.objects.flatMap((o) => o.ports.map((p) => `${o.id}/${p.id}`)));
    for (const c of design.connections) {
      expect(ports.has(`${c.from.objectId}/${c.from.portId}`)).toBe(true);
      expect(ports.has(`${c.to.objectId}/${c.to.portId}`)).toBe(true);
    }
    expect(design.sketch).toEqual(base.sketch);
    expect(design.areas.slice(base.areas.length).every((a) => a.shapeId === undefined)).toBe(true);
    expect(design.groups.at(-1)!.ids).toEqual(added);
    for (const a of added) expect(design.layout[a]!.y).toBeGreaterThanOrEqual(opts.at.y);
    expect(Math.min(...added.map((a) => design.layout[a]!.x))).toBe(opts.at.x);
  });

  it("checks stay clean, even after adding the same template twice", () => {
    const lookup = productLookup(SAMPLE_PRODUCTS);
    const once = addTemplateToDesign(base, src, newId, opts).design;
    const twice: RoomDesign = addTemplateToDesign(once, starterTemplateDesign(id, newId)!, newId, { ...opts, at: { x: 100, y: 4000 } }).design;
    const before = validateDesign(base, lookup).length;
    expect(validateDesign(twice, lookup).length).toBe(before);
  });

  it("adds into an empty flowmap", () => {
    const empty: RoomDesign = { ...base, areas: [], racks: [], objects: [], connections: [], layout: {}, groups: [] };
    const { design } = addTemplateToDesign(empty, src, newId, opts);
    expect(design.objects).toHaveLength(src.objects.length);
  });
});
