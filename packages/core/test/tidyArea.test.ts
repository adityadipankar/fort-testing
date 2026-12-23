import { describe, expect, it } from "vitest";
import { pinCable, sampleDesign, tidyCablesOf, tidyCards } from "../src";

const opts = { cardW: 200, left: 24, top: 24, gap: 16, colGap: 40 };

describe("tidying an area", () => {
  it("lines cards up in the columns they're roughly in, evenly spaced", () => {
    const out = tidyCards({ a: { x: 40, y: 90, h: 100 }, b: { x: 25, y: 300, h: 50 }, c: { x: 260, y: 30, h: 80 }, d: { x: 300, y: 210, h: 80 } }, opts);
    expect(out).toEqual({ a: { x: 24, y: 24 }, b: { x: 24, y: 140 }, c: { x: 264, y: 24 }, d: { x: 264, y: 120 } });
  });

  it("changes nothing the second time", () => {
    const cards = { a: { x: 70, y: 60, h: 100 }, b: { x: 190, y: 40, h: 90 }, c: { x: 500, y: 400, h: 80 } };
    const out = tidyCards(cards, opts);
    const after = Object.fromEntries(Object.entries(cards).map(([id, c]) => [id, { ...c, ...out[id] }]));
    expect(tidyCards(after, opts)).toEqual({});
  });

  it("leaves locked cards alone and steps past them", () => {
    const out = tidyCards({ a: { x: 30, y: 30, h: 100 }, lock: { x: 24, y: 100, h: 60 }, b: { x: 24, y: 200, h: 40 } }, { ...opts, fixed: (id) => id === "lock" });
    expect(out).toEqual({ a: { x: 24, y: 176 }, b: { x: 24, y: 292 } });
  });

  it("frees only the pinned cables of what moved", () => {
    const base = sampleDesign();
    const pts = [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 9 }, { x: 9, y: 9 }];
    const first = base.connections[0]!;
    const other = base.connections.find((c) => ![c.from.objectId, c.to.objectId].includes(first.from.objectId))!;
    const next = tidyCablesOf(pinCable(pinCable(base, first.id, pts), other.id, pts), [first.from.objectId]);
    expect(next.connections.find((c) => c.id === first.id)!.via).toBeUndefined();
    expect(next.connections.find((c) => c.id === other.id)!.via).toBeDefined();
  });
});
