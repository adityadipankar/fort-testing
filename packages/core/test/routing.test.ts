import { describe, expect, it } from "vitest";
import { moveSegment, pinnedVia, routeCables, type RouteBox } from "../src/routing";

const opts = { lead: 24, clearance: 12, lane: 16 };
const orthogonal = (pts: { x: number; y: number }[]) => pts.every((p, i) => i === 0 || p.x === pts[i - 1]!.x || p.y === pts[i - 1]!.y);
const crosses = (pts: { x: number; y: number }[], b: RouteBox) =>
  pts.some((p, i) => {
    if (!i) return false;
    const q = pts[i - 1]!;
    const lo = { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y) };
    const hi = { x: Math.max(p.x, q.x), y: Math.max(p.y, q.y) };
    return hi.x > b.x && lo.x < b.x + b.w && hi.y > b.y && lo.y < b.y + b.h;
  });

describe("routeCables", () => {
  const a: RouteBox = { id: "a", x: 0, y: 0, w: 100, h: 100 };
  const b: RouteBox = { id: "b", x: 300, y: 0, w: 100, h: 100 };
  const wall: RouteBox = { id: "w", x: 150, y: -40, w: 80, h: 200 };

  it("goes around a card in the way, orthogonally, with straight leads", () => {
    const [r] = routeCables([{ id: "c", a: { x: 100, y: 50, side: "r" }, b: { x: 300, y: 50, side: "l" } }], [a, b, wall], opts);
    expect(orthogonal(r!.points)).toBe(true);
    expect(crosses(r!.points, wall)).toBe(false);
    expect(r!.points[1]!.y).toBe(50);
    expect(r!.points[1]!.x - 100).toBeGreaterThanOrEqual(24);
    expect(r!.points.at(-1)).toEqual({ x: 300, y: 50 });
  });

  it("leads cables out through a rack's side and never runs them over the rack or its devices", () => {
    // A rack at x 500..700 with three devices stacked in it; ports on both sides of each device.
    const rack: RouteBox = { id: "rk", x: 500, y: 0, w: 200, h: 300, soft: true };
    const devs: RouteBox[] = [0, 1, 2].map((i) => ({ id: `d${i}`, x: 530, y: 20 + i * 90, w: 160, h: 60 }));
    const area: RouteBox = { id: "area", x: 0, y: 100, w: 120, h: 120 };
    const cables = [
      // From a card on the left into the middle device's left (IN) side.
      { id: "in", a: { x: 120, y: 160, side: "r" as const, owner: "area" }, b: { x: 530, y: 140, side: "l" as const, within: ["rk"], owner: "d1" } },
      // Out of the bottom device's right (OUT) side, back to the card on the left.
      { id: "out", a: { x: 690, y: 230, side: "r" as const, within: ["rk"], owner: "d2" }, b: { x: 0, y: 190, side: "l" as const, owner: "area" } },
      // Between two devices of the same rack.
      { id: "loop", a: { x: 690, y: 50, side: "r" as const, within: ["rk"], owner: "d0" }, b: { x: 530, y: 230, side: "l" as const, within: ["rk"], owner: "d2" } },
    ];
    const rs = routeCables(cables, [rack, ...devs, area], opts);
    for (const r of rs) {
      expect(orthogonal(r.points)).toBe(true);
      // Leave out the straight leads from each port to the rack's edge: everything else stays off the rack.
      const pts = r.points.slice(1, -1);
      expect(crosses(pts, { ...rack, w: rack.w - 1, x: rack.x + 0.5 })).toBe(false);
      for (const d of devs) expect(crosses(pts, d)).toBe(false);
    }
    // The lead goes level straight out of the rack's side.
    const out = rs.find((r) => r.id === "out")!;
    expect(out.points[1]!.y).toBe(230);
    expect(out.points[1]!.x).toBeGreaterThan(700);
  });

  it("runs straight across when nothing is in the way", () => {
    const [r] = routeCables([{ id: "c", a: { x: 100, y: 50, side: "r" }, b: { x: 300, y: 50, side: "l" } }], [a, b], opts);
    expect(r!.points).toEqual([
      { x: 100, y: 50 },
      { x: 300, y: 50 },
    ]);
  });

  it("spreads cables sharing a run a lane apart", () => {
    const cables = [10, 25, 40, 55].map((y, i) => ({ id: `c${i}`, a: { x: 100, y, side: "r" as const }, b: { x: 300, y: 95 - y, side: "l" as const } }));
    const rs = routeCables(cables, [a, b], opts);
    const xs = rs.map((r) => r.points.find((p, i) => i > 0 && i < r.points.length - 1)!.x).sort((p, q) => p - q);
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(16);
    for (const r of rs) expect(orthogonal(r.points)).toBe(true);
  });

  it("keeps labels on parallel cables a gap apart, staggered along the run", () => {
    const L = { w: 70, h: 14 };
    const far: RouteBox = { id: "f", x: 600, y: 0, w: 100, h: 100 };
    const cables = [20, 40, 60, 80].map((y, i) => ({ id: `c${i}`, a: { x: 100, y, side: "r" as const }, b: { x: 600, y, side: "l" as const }, label: L }));
    const rs = routeCables(cables, [a, far], { lead: 24, clearance: 12, lane: 20, labelGap: 8 });
    const ls = rs.map((r) => r.label!);
    for (let i = 0; i < ls.length; i++)
      for (let j = i + 1; j < ls.length; j++) {
        const dx = Math.abs(ls[i]!.x - ls[j]!.x) - L.w;
        const dy = Math.abs(ls[i]!.y - ls[j]!.y) - L.h;
        expect(Math.max(dx, dy)).toBeGreaterThanOrEqual(8);
      }
  });

  it("keeps a pinned cable's bends and re-attaches its leads", () => {
    const [r] = routeCables([{ id: "c", a: { x: 100, y: 60, side: "r" }, b: { x: 300, y: 20, side: "l" }, via: [{ x: 140, y: 50 }, { x: 140, y: 200 }, { x: 260, y: 200 }, { x: 260, y: 30 }] }], [a, b], opts);
    expect(r!.pinned).toBe(true);
    expect(r!.points).toEqual([
      { x: 100, y: 60 },
      { x: 140, y: 60 },
      { x: 140, y: 200 },
      { x: 260, y: 200 },
      { x: 260, y: 20 },
      { x: 300, y: 20 },
    ]);
  });

  it("drags a segment and keeps the leads level", () => {
    const pts = [
      { x: 100, y: 50 },
      { x: 200, y: 50 },
      { x: 200, y: 80 },
      { x: 300, y: 80 },
    ];
    const moved = moveSegment(pts, 1, 30);
    expect(moved[0]).toEqual({ x: 100, y: 50 });
    expect(moved.at(-1)).toEqual({ x: 300, y: 80 });
    expect(orthogonal(moved)).toBe(true);
    expect(moved.some((p) => p.x === 230)).toBe(true);
    expect(pinnedVia(moved).length).toBe(moved.length - 2);
  });

  it("is quick enough to run while dragging", () => {
    const boxes: RouteBox[] = [];
    for (let c = 0; c < 5; c++) for (let r = 0; r < 8; r++) boxes.push({ id: `${c}-${r}`, x: c * 400, y: r * 160, w: 280, h: 130 });
    const cables = Array.from({ length: 60 }, (_, i) => {
      const s = boxes[(i * 7) % boxes.length]!;
      const t = boxes[(i * 13 + 5) % boxes.length]!;
      return { id: `k${i}`, a: { x: s.x + 280, y: s.y + 40 + (i % 5) * 16, side: "r" as const }, b: { x: t.x, y: t.y + 40 + (i % 4) * 16, side: "l" as const }, label: { w: 80, h: 14 } };
    });
    const t0 = performance.now();
    const rs = routeCables(cables, boxes, opts);
    const ms = performance.now() - t0;
    expect(rs.every((r) => orthogonal(r.points))).toBe(true);
    expect(ms).toBeLessThan(400);
    console.log(`60 cables, 40 cards: ${ms.toFixed(0)} ms`);
  });
});
