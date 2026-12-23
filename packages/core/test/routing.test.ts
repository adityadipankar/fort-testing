import { describe, expect, it } from "vitest";
import { moveSegment, pinnedVia, routeBundled, routeCables, snapSegment, type RouteBox } from "../src/routing";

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

  describe("around the room an area's name grows into", () => {
    // Two cards with a wall of an area between them, its name on top: 20 tall at 100%, 40 zoomed out.
    const area: RouteBox = { id: "area", x: 150, y: 0, w: 200, h: 200 };
    const name: RouteBox = { id: "label:area", x: 150, y: -20, w: 90, h: 20 };
    const grown: RouteBox = { id: "label:area:grown", x: 150, y: -40, w: 180, h: 40, name: true };
    const floor: RouteBox = { id: "floor", x: -200, y: 220, w: 900, h: 400 };
    const left: RouteBox = { id: "left", x: 0, y: 0, w: 100, h: 100 };
    const right: RouteBox = { id: "right", x: 400, y: 0, w: 100, h: 100 };
    const cable = (id: string, y: number, bundle?: string) => ({ id, a: { x: 100, y, side: "r" as const, owner: "left" }, b: { x: 400, y, side: "l" as const, owner: "right" }, label: { w: 60, h: 14 }, bundle });
    const boxes = [area, name, floor, left, right];
    const pill = (at: { x: number; y: number; turned?: boolean }) => (at.turned ? { x: at.x - 7, y: at.y - 30, w: 14, h: 60 } : { x: at.x - 30, y: at.y - 7, w: 60, h: 14 });
    const over = (p: { x: number; y: number; w: number; h: number }, b: RouteBox) => p.x < b.x + b.w && p.x + p.w > b.x && p.y < b.y + b.h && p.y + p.h > b.y;

    it("keeps the cables and their labels off it", () => {
      // Without that room, a cable runs through it.
      expect(crosses(routeCables([cable("c1", 30)], boxes, opts)[0]!.points, grown)).toBe(true);
      const rs = routeCables([cable("c1", 30), cable("c2", 60), cable("c3", 80)], [...boxes, grown], opts);
      for (const r of rs) {
        expect(crosses(r.points, grown)).toBe(false);
        expect(over(pill(r.label!), grown)).toBe(false);
      }
    });

    it("keeps a bundle together around it", () => {
      const { routes, trunks } = routeBundled([cable("c1", 30, "b"), cable("c2", 60, "b")], [...boxes, grown], opts, () => ({ w: 60, h: 14 }));
      expect(trunks).toHaveLength(1);
      expect(trunks[0]!.cables).toEqual(["c1", "c2"]);
      for (const r of routes) expect(crosses(r.points, grown)).toBe(false);
      expect(over(pill(trunks[0]!.label!), grown)).toBe(false);
    });

    it("still passes, off the name itself, when there is no other way", () => {
      const roof: RouteBox = { id: "roof", x: -5000, y: -450, w: 10000, h: 400 };
      const [r] = routeCables([cable("c1", 30)], [...boxes, roof, grown].map((b) => (b.id === "floor" ? { ...b, x: -5000, w: 10000, y: 200 } : b)), opts);
      expect(crosses(r!.points, name)).toBe(false);
      expect(crosses(r!.points, roof)).toBe(false);
      expect(crosses(r!.points, grown)).toBe(true);
    });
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

  it("turns the label along the cable when its longest run is upright", () => {
    const L = { w: 70, h: 14 };
    const low: RouteBox = { id: "low", x: 200, y: 400, w: 100, h: 100 };
    const [tall] = routeCables([{ id: "c", a: { x: 100, y: 50, side: "r" }, b: { x: 200, y: 450, side: "l" }, label: L }], [a, low], opts);
    expect(tall!.label!.turned).toBe(true);
    expect(tall!.label!.x).toBe(tall!.points[1]!.x);
    // Longer across than up, or too short to hold the name: it stays level.
    const [wide] = routeCables([{ id: "c", a: { x: 100, y: 50, side: "r" }, b: { x: 900, y: 90, side: "l" }, label: L }], [a], opts);
    expect(wide!.label!.turned).toBeUndefined();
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

describe("snapSegment", () => {
  // Port, along, down, along, down, along, port: three level parts at y 50, 80 and 120.
  const stairs = [
    { x: 100, y: 50 },
    { x: 150, y: 50 },
    { x: 150, y: 80 },
    { x: 250, y: 80 },
    { x: 250, y: 120 },
    { x: 400, y: 120 },
  ];

  it("snaps a part into line with the lead and drops the step between them", () => {
    const r = snapSegment(stairs, 2, -26, 6);
    expect(r.delta).toBe(-30);
    expect(r.points).toEqual([
      { x: 100, y: 50 },
      { x: 250, y: 50 },
      { x: 250, y: 120 },
      { x: 400, y: 120 },
    ]);
    expect(r.guides).toEqual([{ axis: "y", at: 50, from: 100, to: 250 }]);
  });

  it("leaves a part where it is dragged when nothing is close, or with snapping off", () => {
    expect(snapSegment(stairs, 2, -15, 6)).toMatchObject({ delta: -15, guides: [] });
    expect(snapSegment(stairs, 2, -26, 0).points).toHaveLength(6);
  });

  it("merges upright parts, and a near miss on the far side joins in", () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 50, y: 40 },
      { x: 90, y: 40 },
      { x: 90, y: 80 },
      { x: 54, y: 80 },
      { x: 54, y: 120 },
      { x: 200, y: 120 },
    ];
    expect(snapSegment(pts, 3, -39, 6).points).toEqual([
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 50, y: 120 },
      { x: 200, y: 120 },
    ]);
  });

  it("closes a detour back to a straight cable, which stays pinned straight", () => {
    const detour = [
      { x: 100, y: 50 },
      { x: 150, y: 50 },
      { x: 150, y: 90 },
      { x: 250, y: 90 },
      { x: 250, y: 50 },
      { x: 300, y: 50 },
    ];
    const r = snapSegment(detour, 2, -37, 6);
    expect(r.points).toEqual([
      { x: 100, y: 50 },
      { x: 300, y: 50 },
    ]);
    const [again] = routeCables([{ id: "c", a: { x: 100, y: 50, side: "r" }, b: { x: 300, y: 50, side: "l" }, via: pinnedVia(r.points) }], [], opts);
    expect(again!.pinned).toBe(true);
    expect(again!.points).toEqual(r.points);
  });

  it("lines up with another cable end to end, and keeps a lane away side by side", () => {
    const ahead = [{ x: 500, y: 95 }, { x: 600, y: 95 }];
    expect(snapSegment(stairs, 2, 13, 6, [ahead], 20)).toMatchObject({ delta: 15, guides: [{ axis: "y", at: 95, from: 150, to: 600 }] });
    const beside = [{ x: 120, y: 75 }, { x: 300, y: 75 }];
    expect(snapSegment(stairs, 2, 13, 6, [beside], 20)).toMatchObject({ delta: 15, guides: [] });
  });
});
