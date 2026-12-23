import { describe, expect, it } from "vitest";
import { cableBundles, cableIdRanges, trunkText } from "../src/bundles";
import { RoomDesign, type Connection, type SignalType } from "../src/model";
import { fanOut, routeBundled, routeCables, type CableRequest, type RouteBox } from "../src/routing";
import { STARTER_TEMPLATES, starterTemplateContent } from "../src/starterTemplates";

const opts = { lead: 24, clearance: 12, lane: 20, labelGap: 8 };

/** Four cards in a column on the left, a tall one on the right, a cable from each. */
const column = (n: number, bundle?: string) => {
  const boxes: RouteBox[] = [...Array.from({ length: n }, (_, i) => ({ id: `d${i}`, x: 0, y: i * 120, w: 100, h: 100 })), { id: "far", x: 600, y: 0, w: 100, h: n * 120 }];
  const cables: CableRequest[] = Array.from({ length: n }, (_, i) => ({
    id: `c${i}`,
    a: { x: 100, y: i * 120 + 50, side: "r", owner: `d${i}` },
    b: { x: 600, y: 200 + i * 12, side: "l", owner: "far" },
    label: { w: 60, h: 12 },
    bundle,
  }));
  return { boxes, cables };
};

describe("routeBundled", () => {
  it("runs a bundle as one trunk that splits near the ports", () => {
    const { boxes, cables } = column(4, "k");
    const { routes, trunks } = routeBundled(cables, boxes, opts, () => ({ w: 80, h: 12 }));
    expect(trunks).toHaveLength(1);
    const t = trunks[0]!;
    expect(t.cables).toEqual(["c0", "c1", "c2", "c3"]);
    expect(t.labelled).toHaveLength(4);
    expect(t.label).toBeDefined();
    // Each cable still goes port to port, on its own lead.
    routes.forEach((r, i) => {
      expect(r.points[0]).toEqual({ x: 100, y: i * 120 + 50 });
      expect(r.points.at(-1)).toEqual({ x: 600, y: 200 + i * 12 });
      for (let k = 1; k < r.points.length; k++) expect(r.points[k]!.x === r.points[k - 1]!.x || r.points[k]!.y === r.points[k - 1]!.y).toBe(true);
    });
  });

  it("draws every shared stretch once", () => {
    const { boxes, cables } = column(6, "k");
    const { trunks } = routeBundled(cables, boxes, opts);
    const seen = new Set<string>();
    for (const p of trunks.flatMap((t) => t.paths))
      for (let i = 1; i < p.length; i++) {
        const [a, b] = [p[i - 1]!, p[i]!];
        const steps = Math.floor(Math.abs(a.x - b.x) + Math.abs(a.y - b.y));
        for (let s = 0; s < steps; s++) {
          const f = (s + 0.5) / steps;
          const k = `${(a.x + (b.x - a.x) * f).toFixed(1)},${(a.y + (b.y - a.y) * f).toFixed(1)}`;
          expect(seen.has(k)).toBe(false);
          seen.add(k);
        }
      }
    expect(seen.size).toBeGreaterThan(300);
  });

  it("opens a bundle into cables side by side, each with its own label", () => {
    const { boxes, cables } = column(6, "k");
    const { routes, trunks } = routeBundled(cables, boxes, opts);
    const open = fanOut(cables, routes, trunks[0]!.cables, boxes, opts);
    expect(open.map((r) => r.id)).toEqual(trunks[0]!.cables);
    // No two cables run on the same line any more, and both ends stay on their ports.
    const runs = open.flatMap((r) => r.points.slice(1).map((b, i) => ({ id: r.id, a: r.points[i]!, b })));
    for (const s of runs)
      for (const t of runs) {
        if (s.id >= t.id) continue;
        for (const [at, along] of [["x", "y"], ["y", "x"]] as const) {
          if (s.a[at] !== s.b[at] || t.a[at] !== t.b[at] || Math.abs(s.a[at] - t.a[at]) > 1) continue;
          const shared = Math.min(Math.max(s.a[along], s.b[along]), Math.max(t.a[along], t.b[along])) - Math.max(Math.min(s.a[along], s.b[along]), Math.min(t.a[along], t.b[along]));
          expect(shared).toBeLessThanOrEqual(0.01);
        }
      }
    for (const r of open) {
      const was = routes.find((x) => x.id === r.id)!;
      expect(r.points[0]).toEqual(was.points[0]);
      expect(r.points.at(-1)).toEqual(was.points.at(-1));
    }
    expect(new Set(open.map((r) => `${r.label!.x},${r.label!.y}`)).size).toBe(open.length);
    // The closed routes are left as they were.
    expect(routes).toEqual(routeBundled(cables, boxes, opts).routes);
  });

  it("lists the names one below the other when a channel is too narrow for them", () => {
    const { boxes, cables } = column(8, "k");
    // The far card close by: eight cables down one 60 px channel.
    boxes.at(-1)!.x = 160;
    cables.forEach((c, i) => Object.assign(c.b, { x: 160, y: 200 + i * 12 }));
    const { routes, trunks } = routeBundled(cables, boxes, opts);
    const open = fanOut(cables, routes, trunks[0]!.cables, boxes, opts);
    const pills = open.map((r) => r.label!);
    pills.forEach((a, i) => pills.slice(i + 1).forEach((b) => expect(Math.abs(a.x - b.x) >= 60 || Math.abs(a.y - b.y) >= 12).toBe(true)));
    // Every name sits on its own cable.
    open.forEach((r) => {
      const on = r.points.slice(1).some((b, i) => {
        const a = r.points[i]!;
        return a.x === b.x && Math.abs(a.x - r.label!.x) <= 30 && r.label!.y >= Math.min(a.y, b.y) - 6 && r.label!.y <= Math.max(a.y, b.y) + 6;
      });
      expect(on).toBe(true);
    });
  });

  it("leaves cables alone without a bundle, and a pinned cable out of its bundle", () => {
    const loose = column(4);
    expect(routeBundled(loose.cables, loose.boxes, opts).trunks).toEqual([]);
    const { boxes, cables } = column(4, "k");
    cables[1]!.via = [{ x: 300, y: 170 }, { x: 300, y: 212 }];
    const { routes, trunks } = routeBundled(cables, boxes, opts);
    expect(trunks.flatMap((t) => t.cables)).not.toContain("c1");
    expect(routes[1]).toMatchObject({ pinned: true });
    expect(routes[1]!.points[1]!.x).toBe(300);
  });

  it("keeps two bundles a lane apart", () => {
    const { boxes, cables } = column(4, "k");
    cables.forEach((c, i) => (c.bundle = i < 2 ? "power" : "signal"));
    const { trunks } = routeBundled(cables, boxes, opts);
    expect(trunks).toHaveLength(2);
    const upright = (t: (typeof trunks)[number]) => t.paths.flatMap((p) => p.slice(1).flatMap((q, i) => (q.x === p[i]!.x ? [{ x: q.x, lo: Math.min(q.y, p[i]!.y), hi: Math.max(q.y, p[i]!.y) }] : [])));
    for (const a of upright(trunks[0]!)) for (const b of upright(trunks[1]!)) if (a.lo < b.hi && a.hi > b.lo) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(10);
  });
});

