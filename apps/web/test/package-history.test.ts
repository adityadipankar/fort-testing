import { describe, expect, it } from "vitest";
import { PackageDoc, type PackagePart } from "@signal/core";
import { NO_HISTORY, recorded, redone, runTag, shownBy, undone, type Step } from "../src/drawings/packageHistory";

const plan = { key: "plans/p/1.svg", width: 100, height: 100, crop: { x: 0, y: 0, width: 100, height: 100 }, mmPerUnit: 10 };
const doc = (parts: object[], title = "") => PackageDoc.parse({ title, parts });
const [a, b] = [{ id: "a", kind: "floor", optionId: "o", plan }, { id: "b", kind: "page", optionId: "o", name: "Furniture" }];
const step = (before: PackageDoc, after: PackageDoc, at = 0, more: Partial<Step> = {}): Step => ({ before, after, back: {}, forth: {}, tag: runTag(before, after), at, ...more });
const withPart = (d: PackageDoc, id: string, change: (p: PackagePart) => PackagePart): PackageDoc => ({ ...d, parts: d.parts.map((p) => (p.id === id ? change(p) : p)) });

describe("undo and redo in a drawing package", () => {
  it("brings a deleted page back as it was, and takes it out again", () => {
    const before = doc([a, b]);
    const after = { ...before, parts: before.parts.slice(1) };
    const back = undone(recorded(NO_HISTORY, step(before, after)))!;
    expect(back.step.before.parts[0]!.plan).toEqual(before.parts[0]!.plan);
    expect(shownBy(after, before)).toBe("a");
    expect(undone(back.history)).toBeNull();
    expect(redone(back.history)!.step.after).toBe(after);
    // Something new leaves nothing to redo.
    expect(redone(recorded(back.history, step(before, after)))).toBeNull();
  });

  it("takes a slider's or a name's changes as one step, but not other ones", () => {
    const d0 = doc([a, b]);
    const fade = (d: PackageDoc, n: number) => withPart(d, "a", (p) => ({ ...p, plan: { ...p.plan!, fade: n } }));
    const [d1, d2] = [fade(d0, 10), fade(d0, 20)];
    let h = recorded(recorded(NO_HISTORY, step(d0, d1, 0)), step(d1, d2, 300));
    expect(h.past).toHaveLength(1);
    expect(undone(h)!.step).toMatchObject({ before: d0, after: d2 });
    h = recorded(h, step(d2, fade(d2, 30), 5000));
    expect(h.past).toHaveLength(2);
    const named = withPart(d2, "b", (p) => ({ ...p, name: "Furniture p" }));
    expect(runTag(d2, named)).toBe("name:b");
    const moved = { ...d2, parts: [...d2.parts].reverse() };
    expect(runTag(d2, moved)).toBeUndefined();
    expect(recorded(recorded(NO_HISTORY, step(d2, moved, 0)), step(moved, d2, 100)).past).toHaveLength(2);
  });

  it("keeps what moved on the flowmap in one go with its place on the plan", () => {
    const d = doc([a]);
    const wall = step(d, d, 0, { back: { o: { objects: { x: { alongWallMm: 100 } } } }, forth: { o: { objects: { x: { alongWallMm: 200 } } } } });
    const next = withPart(d, "a", (p) => ({ ...p, plan: { ...p.plan!, front: 0 as const } }));
    const h = recorded(recorded(NO_HISTORY, wall), step(d, next), true);
    expect(h.past).toHaveLength(1);
    expect(h.past[0]).toMatchObject({ before: d, after: next, back: wall.back, forth: wall.forth });
  });
});
