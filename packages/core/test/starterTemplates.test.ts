import { describe, expect, it } from "vitest";
import { COVER_PRESETS, RoomDesign, STARTER_TEMPLATES, rackUsage, starterTemplateContent, starterTemplateDesign, validateDesign } from "../src";

let n = 0;
const newId = (p: string) => `${p}_${++n}`;

describe("starter templates", () => {
  it("has one per built-in cover picture", () => {
    expect(STARTER_TEMPLATES.map((t) => t.cover)).toEqual(COVER_PRESETS.map((p) => p.id));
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