const device = (id: string, placement: object, ports: [string, SignalType][]) => ({
  id, ref: id, name: id, objectType: "display", placement, ports: ports.map(([p, signal]) => ({ id: p, name: p, signal, direction: "bidirectional" })),
});
const cable = (id: string, from: string, to: string) => {
  const [a, b] = [from.split("."), to.split(".")];
  return { id, from: { objectId: a[0], portId: a[1] }, to: { objectId: b[0], portId: b[1] } };
};

describe("cableBundles", () => {
  const wall = { kind: "area", areaId: "wall" };
  const desk = { kind: "area", areaId: "desk" };
  const rack = { kind: "rack", rackId: "r", startU: 1 };
  const ports: [string, SignalType][] = [["s1", "hdmi"], ["s2", "poe"], ["p1", "power"], ["p2", "power"]];
  const design = (connections: object[]) =>
    ({ ...RoomDesign.parse({}), objects: [device("a", wall, ports), device("b", wall, ports), device("c", wall, ports), device("d", desk, ports), device("sw", rack, ports)], connections }) as unknown as RoomDesign;

  it("groups cables between the same two places, either way round, power apart", () => {
    const b = cableBundles(design([cable("1", "a.s1", "sw.s1"), cable("2", "sw.s2", "b.s2"), cable("3", "a.p1", "sw.p1"), cable("4", "b.p1", "sw.p2"), cable("5", "d.s1", "sw.s1")]));
    expect(b.get("1")).toBe(b.get("2"));
    expect(b.get("3")).toBe(b.get("4"));
    expect(b.get("1")).not.toBe(b.get("3"));
    expect(b.has("5")).toBe(false);
  });

  it("inside one area, gathers a device's fan-out but not a daisy chain's far links", () => {
    const b = cableBundles(design([cable("1", "a.p1", "b.p1"), cable("2", "a.p2", "c.p1"), cable("3", "b.s1", "c.s1")]));
    expect(b.get("1")).toBe(b.get("2"));
    expect(b.has("3")).toBe(false);
  });

  it("covers the starter templates", () => {
    let n = 0;
    for (const t of STARTER_TEMPLATES) expect(cableBundles(starterTemplateContent(t.id, (p) => `${p}${n++}`)!.flowmaps[0]!.design).size).toBeGreaterThan(0);
  });
});

describe("trunk labels", () => {
  it("shortens runs of cable IDs", () => {
    expect(cableIdRanges(["C-003", "C-001", "C-002"])).toBe("C-001–C-003");
    expect(cableIdRanges(["C-001", "C-002"])).toBe("C-001, C-002");
    expect(cableIdRanges(["C-009", "C-010", "C-011", "C-020"])).toBe("C-009–C-011, C-020");
    expect(cableIdRanges(["A1", "A3", "A5", "A7", "A9"])).toBe("A1, A3 +3");
  });

  it("names the type only when every cable shares it", () => {
    const c = (id: string, tag: string) => ({ ...cable(id, "a.s1", "b.s1"), cable: { tag }, note: "" }) as Connection;
    const list = [c("1", "C-001"), c("2", "C-002"), c("3", "C-003")];
    expect(trunkText(list, () => "Cat6A")).toBe("3 × Cat6A · C-001–C-003");
    expect(trunkText(list, (x) => x.id)).toBe("3 cables · C-001–C-003");
    expect(trunkText(list, () => "Cat6A", { ids: false })).toBe("3 × Cat6A");
  });

  it("routeCables still answers in order", () => {
    const { boxes, cables } = column(3, "k");
    expect(routeCables(cables, boxes, opts).map((r) => r.id)).toEqual(["c0", "c1", "c2"]);
  });
});
