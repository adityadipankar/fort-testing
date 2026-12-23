import { describe, expect, it } from "vitest";
import { COVER_PRESETS, RoomDesign, STARTER_GROUPS, STARTER_TEMPLATES, rackUsage, starterTemplateContent, starterTemplateDesign, validateDesign } from "../src";

let n = 0;
const newId = (p: string) => `${p}_${++n}`;

describe("starter templates", () => {
  it("has one per built-in cover picture, and more", () => {
    const covers = STARTER_TEMPLATES.map((t) => t.cover).filter(Boolean);
    expect([...covers].sort()).toEqual(COVER_PRESETS.map((p) => p.id).sort());
    expect(STARTER_TEMPLATES).toHaveLength(64);
    expect(new Set(STARTER_TEMPLATES.map((t) => t.id)).size).toBe(64);
    expect(new Set(STARTER_TEMPLATES.map((t) => t.name)).size).toBe(64);
  });

  it("lists every group, in order", () => {
    expect([...new Set(STARTER_TEMPLATES.map((t) => t.group))]).toEqual(STARTER_GROUPS.map((g) => g.id));
  });

  for (const t of STARTER_TEMPLATES) {
    it(`${t.name} is a complete design the checks pass`, () => {
      const d = starterTemplateDesign(t.id, newId)!;
      expect(() => RoomDesign.parse(d)).not.toThrow();
      const issues = validateDesign(d, () => undefined);
      expect(issues.map((i) => `${i.severity} ${i.code}: ${i.message}`)).toEqual([]);
      expect(d.objects.length).toBeGreaterThan(5);
      expect(d.connections.length).toBeGreaterThan(5);
      for (const r of d.racks) expect(rackUsage(d, r.id, () => undefined).freeU).toBeGreaterThan(0);
      // Every area is drawn on the sketch, and room devices sit inside their area.
      for (const a of d.areas) expect(d.sketch.shapes.some((s) => s.id === a.shapeId)).toBe(true);
      for (const o of d.objects) if (o.placement.kind === "area") expect(o.placement.position).toBeDefined();
      // Nothing is left floating: every device with a signal port has a cable on it.
      const wired = new Set(d.connections.flatMap((c) => [c.from.objectId, c.to.objectId]));
      expect(d.objects.filter((o) => o.ports.some((p) => p.signal !== "power") && !wired.has(o.id)).map((o) => o.name)).toEqual([]);
      // Areas never sit exactly on top of each other on the sketch.
      const spots = d.areas.map((a) => JSON.stringify(d.sketch.shapes.find((s) => s.id === a.shapeId)!.points));
      expect(new Set(spots).size).toBe(spots.length);
    });
  }

  it("gives fresh ids every time", () => {
    const a = starterTemplateDesign("starter:meeting-room", newId)!;
    const b = starterTemplateDesign("starter:meeting-room", newId)!;
    expect(a.objects[0]!.id).not.toBe(b.objects[0]!.id);
    expect(a.connections.length).toBe(b.connections.length);
  });

  it("makes a sketch without the engineering layer", () => {
    const c = starterTemplateContent("starter:classroom", newId)!;
    expect(c.sketch.connections).toHaveLength(0);
    expect(c.sketch.racks).toHaveLength(0);
    expect(c.sketch.objects.every((o) => o.ports.length === 0)).toBe(true);
    expect(c.flowmaps).toHaveLength(1);
    expect(starterTemplateDesign("starter:nope", newId)).toBeUndefined();
  });
});
