import { describe, expect, it } from "vitest";
import {
  SAMPLE_PRODUCTS,
  assignCableIds,
  cableIdNumber,
  cableSchedule,
  cableScheduleTable,
  compareCableIds,
  connect,
  copySelection,
  disconnect,
  duplicateCableIds,
  formatCableId,
  isCableIdPattern,
  moveObjectToArea,
  pasteClip,
  productLookup,
  sampleDesign,
  updateConnection,
} from "../src";

const lookup = productLookup(SAMPLE_PRODUCTS);

describe("cable ID patterns", () => {
  it("formats and reads numbers with zero padding", () => {
    expect(formatCableId("C-###", 12)).toBe("C-012");
    expect(formatCableId("C-###", 1234)).toBe("C-1234");
    expect(formatCableId("CBL#/A", 7)).toBe("CBL7/A");
    expect(cableIdNumber("C-###", "C-012")).toBe(12);
    expect(cableIdNumber("C-###", "HDMI-1")).toBeNull();
    expect(cableIdNumber("CBL#/A", "CBL77/A")).toBe(77);
  });

  it("accepts one run of # only", () => {
    expect(isCableIdPattern("C-###")).toBe(true);
    expect(isCableIdPattern("C-")).toBe(false);
    expect(isCableIdPattern("C#-##")).toBe(false);
    expect(isCableIdPattern("#".repeat(25))).toBe(false);
    // A bad pattern falls back to the default rather than breaking numbering.
    expect(formatCableId("nope", 3)).toBe("C-003");
  });

  it("sorts IDs the way people read them", () => {
    expect(["C-10", "C-2", "C-1"].sort(compareCableIds)).toEqual(["C-1", "C-2", "C-10"]);
  });
});

describe("assignCableIds", () => {
  it("numbers every cable in order and leaves a numbered design alone", () => {
    const d = assignCableIds(sampleDesign());
    const tags = d.connections.map((c) => c.cable.tag);
    expect(tags.length).toBeGreaterThan(2);
    expect(tags.slice(0, 3)).toEqual(["C-001", "C-002", "C-003"]);
    expect(assignCableIds(d)).toBe(d);
  });

  it("keeps IDs when a cable is deleted and continues after the highest", () => {
    let d = assignCableIds(sampleDesign());
    const n = d.connections.length;
    d = disconnect(d, d.connections[0]!.id);
    const before = d.connections.map((c) => c.cable.tag);
    // Free a pair of ports by removing another cable, then reconnect them as a new cable.
    const old = d.connections[0]!;
    d = disconnect(d, old.id);
    const r = connect(d, old.from, old.to, "cn_new", SAMPLE_PRODUCTS);
    if ("error" in r) throw new Error(r.error);
    d = assignCableIds(r.design);
    expect(d.connections.slice(0, -1).map((c) => c.cable.tag)).toEqual(before.slice(1));
    expect(d.connections.at(-1)!.cable.tag).toBe(formatCableId("C-###", n + 1));
  });

  it("uses the team pattern and skips hand-typed IDs that collide", () => {
    let d = sampleDesign();
    d = updateConnection(d, d.connections[1]!.id, { cable: { ...d.connections[1]!.cable, tag: "X-1" } });
    const out = assignCableIds(d, "X-#");
    expect(out.connections.map((c) => c.cable.tag).slice(0, 3)).toEqual(["X-2", "X-1", "X-3"]);
    expect(duplicateCableIds(out).size).toBe(0);
  });

  it("gives pasted copies new IDs", () => {
    // Put both ends of the first cable in one area, then copy that area.
    let d = assignCableIds(sampleDesign());
    const c0 = d.connections.find((c) => d.objects.find((o) => o.id === c.from.objectId)?.placement.kind !== "rack" && d.objects.find((o) => o.id === c.to.objectId)?.placement.kind !== "rack")!;
    const area = d.areas[0]!;
    d = moveObjectToArea(moveObjectToArea(d, c0.from.objectId, area.id), c0.to.objectId, area.id);
    const clip = copySelection(d, { kind: "area", id: area.id })!;
    expect(clip.connections.length).toBeGreaterThan(0);
    let n = 0;
    const r = pasteClip(d, clip, { newId: (p) => `${p}_c${++n}`, lookup, offset: 40 });
    if ("error" in r) throw new Error(r.error);
    expect(r.design.connections.length).toBeGreaterThan(d.connections.length);
    const pasted = assignCableIds(r.design);
    expect(duplicateCableIds(pasted).size).toBe(0);
  });

  it("finds duplicates", () => {
    let d = assignCableIds(sampleDesign());
    d = updateConnection(d, d.connections[1]!.id, { cable: { ...d.connections[1]!.cable, tag: "C-001" } });
    expect([...duplicateCableIds(d)]).toEqual(["C-001"]);
  });
});

describe("cable schedule", () => {
  it("lists both ends, signal, cable type and length", () => {
    const d = assignCableIds(sampleDesign());
    const rows = cableSchedule(d, lookup);
    expect(rows).toHaveLength(d.connections.length);
    const r = rows[0]!;
    expect(r.id).toBe("C-001");
    expect(r.from.ref).toMatch(/\S/);
    expect(r.from.port).toMatch(/\S/);
    expect(r.to.ref).toMatch(/\S/);
    const t = cableScheduleTable(rows);
    expect(t.header[0]).toBe("Cable ID");
    expect(t.rows[0]![0]).toBe("C-001");
    expect(t.rows[0]).toHaveLength(t.header.length);
  });

  it("shows the IDs a design without them would get", () => {
    const rows = cableSchedule(sampleDesign(), lookup, "W###");
    expect(rows[0]!.id).toBe("W001");
  });
});
