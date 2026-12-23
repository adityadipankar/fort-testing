import type { Point, RoomDesign } from "./model";
import type { SnapGuide } from "./snap";

/*
 * Cable routing for the signal flow map. Every cable leaves its port in a
 * straight lead, then finds an orthogonal path around device cards (and,
 * at a cost, through racks it doesn't belong to), with as few bends as it can.
 * Cables that end up sharing a run are spread side by side, ordered so they
 * cross as little as possible, and each cable's label is placed where it
 * doesn't sit on another label or a card.
 *
 * Cables asked for in the same bundle (see bundles.ts) do the opposite: they
 * seek each other out, share one line for as long as they can and split off
 * near their ends. The shared stretches come back as trunks.
 *
 * A cable can be pinned: it keeps the bends the user dragged it into, and only
 * its leads follow the ports when devices move. Pure geometry with no DOM, so
 * the web editor, the mobile viewer and the drawing exports all route alike.
 */

export interface RouteBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Soft: cables may cross it at a cost (a rack frame). Hard: they go around (a device card). */
  soft?: boolean;
  /**
   * The room an area's name takes up when the map is zoomed out (names keep
   * their size on screen). Cables and their labels keep off it while there is
   * another way, but may pass where there isn't.
   */
  name?: boolean;
}

export interface RouteEnd {
  x: number;
  y: number;
  /** Which side of its card the port is on: the lead leaves that way. */
  side: "l" | "r";
  /** Soft boxes the port sits in (its rack): crossing those is free for this cable. */
  within?: string[];
  /** The card the port is on: the lead starts at its edge, and the cable never cuts back across it. */
  owner?: string;
  /** x of that card's edge, when the port's dot sits inside it. The lead is measured from here. */
  edge?: number;
}

export interface CableRequest {
  id: string;
  a: RouteEnd;
  b: RouteEnd;
  /** Pinned bends (between the two ports), as `pinnedVia` stored them. */
  via?: Point[];
  /** Size of the cable's label pill, if it has one. */
  label?: { w: number; h: number };
  /** Cables with the same key share a trunk where they can. A pinned cable keeps its own line. */
  bundle?: string;
}

export interface CableRoute {
  id: string;
  /** Port to port, every segment horizontal or vertical. */
  points: Point[];
  /** Centre of the label pill. `turned`: it runs up the cable, rotated 90° to read from bottom to top. */
  label?: Point & { turned?: boolean };
  pinned: boolean;
}

/** A line several cables of a bundle share. */
export interface CableTrunk {
  id: string;
  /** Every cable that runs in it for some stretch, in the order asked. */
  cables: string[];
  /** The shared line, in pieces that don't overlap (it branches where cables join). */
  paths: Point[][];
  /** Centre of its label pill, on its fullest stretch, and the cables running there. */
  label?: Point & { turned?: boolean };
  /** The label is the short one: its stretch has no room for the full one. */
  short?: boolean;
  labelled: string[];
}

export interface RouteOptions {
  /** Straight run out of a port before the first bend. */
  lead: number;
  /** Space kept between a cable and a card it passes. */
  clearance: number;
  /** Space between neighbouring cables side by side. */
  lane: number;
  /** A bend costs as much as this much extra length. */
  bendCost?: number;
  /** Length through a soft box counts this many times. */
  softCost?: number;
  /** Clear space kept between two cable labels, so neighbours' names read apart (they stagger along the run). */
  labelGap?: number;
}

const EPS = 0.01;
/** Each cable already along an edge makes it this much dearer per px, so cables spread over free channels. */
const CROWD = 0.6;
/** Running along a line its own bundle already takes costs a cable this share of the length, so bundles gather. */
const SHARE = 0.15;
/** Length through the room kept for an area's name counts this many times: worth stepping round, not a long detour. */
const NAME_COST = 4;
type Dir = 0 | 1 | 2 | 3; // right, down, left, up
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];
const horizontal = (d: number) => d === 0 || d === 2;

/** Route every cable. Results come back in the order asked. */
export function routeCables(requested: CableRequest[], boxes: RouteBox[], opts: RouteOptions): CableRoute[] {
  return routeBundled(requested, boxes, opts).routes;
}

/**
 * Route every cable, with the trunks bundled ones share. `trunkLabel` gives the
 * size of a trunk's label pill for the cables running where it sits, and all
 * the cables in the trunk (null: no label). `short` is the size of a shorter
 * label for a stretch with no room for it, which goes without one otherwise.
 */
export function routeBundled(
  requested: CableRequest[],
  boxes: RouteBox[],
  opts: RouteOptions,
  trunkLabel?: (cables: string[], all: string[]) => { w: number; h: number; short?: { w: number; h: number } } | null,
): { routes: CableRoute[]; trunks: CableTrunk[] } {
  const o = fullOptions(opts);
  const { hard, soft, names } = sortBoxes(boxes);
  const cables = requested.map((c) => ({ ...c, a: leaveRack(c.a, soft, hard), b: leaveRack(c.b, soft, hard) }));
  const grid = cables.some((c) => !c.via?.length) ? buildGrid(cables, hard, [...soft, ...names], o) : null;
  const bundles = bundleMembers(cables);
  const routes: CableRoute[] = new Array(cables.length);
  const route = (i: number, shared?: Shared) => {
    const c = cables[i]!;
    const pts = grid ? findPath(grid, c, o, shared) : null;
    routes[i] = { id: c.id, points: simplify(pts ?? fallback(c, o.lead)), pinned: false };
  };
  cables.forEach((c, i) => {
    if (routes[i]) return;
    if (c.via?.length) {
      routes[i] = { id: c.id, points: pinnedPoints(c, o.lead), pinned: true };
      return;
    }
    const members = c.bundle === undefined ? undefined : bundles.get(c.bundle);
    if (!members) return route(i);
    // The cable with the furthest to go lays the trunk; the rest join it where it passes.
    const reach = (k: number) => Math.abs(cables[k]!.a.x - cables[k]!.b.x) + Math.abs(cables[k]!.a.y - cables[k]!.b.y);
    const shared: Shared = { h: new Set(), v: new Set() };
    for (const k of [...members].sort((x, y) => reach(y) - reach(x) || x - y)) route(k, shared);
  });
  const bundleOf = cables.map((c) => (!c.via?.length && c.bundle !== undefined && bundles.has(c.bundle) ? c.bundle : undefined));
  spread(routes, "h", cables, bundleOf, hard, names, o);
  spread(routes, "v", cables, bundleOf, hard, names, o);
  for (const r of routes) r.points = simplify(r.points);
  const trunks: CableTrunk[] = [];
  const spots: LabelSpot[] = [];
  for (const members of bundles.values())
    for (const t of findTrunks(members.map((i) => routes[i]!))) {
      trunks.push(t.trunk);
      const size = trunkLabel?.(t.trunk.labelled, t.trunk.cables);
      if (!size) continue;
      // A stretch too short for the label (cables brushing past each other) gets the short one, or goes without.
      const room = t.fullest.some((p, i) => i > 0 && Math.hypot(p.x - t.fullest[i - 1]!.x, p.y - t.fullest[i - 1]!.y) >= Math.min(size.w, 2 * o.lead));
      if (!room && !size.short) continue;
      if (!room) t.trunk.short = true;
      spots.push({ points: t.fullest, size: room ? size : size.short!, leads: false, set: (at) => (t.trunk.label = at) });
    }
  const bundled = new Set(trunks.flatMap((t) => t.cables));
  const own = (inTrunk: boolean) =>
    routes.flatMap((r, i): LabelSpot[] => {
      const size = cables[i]!.label;
      return size && bundled.has(r.id) === inTrunk ? [{ points: r.points, size, leads: true, set: (at) => (r.label = at) }] : [];
    });
  // A bundled cable's own label only shows while it is picked out, so it gives way to all the others.
  const avoid = [...hard, ...names];
  const placed = placeLabels([...spots, ...own(false)], avoid, o.labelGap);
  placeLabels(own(true), avoid, o.labelGap, placed);
  return { routes, trunks };
}

/** How close the lanes of an opened bundle may get where the channel is narrow, as shares of a full lane. */
const FAN_STEPS = [1, 0.75, 0.5, 0.35, 0.25, 0.15];

/**
 * Open a bundle: its cables leave their shared line and run side by side, each
 * with room for its own label, while every other cable stays where it is.
 * Takes the cables and routes of `routeBundled`, and answers the new routes of
 * the cables in `open`. `taken` is where other labels already sit.
 */
export function fanOut(
  requested: CableRequest[],
  routes: CableRoute[],
  open: string[],
  boxes: RouteBox[],
  opts: RouteOptions,
  taken: { label: Point & { turned?: boolean }; w: number; h: number }[] = [],
): CableRoute[] {
  const o = fullOptions(opts);
  const { hard, soft, names } = sortBoxes(boxes);
  const ids = new Set(open);
  const cables: CableRequest[] = [];
  const fanned: CableRoute[] = [];
  requested.forEach((c, i) => {
    if (!ids.has(c.id)) return;
    cables.push({ ...c, a: leaveRack(c.a, soft, hard), b: leaveRack(c.b, soft, hard) });
    fanned.push({ id: c.id, points: routes[i]!.points.map((p) => ({ ...p })), pinned: routes[i]!.pinned });
  });
  const apart = cables.map(() => undefined);
  spread(fanned, "h", cables, apart, hard, names, o, FAN_STEPS);
  spread(fanned, "v", cables, apart, hard, names, o, FAN_STEPS);
  for (const r of fanned) r.points = simplify(r.points);
  const spots = fanned.flatMap((r, i): LabelSpot[] => {
    const size = cables[i]!.label;
    return size ? [{ points: r.points, size, leads: true, set: (at) => (r.label = at) }] : [];
  });
  const others = taken.map((t) => pillRect(t.label, t, !!t.label.turned));
  const avoid = [...hard, ...names];
  placeLabels(spots, avoid, o.labelGap, others);
  if (crowded(fanned, cables)) listLabels(fanned, cables, avoid, others, o.labelGap);
  return fanned;
}

/** Whether a label hides another one, or a neighbour's line running alongside its own: then it's unclear whose it is. */
function crowded(routes: CableRoute[], cables: CableRequest[]): boolean {
  const pills = routes.map((r, i) => (r.label && cables[i]!.label ? pillRect(r.label, cables[i]!.label!, !!r.label.turned) : null));
  return pills.some((pill, i) => {
    if (!pill) return false;
    if (pills.some((q, k) => k > i && q && overlap(pill, q) > 0)) return true;
    const upright = pill.h > pill.w;
    return routes.some((r, k) => k !== i && r.points.slice(1).some((b, n) => runs(r.points[n]!, b, upright) && touches(pill, r.points[n]!, b)));
  });
}
const runs = (a: Point, b: Point, upright: boolean) => (upright ? Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) > EPS : Math.abs(a.y - b.y) < EPS && Math.abs(a.x - b.x) > EPS);
const touches = (r: Rect, a: Point, b: Point) => Math.min(a.x, b.x) < r.x + r.w && Math.max(a.x, b.x) > r.x && Math.min(a.y, b.y) < r.y + r.h && Math.max(a.y, b.y) > r.y;

/**
 * Labels for cables too close together to carry their own: a list across them,
 * one row each, every label starting on its own cable. The list hangs on the
 * side where it covers least. The names read level wherever the cables have an
 * upright run to list them on; cables with none get the same, turned.
 */
function listLabels(routes: CableRoute[], cables: CableRequest[], hard: RouteBox[], taken: Rect[], gap: number) {
  interface Row {
    route: CableRoute;
    size: { w: number; h: number };
    /** The cable's longest upright run, or else its longest level one: the line it lies on and how far along it goes. */
    at: number;
    lo: number;
    hi: number;
    upright: boolean;
    row: number;
  }
  const rows = routes.flatMap((route, i): Row[] => {
    const size = cables[i]!.label;
    if (!size) return [];
    let best: Row | null = null;
    for (let k = 1; k < route.points.length; k++) {
      const [a, b] = [route.points[k - 1]!, route.points[k]!];
      const upright = runs(a, b, true);
      const [lo, hi] = upright ? [Math.min(a.y, b.y), Math.max(a.y, b.y)] : [Math.min(a.x, b.x), Math.max(a.x, b.x)];
      if (!best || (upright === best.upright ? hi - lo > best.hi - best.lo : upright ? hi - lo >= size.h : best.hi - best.lo < best.size.h)) best = { route, size, at: upright ? a.x : a.y, lo, hi, upright, row: 0 };
    }
    return best ? [best] : [];
  });
  for (const upright of [true, false]) {
    const list = rows.filter((r) => r.upright === upright).sort((x, y) => x.hi - y.hi || x.lo - y.lo || x.at - y.at);
    if (!list.length) continue;
    // Shortest-lived cables first, each in the next free row it passes. Rows that follow on without a break make a block.
    const step = (r: Row) => r.size.h + gap / 2;
    const blocks: Row[][] = [];
    let next = -Infinity;
    for (const r of list) {
      const start = r.lo + r.size.h / 2;
      if (start > next) blocks.push([]);
      r.row = Math.max(next, start);
      next = r.row + step(r);
      blocks[blocks.length - 1]!.push(r);
    }
    // Then each block moves to the middle of the room it has left (or that it is short of), clear of its neighbours.
    blocks.forEach((b, i) => {
      const before = blocks[i - 1]?.at(-1);
      const after = blocks[i + 1]?.[0];
      const min = before ? before.row + step(before) - b[0]!.row : -Infinity;
      const max = after ? after.row - step(b.at(-1)!) - b.at(-1)!.row : Infinity;
      const shift = Math.max(min, Math.min(max, Math.min(...b.map((r) => r.hi - r.size.h / 2 - r.row)) / 2));
      for (const r of b) r.row += shift;
    });
    const place = (r: Row, side: 1 | -1): Point & { turned?: boolean } => {
      const across = r.at + side * (r.size.w / 2 - r.size.h / 2);
      return upright ? { x: across, y: r.row } : { x: r.row, y: across, turned: true };
    };
    const cover = (side: 1 | -1) =>
      list.reduce((t, r) => {
        const pill = pillRect(place(r, side), r.size, !upright);
        return t + taken.reduce((n, q) => n + overlap(pill, q), 0) * 4 + hard.reduce((n, b) => n + overlap(pill, b), 0);
      }, 0);
    const side = cover(1) <= cover(-1) ? 1 : -1;
    for (const r of list) r.route.label = place(r, side);
  }
}

/** What cables go around, what they cross at a cost, and the area names they keep off where they can. */
const sortBoxes = (boxes: RouteBox[]) => ({
  hard: boxes.filter((b) => !b.soft && !b.name),
  soft: boxes.filter((b) => b.soft && !b.name),
  names: boxes.filter((b) => b.name),
});

const fullOptions = (opts: RouteOptions): Required<RouteOptions> => ({ bendCost: opts.lead * 2, softCost: 40, ...opts, labelGap: opts.labelGap ?? 0 });

/** The unpinned cables of each bundle, for bundles with at least two. */
function bundleMembers(cables: CableRequest[]): Map<string, number[]> {
  const all = new Map<string, number[]>();
  cables.forEach((c, i) => {
    if (c.bundle === undefined || c.via?.length) return;
    const list = all.get(c.bundle);
    if (list) list.push(i);
    else all.set(c.bundle, [i]);
  });
  for (const [k, list] of all) if (list.length < 2) all.delete(k);
  return all;
}

/** The grid edges a bundle already runs along. */
interface Shared {
  h: Set<number>;
  v: Set<number>;
}

/**
 * A port on a device in a rack leads straight out through the rack's side, so
 * the cable runs outside the rack and never over it or its other devices. When
 * another device sits in the way on that side (the next bay of a split unit),
 * the port keeps a short lead and routes inside the rack as before.
 */
function leaveRack(e: RouteEnd, soft: RouteBox[], hard: RouteBox[]): RouteEnd {
  const rack = e.within?.length ? soft.find((b) => e.within!.includes(b.id)) : undefined;
  if (!rack) return e;
  const from = e.edge ?? e.x;
  const out = e.side === "r" ? rack.x + rack.w : rack.x;
  const lo = Math.min(from, out);
  const hi = Math.max(from, out);
  const blocked = hard.some((b) => b.id !== e.owner && b.y < e.y && b.y + b.h > e.y && b.x < hi - EPS && b.x + b.w > lo + EPS);
  if (blocked) return e;
  const { within: _within, ...rest } = e;
  return { ...rest, edge: out };
}

// ------------------------------------------------------------------ the grid

interface Grid {
  xs: number[];
  ys: number[];
  hard: RouteBox[];
  soft: RouteBox[];
  /** Per node: indices of hard boxes it is strictly inside (null when free). */
  nodeIn: (number[] | null)[];
  /** Per edge to the right / below: hard boxes it runs through, soft boxes it runs through. */
  hBlock: (number[] | null)[];
  vBlock: (number[] | null)[];
  hSoft: (number[] | null)[];
  vSoft: (number[] | null)[];
  /** How many cables already run along each edge: later cables prefer a free channel. */
  hUse: Uint16Array;
  vUse: Uint16Array;
}

const leadPoint = (e: RouteEnd, lead: number): Point => ({ x: (e.edge ?? e.x) + (e.side === "r" ? lead : -lead), y: e.y });

function uniq(vals: number[]): number[] {
  const s = [...vals].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of s) if (!out.length || v - out[out.length - 1]! > 0.5) out.push(v);
  return out;
}

/** Add the middle of each gap, so runs can take the centre of a channel between cards. */
function withMidpoints(vals: number[]): number[] {
  const out = [...vals];
  for (let i = 0; i + 1 < vals.length; i++) if (vals[i + 1]! - vals[i]! > 4) out.push((vals[i]! + vals[i + 1]!) / 2);
  return uniq(out);
}

const inside = (b: RouteBox, x: number, y: number, pad: number) => x > b.x - pad + EPS && x < b.x + b.w + pad - EPS && y > b.y - pad + EPS && y < b.y + b.h + pad - EPS;

function buildGrid(cables: CableRequest[], hard: RouteBox[], soft: RouteBox[], o: Required<RouteOptions>): Grid {
  const c = o.clearance;
  const xs0: number[] = [];
  const ys0: number[] = [];
  for (const b of hard) xs0.push(b.x - c, b.x + b.w + c), ys0.push(b.y - c, b.y + b.h + c);
  for (const b of soft) xs0.push(b.x - c, b.x + b.w + c), ys0.push(b.y - c, b.y + b.h + c);
  const ends: Point[] = [];
  for (const k of cables) if (!k.via) ends.push(leadPoint(k.a, o.lead), leadPoint(k.b, o.lead));
  // Room to go round the outside of everything.
  const all = [...hard, ...soft];
  const minX = Math.min(...all.map((b) => b.x), ...ends.map((p) => p.x)) - c - o.lead;
  const maxX = Math.max(...all.map((b) => b.x + b.w), ...ends.map((p) => p.x)) + c + o.lead;
  const minY = Math.min(...all.map((b) => b.y), ...ends.map((p) => p.y)) - c - o.lead;
  const maxY = Math.max(...all.map((b) => b.y + b.h), ...ends.map((p) => p.y)) + c + o.lead;
  xs0.push(minX, maxX);
  ys0.push(minY, maxY);
  const xs = withMidpoints(uniq(xs0)).concat();
  const ys = withMidpoints(uniq(ys0));
  // Lead points go on the grid exactly (not merged with a neighbour).
  for (const p of ends) {
    if (!xs.some((x) => Math.abs(x - p.x) < EPS)) xs.push(p.x);
    if (!ys.some((y) => Math.abs(y - p.y) < EPS)) ys.push(p.y);
  }
  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);
  const W = xs.length;
  const H = ys.length;
  const nodeIn: (number[] | null)[] = new Array(W * H).fill(null);
  const hBlock: (number[] | null)[] = new Array(W * H).fill(null);
  const vBlock: (number[] | null)[] = new Array(W * H).fill(null);
  const hSoft: (number[] | null)[] = new Array(W * H).fill(null);
  const vSoft: (number[] | null)[] = new Array(W * H).fill(null);
  const add = (arr: (number[] | null)[], i: number, v: number) => (arr[i] ? arr[i]!.push(v) : (arr[i] = [v]));
  // Only cells near each box need checking.
  const span = (vals: number[], lo: number, hi: number): [number, number] => {
    let i = 0;
    while (i < vals.length && vals[i]! < lo - 1) i++;
    let j = vals.length - 1;
    while (j >= 0 && vals[j]! > hi + 1) j--;
    return [Math.max(0, i - 1), Math.min(vals.length - 1, j + 1)];
  };
  hard.forEach((b, bi) => {
    const [x0, x1] = span(xs, b.x - c, b.x + b.w + c);
    const [y0, y1] = span(ys, b.y - c, b.y + b.h + c);
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const n = j * W + i;
        if (inside(b, xs[i]!, ys[j]!, c)) add(nodeIn, n, bi);
        if (i + 1 < W && inside(b, (xs[i]! + xs[i + 1]!) / 2, ys[j]!, c)) add(hBlock, n, bi);
        if (j + 1 < H && inside(b, xs[i]!, (ys[j]! + ys[j + 1]!) / 2, c)) add(vBlock, n, bi);
      }
  });
  soft.forEach((b, bi) => {
    // Beside a name counts as on it: the cable's own label needs room too.
    const pad = b.name ? c : 0;
    const [x0, x1] = span(xs, b.x - pad, b.x + b.w + pad);
    const [y0, y1] = span(ys, b.y - pad, b.y + b.h + pad);
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const n = j * W + i;
        if (i + 1 < W && inside(b, (xs[i]! + xs[i + 1]!) / 2, ys[j]!, pad)) add(hSoft, n, bi);
        if (j + 1 < H && inside(b, xs[i]!, (ys[j]! + ys[j + 1]!) / 2, pad)) add(vSoft, n, bi);
      }
  });
  return { xs, ys, hard, soft, nodeIn, hBlock, vBlock, hSoft, vSoft, hUse: new Uint16Array(W * H), vUse: new Uint16Array(W * H) };
}

/** A binary min-heap of (cost, state). */
class Heap {
  private c: number[] = [];
  private s: number[] = [];
  get size() {
    return this.c.length;
  }
  push(cost: number, state: number) {
    const c = this.c;
    const s = this.s;
    let i = c.length;
    c.push(cost);
    s.push(state);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (c[p]! <= cost) break;
      c[i] = c[p]!;
      s[i] = s[p]!;
      i = p;
    }
    c[i] = cost;
    s[i] = state;
  }
  pop(): number {
    const c = this.c;
    const s = this.s;
    const top = s[0]!;
    const lc = c.pop()!;
    const ls = s.pop()!;
    if (c.length) {
      let i = 0;
      const n = c.length;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= n) break;
        const r = l + 1;
        const m = r < n && c[r]! < c[l]! ? r : l;
        if (c[m]! >= lc) break;
        c[i] = c[m]!;
        s[i] = s[m]!;
        i = m;
      }
      c[i] = lc;
      s[i] = ls;
    }
    return top;
  }
}

function indexOf(vals: number[], v: number): number {
  let lo = 0;
  let hi = vals.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (vals[m]! < v - EPS) lo = m + 1;
    else hi = m;
  }
  return Math.abs(vals[lo]! - v) < 0.5 ? lo : -1;
}

/** Cheapest orthogonal path from lead to lead (length, bends, soft boxes crossed), or null. */
function findPath(g: Grid, c: CableRequest, o: Required<RouteOptions>, shared?: Shared): Point[] | null {
  const sa = leadPoint(c.a, o.lead);
  const sb = leadPoint(c.b, o.lead);
  const W = g.xs.length;
  const H = g.ys.length;
  const si = indexOf(g.xs, sa.x);
  const sj = indexOf(g.ys, sa.y);
  const ti = indexOf(g.xs, sb.x);
  const tj = indexOf(g.ys, sb.y);
  if (si < 0 || sj < 0 || ti < 0 || tj < 0) return null;
  // Cards the lead points land in don't block this cable (tightly packed rack bays), except the ports' own.
  const owners = new Set([c.a.owner, c.b.owner].filter(Boolean));
  const skip = new Set<number>([...(g.nodeIn[sj * W + si] ?? []), ...(g.nodeIn[tj * W + ti] ?? [])].filter((i) => !owners.has(g.hard[i]!.id)));
  const own = new Set(g.soft.flatMap((b, i) => ([...(c.a.within ?? []), ...(c.b.within ?? [])].includes(b.id) ? [i] : [])));
  const blocked = (list: number[] | null) => !!list && list.some((i) => !skip.has(i));
  const softCost = (list: number[] | null) => (list ? list.reduce((t, i) => (own.has(i) ? t : Math.max(t, g.soft[i]!.name ? NAME_COST : o.softCost)), 1) : 1);
  const startDir: Dir = c.a.side === "r" ? 0 : 2;
  // The cable has to arrive at the far lead heading into the port.
  const endDir: Dir = c.b.side === "r" ? 2 : 0;
  const N = W * H * 4;
  const dist = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const heap = new Heap();
  // Never more than the real cost left: with a trunk to join, any of the way could be at the shared rate.
  const rate = shared && (shared.h.size || shared.v.size) ? SHARE : 1;
  const h = (i: number, j: number) => (Math.abs(g.xs[i]! - sb.x) + Math.abs(g.ys[j]! - sb.y)) * rate;
  const s0 = (sj * W + si) * 4 + startDir;
  dist[s0] = 0;
  heap.push(h(si, sj), s0);
  let goal = -1;
  while (heap.size) {
    const st = heap.pop();
    const d = st & 3;
    const n = st >> 2;
    const i = n % W;
    const j = (n - i) / W;
    const cost = dist[st]!;
    if (i === ti && j === tj) {
      // Turning into the port costs a bend (or two for a U-turn).
      const turns = d === endDir ? 0 : (d + 2) % 4 === endDir ? 2 : 1;
      if (turns === 0) {
        goal = st;
        break;
      }
      const fin = (n * 4 + endDir) as number;
      if (cost + turns * o.bendCost < dist[fin]!) {
        dist[fin] = cost + turns * o.bendCost;
        prev[fin] = st;
        heap.push(dist[fin]!, fin);
      }
      continue;
    }
    for (let nd = 0; nd < 4; nd++) {
      if (nd === (d + 2) % 4) continue; // no doubling back
      const ni = i + DX[nd]!;
      const nj = j + DY[nd]!;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const m = nj * W + ni;
      if (blocked(g.nodeIn[m]!)) continue;
      const e = horizontal(nd) ? j * W + Math.min(i, ni) : Math.min(j, nj) * W + i;
      if (blocked(horizontal(nd) ? g.hBlock[e]! : g.vBlock[e]!)) continue;
      const len = horizontal(nd) ? Math.abs(g.xs[ni]! - g.xs[i]!) : Math.abs(g.ys[nj]! - g.ys[j]!);
      const used = horizontal(nd) ? g.hUse[e]! : g.vUse[e]!;
      const through = softCost(horizontal(nd) ? g.hSoft[e]! : g.vSoft[e]!);
      const joins = shared && (horizontal(nd) ? shared.h : shared.v).has(e);
      const nc = cost + len * (joins ? through * SHARE : through + used * CROWD) + (nd === d ? 0 : o.bendCost);
      const ns = m * 4 + nd;
      if (nc < dist[ns]!) {
        dist[ns] = nc;
        prev[ns] = st;
        heap.push(nc + h(ni, nj), ns);
      }
    }
  }
  if (goal < 0) return null;
  const path: Point[] = [];
  for (let st = goal; st >= 0; st = prev[st]!) {
    const n = st >> 2;
    // Count this cable on the edge it arrived along (a whole bundle counts once).
    const p0 = prev[st]!;
    if (p0 >= 0 && p0 >> 2 !== n) {
      const m = p0 >> 2;
      const e = Math.min(m, n);
      const [use, mine] = Math.abs(m - n) === 1 ? [g.hUse, shared?.h] : [g.vUse, shared?.v];
      if (!mine?.has(e)) use[e]!++;
      mine?.add(e);
    }
    const i = n % W;
    const p = { x: g.xs[i]!, y: g.ys[(n - i) / W]! };
    const last = path[path.length - 1];
    if (!last || last.x !== p.x || last.y !== p.y) path.push(p);
  }
  path.reverse();
  return [{ x: c.a.x, y: c.a.y }, ...path, { x: c.b.x, y: c.b.y }];
}

/** When no path exists (a port boxed in): out, down below both, across, up and in. */
function fallback(c: CableRequest, lead: number): Point[] {
  const sa = leadPoint(c.a, lead);
  const sb = leadPoint(c.b, lead);
  if ((c.a.side === "r") !== (c.b.side === "r") && (c.a.side === "r" ? sb.x >= sa.x : sb.x <= sa.x)) {
    const mx = (sa.x + sb.x) / 2;
    return [c.a, { x: mx, y: c.a.y }, { x: mx, y: c.b.y }, c.b];
  }
  const y = Math.max(c.a.y, c.b.y) + lead;
  return [c.a, sa, { x: sa.x, y }, { x: sb.x, y }, sb, c.b];
}

// ------------------------------------------------------------- pinned cables

/** Pin a cable to the bends it was dragged into. */
export function pinCable(design: RoomDesign, id: string, points: Point[]): RoomDesign {
  return { ...design, connections: design.connections.map((c) => (c.id === id ? { ...c, via: pinnedVia(points) } : c)) };
}

/** Let one cable (or, without `id`, every cable) route itself again. */
export function tidyCables(design: RoomDesign, id?: string): RoomDesign {
  if (!design.connections.some((c) => c.via && (!id || c.id === id))) return design;
  return {
    ...design,
    connections: design.connections.map((c) => {
      if (!c.via || (id && c.id !== id)) return c;
      const { via: _, ...rest } = c;
      return rest;
    }),
  };
}

/** Let every cable of these objects route itself again: its bends were made for where they used to be. */
export function tidyCablesOf(design: RoomDesign, objectIds: Iterable<string>): RoomDesign {
  const ids = new Set(objectIds);
  return design.connections.filter((c) => c.via && (ids.has(c.from.objectId) || ids.has(c.to.objectId))).reduce((d, c) => tidyCables(d, c.id), design);
}

/**
 * The bends to store when a cable is pinned: every point between its two ports.
 * A cable straightened out has no bends, so it keeps one point halfway along.
 */
export function pinnedVia(points: Point[]): Point[] {
  if (points.length === 2) points = [points[0]!, { x: (points[0]!.x + points[1]!.x) / 2, y: (points[0]!.y + points[1]!.y) / 2 }, points[1]!];
  return points.slice(1, -1).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
}

/** A pinned cable today: its stored bends, with the leads re-attached to where the ports are now. */
function pinnedPoints(c: CableRequest, lead: number): Point[] {
  const via = c.via!.map((p) => ({ ...p }));
  if (via.length === 1) via.push({ ...via[0]! });
  via[0]!.y = c.a.y;
  via[via.length - 1]!.y = c.b.y;
  // A lead that would now run back across its own card goes out first, then round.
  if (c.a.side === "r" ? via[0]!.x < c.a.x + EPS : via[0]!.x > c.a.x - EPS) via.unshift({ ...leadPoint(c.a, lead) });
  if (c.b.side === "r" ? via[via.length - 1]!.x < c.b.x + EPS : via[via.length - 1]!.x > c.b.x - EPS) via.push({ ...leadPoint(c.b, lead) });
  return simplify(orthogonal([{ x: c.a.x, y: c.a.y }, ...via, { x: c.b.x, y: c.b.y }]));
}

/** Put a corner between any two points that aren't level or plumb (across first, then up or down). */
function orthogonal(pts: Point[]): Point[] {
  const out: Point[] = [pts[0]!];
  for (let i = 1; i < pts.length; i++) {
    const p = out[out.length - 1]!;
    const q = pts[i]!;
    if (Math.abs(p.x - q.x) > EPS && Math.abs(p.y - q.y) > EPS) out.push({ x: q.x, y: p.y });
    out.push(q);
  }
  return out;
}

/** Drop repeated points and points in the middle of a straight run. */
export function simplify(pts: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < EPS && Math.abs(last.y - p.y) < EPS) continue;
    out.push({ x: p.x, y: p.y });
  }
  for (let i = out.length - 2; i >= 1; i--) {
    const a = out[i - 1]!;
    const b = out[i]!;
    const c = out[i + 1]!;
    if ((Math.abs(a.x - b.x) < EPS && Math.abs(b.x - c.x) < EPS) || (Math.abs(a.y - b.y) < EPS && Math.abs(b.y - c.y) < EPS)) out.splice(i, 1);
  }
  return out;
}

/**
 * Drag one segment of a cable sideways by `delta` (vertical segments move in x,
 * horizontal ones in y). The two leads stay put: moving a segment next to one
 * adds a jog so the lead still leaves its port straight.
 */
export function moveSegment(points: Point[], index: number, delta: number): Point[] {
  const pts = splitStraight(points);
  if (index <= 0 || index >= pts.length - 2) return pts;
  const vertical = Math.abs(pts[index]!.x - pts[index + 1]!.x) < EPS;
  // Keep the far ends of the leads fixed by doubling them.
  let i = index;
  if (i === 1) {
    pts.splice(1, 0, { ...pts[1]! });
    i++;
  }
  if (i + 1 === pts.length - 2) pts.splice(i + 2, 0, { ...pts[i + 1]! });
  for (const k of [i, i + 1]) {
    if (vertical) pts[k]!.x += delta;
    else pts[k]!.y += delta;
  }
  return pts;
}

export interface SegmentSnap {
  /** The route with the segment moved, and every part that ended up in line merged into one. */
  points: Point[];
  /** How far the segment really moved: `delta`, or the distance to the line it snapped to. */
  delta: number;
  /** The line it snapped to, when it lines up with something. */
  guides: SnapGuide[];
}

/**
 * `moveSegment` with alignment, like dragging a point of a path in a drawing
 * tool. Within `threshold` the segment snaps into line with the other parts of
 * its own cable (its leads included), and parts that line up become one, taking
 * the step between them with it. Failing that it lines up with other cables:
 * end to end on the same line, or a `lane` away where they run side by side.
 */
export function snapSegment(points: Point[], index: number, delta: number, threshold: number, others: Point[][] = [], lane = 0): SegmentSnap {
  const pts = splitStraight(points);
  if (index <= 0 || index >= pts.length - 2) return { points: pts, delta: 0, guides: [] };
  const vertical = Math.abs(pts[index]!.x - pts[index + 1]!.x) < EPS;
  const across = vertical ? "x" : "y";
  const along = vertical ? "y" : "x";
  const from = pts[index]![across];
  const want = from + delta;
  /** The parts of a cable that run the same way as the dragged one. */
  const runs = (p: Point[]) =>
    p.slice(1).flatMap((b, i) => {
      const a = p[i]!;
      if (Math.abs(a[across] - b[across]) > EPS || Math.abs(a[along] - b[along]) < EPS) return [];
      return [{ index: i, at: a[across], lo: Math.min(a[along], b[along]), hi: Math.max(a[along], b[along]) }];
    });
  const lo = Math.min(pts[index]![along], pts[index + 1]![along]);
  const hi = Math.max(pts[index]![along], pts[index + 1]![along]);
  type Line = { at: number; lo: number; hi: number; guide: boolean };
  const nearest = (lines: Line[]) =>
    lines.reduce<Line | null>((best, l) => (Math.abs(l.at - want) <= threshold && (!best || Math.abs(l.at - want) < Math.abs(best.at - want)) ? l : best), null);
  const own = runs(pts).filter((r) => r.index !== index);
  const line =
    nearest(own.map((r) => ({ ...r, guide: true }))) ??
    nearest(
      others.flatMap(runs).flatMap((r): Line[] => {
        const beside = r.lo < hi - EPS && r.hi > lo + EPS;
        return beside ? [r.at - lane, r.at + lane].map((at) => ({ ...r, at, guide: false })) : [{ ...r, guide: true }];
      }),
    );
  const at = line?.at ?? want;
  // The parts one step away join in when they'd be left a hair off the line. Leads stay level with their ports.
  if (line)
    for (const r of own) {
      if (Math.abs(r.index - index) !== 2 || r.index === 0 || r.index === pts.length - 2 || Math.abs(r.at - at) > threshold) continue;
      pts[r.index]![across] = at;
      pts[r.index + 1]![across] = at;
    }
  return {
    // Twice: taking out a doubled-back stretch can leave its two ends on the same spot.
    points: simplify(simplify(moveSegment(pts, index, at - from))),
    delta: at - from,
    guides: line?.guide ? [{ axis: across, at, from: Math.min(lo, line.lo), to: Math.max(hi, line.hi) }] : [],
  };
}

/** Segments of a route a user can drag: all but the two leads. Index is the segment's first point. */
export function draggableSegments(points: Point[]): { index: number; mid: Point; vertical: boolean }[] {
  const out: { index: number; mid: Point; vertical: boolean }[] = [];
  points = splitStraight(points);
  for (let i = 1; i < points.length - 2; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    out.push({ index: i, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, vertical: Math.abs(a.x - b.x) < EPS });
  }
  return out;
}

/** A straight cable (port to port, no bends) gets two points on it, so its middle third can be dragged. */
function splitStraight(points: Point[]): Point[] {
  const pts = points.map((p) => ({ ...p }));
  if (pts.length !== 2) return pts;
  const [a, b] = pts as [Point, Point];
  return [a, { x: a.x + (b.x - a.x) / 3, y: a.y + (b.y - a.y) / 3 }, { x: a.x + ((b.x - a.x) * 2) / 3, y: a.y + ((b.y - a.y) * 2) / 3 }, b];
}

// ----------------------------------------------------------------- spreading

interface Seg {
  route: number;
  /** Index of the segment's first point in the route. */
  index: number;
  at: number;
  lo: number;
  hi: number;
  fixed: boolean;
  /** Where the cable comes from and goes to on either side of this run (sort key). */
  key: number;
}

/** What takes one lane: a cable's run, or all the runs of one bundle that lie on the same line. */
interface Lane {
  segs: Seg[];
  at: number;
  lo: number;
  hi: number;
  fixed: boolean;
  key: number;
}

/** One lane per run, with a bundle's runs that touch on the same line gathered into one. `segs` come sorted by line, then start. */
function lanes(segs: Seg[], bundleOf: (string | undefined)[]): Lane[] {
  const out: Lane[] = [];
  const last = new Map<string, Lane>();
  for (const s of segs) {
    const b = bundleOf[s.route];
    const l = b === undefined ? undefined : last.get(b);
    if (l && Math.abs(l.at - s.at) < EPS && s.lo <= l.hi + EPS) {
      l.segs.push(s);
      l.hi = Math.max(l.hi, s.hi);
      l.fixed ||= s.fixed;
      l.key = l.segs.reduce((t, x) => t + x.key, 0) / l.segs.length;
      continue;
    }
    const lane: Lane = { segs: [s], at: s.at, lo: s.lo, hi: s.hi, fixed: s.fixed, key: s.key };
    out.push(lane);
    if (b !== undefined) last.set(b, lane);
  }
  return out;
}

/**
 * Spread cables that share a run (same line, overlapping) `lane` apart, centred
 * on the run but kept clear of cards (and of area names, where they fit), and keep each lead's straight length.
 * A bundle's trunk moves as one. `steps`: the shares of a lane to try, widest first.
 */
function spread(routes: CableRoute[], axis: "h" | "v", cables: CableRequest[], bundleOf: (string | undefined)[], hard: RouteBox[], names: RouteBox[], o: Required<RouteOptions>, steps = [1, 0.75, 0.5]) {
  const segs: Seg[] = [];
  routes.forEach((r, ri) => {
    const p = r.points;
    for (let i = 0; i + 1 < p.length; i++) {
      const a = p[i]!;
      const b = p[i + 1]!;
      const isH = Math.abs(a.y - b.y) < EPS && Math.abs(a.x - b.x) > EPS;
      const isV = Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) > EPS;
      if ((axis === "h" && !isH) || (axis === "v" && !isV)) continue;
      const before = p[i - 1] ?? a;
      const after = p[i + 2] ?? b;
      segs.push({
        route: ri,
        index: i,
        at: axis === "h" ? a.y : a.x,
        lo: axis === "h" ? Math.min(a.x, b.x) : Math.min(a.y, b.y),
        hi: axis === "h" ? Math.max(a.x, b.x) : Math.max(a.y, b.y),
        fixed: r.pinned || i === 0 || i + 2 === p.length,
        key: axis === "h" ? (before.y + after.y) / 2 : (before.x + after.x) / 2,
      });
    }
  });
  segs.sort((s, t) => s.at - t.at || s.lo - t.lo);
  // Group runs that overlap and lie closer than a lane apart (transitively): they read as one run.
  const groups: Lane[][] = [];
  const open: { lanes: Lane[]; at: number; lo: number; hi: number }[] = [];
  for (const s of lanes(segs, bundleOf)) {
    // Of the runs it is close to, the nearest: one it lies on goes before one beside it.
    const g = open.reduce<(typeof open)[number] | undefined>(
      (best, x) => (s.at - x.at < o.lane - EPS && s.lo < x.hi - EPS && s.hi > x.lo + EPS && (!best || x.at > best.at) ? x : best),
      undefined,
    );
    if (g) {
      g.lanes.push(s);
      g.at = s.at;
      g.lo = Math.min(g.lo, s.lo);
      g.hi = Math.max(g.hi, s.hi);
    } else open.push({ lanes: [s], at: s.at, lo: s.lo, hi: s.hi });
  }
  for (const g of open) if (g.lanes.length > 1) groups.push(g.lanes);

  for (const g of groups) {
    // One cable may run twice along the same line; it only needs one lane.
    if (new Set(g.flatMap((l) => l.segs.map((s) => s.route))).size < 2) continue;
    g.sort((s, t) => s.key - t.key || s.segs[0]!.route - t.segs[0]!.route);
    const movable = g.filter((s) => !s.fixed);
    const base = movable.reduce((t, s) => t + s.at, 0) / Math.max(1, movable.length);
    const n = g.length;
    const fixedAt = g.findIndex((s) => s.fixed);
    const origin = fixedAt >= 0 ? g[fixedAt]!.at : base;
    /** How far the whole run may shift with these lanes: clear of cards (on the side each run already is), leads kept. */
    const range = (slot: number[], boxes: RouteBox[]) => {
      let min = -Infinity;
      let max = Infinity;
      g.forEach((s, i) => {
        const at = origin + slot[i]!;
        for (const b of boxes) {
          const gap = b.name ? o.clearance : o.clearance / 2;
          const [bl, bh, ba, bz] = axis === "h" ? [b.x, b.x + b.w, b.y, b.y + b.h] : [b.y, b.y + b.h, b.x, b.x + b.w];
          if (bh <= s.lo + EPS || bl >= s.hi - EPS) continue;
          if (bz <= s.at + EPS) min = Math.max(min, bz + gap - at);
          else if (ba >= s.at - EPS) max = Math.min(max, ba - gap - at);
        }
        if (axis !== "v" || s.fixed) return;
        // A vertical run straight after a lead must stay at least a lead away from that card.
        const lead = (e: RouteEnd) => {
          const need = (e.edge ?? e.x) + (e.side === "r" ? o.lead : -o.lead) - at;
          if (e.side === "r") min = Math.max(min, need);
          else max = Math.min(max, need);
        };
        for (const run of s.segs) {
          const c = cables[run.route]!;
          if (run.index === 1) lead(c.a);
          if (run.index + 3 === routes[run.route]!.points.length) lead(c.b);
        }
      });
      return { min, max };
    };
    // Full lanes if they fit, else closer lanes; failing that the runs stay where they were routed.
    let slot: number[] | null = null;
    let shift = 0;
    const tries = (names.length ? [[...hard, ...names], hard] : [hard]).flatMap((boxes) => steps.map((f) => ({ f, boxes })));
    for (const { f, boxes } of tries) {
      const tryS = g.map((_, i) => (fixedAt >= 0 ? i - fixedAt : i - (n - 1) / 2) * o.lane * f);
      const { min, max } = range(tryS, boxes);
      if (min > max + EPS) continue;
      if (fixedAt >= 0 && (min > EPS || max < -EPS)) continue;
      slot = tryS;
      shift = fixedAt >= 0 ? 0 : Math.min(max, Math.max(min, 0));
      break;
    }
    if (!slot) continue;
    g.forEach((s, i) => {
      if (s.fixed) return;
      const v = origin + slot![i]! + shift;
      for (const run of s.segs) {
        const p = routes[run.route]!.points;
        for (const k of [run.index, run.index + 1]) {
          if (axis === "h") p[k] = { x: p[k]!.x, y: v };
          else p[k] = { x: v, y: p[k]!.y };
        }
      }
    });
  }
}

// ------------------------------------------------------------------- trunks

/** A stretch of line two or more cables of a bundle share. */
interface Stretch {
  a: Point;
  b: Point;
  cables: Set<number>;
  drawn: boolean;
  /** The trunk it belongs to (union-find). */
  up: number;
}

/** The lines a bundle's cables share, each with the path of its fullest stretch. */
function findTrunks(routes: CableRoute[]): { trunk: CableTrunk; fullest: Point[] }[] {
  // Every run by the line it lies on, cut wherever a cable joins or leaves.
  const lines = new Map<string, { at: number; level: boolean; runs: { lo: number; hi: number; cable: number }[] }>();
  const lineKey = (level: boolean, at: number) => `${level ? "h" : "v"}${Math.round(at * 10)}`;
  const each = (p: Point[], f: (a: Point, b: Point, level: boolean) => void) => {
    for (let i = 0; i + 1 < p.length; i++) f(p[i]!, p[i + 1]!, Math.abs(p[i]!.y - p[i + 1]!.y) < EPS);
  };
  routes.forEach((r, cable) =>
    each(r.points, (a, b, level) => {
      const at = level ? a.y : a.x;
      const [lo, hi] = level ? [Math.min(a.x, b.x), Math.max(a.x, b.x)] : [Math.min(a.y, b.y), Math.max(a.y, b.y)];
      const k = lineKey(level, at);
      if (!lines.has(k)) lines.set(k, { at, level, runs: [] });
      lines.get(k)!.runs.push({ lo, hi, cable });
    }),
  );
  const stretches: Stretch[] = [];
  const onLine = new Map<string, number[]>();
  for (const [k, l] of lines) {
    if (l.runs.length < 2) continue;
    const cuts = uniq(l.runs.flatMap((r) => [r.lo, r.hi]));
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [lo, hi] = [cuts[i]!, cuts[i + 1]!];
      const mid = (lo + hi) / 2;
      const cables = new Set(l.runs.filter((r) => r.lo < mid && r.hi > mid).map((r) => r.cable));
      if (cables.size < 2) continue;
      const p = (v: number): Point => (l.level ? { x: v, y: l.at } : { x: l.at, y: v });
      if (!onLine.has(k)) onLine.set(k, []);
      onLine.get(k)!.push(stretches.length);
      stretches.push({ a: p(lo), b: p(hi), cables, drawn: false, up: stretches.length });
    }
  }
  if (!stretches.length) return [];
  const root = (i: number): number => (stretches[i]!.up === i ? i : (stretches[i]!.up = root(stretches[i]!.up)));

  // Walk each cable through the stretches it shares, in order and direction; gaps break the walk.
  type Step = { i: number; from: Point; to: Point };
  const walks: Step[][] = [];
  routes.forEach((r, cable) => {
    let walk: Step[] = [];
    let end: Point | null = null;
    each(r.points, (a, b, level) => {
      const v = (p: Point) => (level ? p.x : p.y);
      const forward = v(b) > v(a);
      const mine = (onLine.get(lineKey(level, level ? a.y : a.x)) ?? []).filter((i) => {
        const s = stretches[i]!;
        const mid = (v(s.a) + v(s.b)) / 2;
        return s.cables.has(cable) && mid > Math.min(v(a), v(b)) && mid < Math.max(v(a), v(b));
      });
      if (!forward) mine.reverse();
      for (const i of mine) {
        const s = stretches[i]!;
        const [from, to] = forward ? [s.a, s.b] : [s.b, s.a];
        if (!end || Math.abs(end.x - from.x) > 1 || Math.abs(end.y - from.y) > 1) walks.push((walk = []));
        else stretches[root(i)]!.up = root(walk[walk.length - 1]!.i);
        walk.push({ i, from, to });
        end = to;
      }
    });
  });

  const pathOf = (steps: Step[]) => simplify([steps[0]!.from, ...steps.map((s) => s.to)]);
  const dist = (steps: Step[]) => steps.reduce((t, s) => t + Math.abs(s.to.x - s.from.x) + Math.abs(s.to.y - s.from.y), 0);
  /** The parts of a walk where `keep` holds, unbroken. */
  const parts = (walk: Step[], keep: (s: Step) => boolean) => {
    const out: Step[][] = [];
    let open: Step[] | null = null;
    for (const s of walk) {
      if (!keep(s)) open = null;
      else if (open) open.push(s);
      else out.push((open = [s]));
    }
    return out;
  };
  const found = new Map<number, { trunk: CableTrunk; fullest: Point[] }>();
  // The longest walk is drawn whole; the others add only the branches not drawn yet.
  for (const walk of walks.sort((x, y) => dist(y) - dist(x))) {
    const id = root(walk[0]!.i);
    let t = found.get(id);
    if (!t) {
      const all = stretches.filter((_, i) => root(i) === id);
      const most = Math.max(...all.map((s) => s.cables.size));
      const ids = (set: Set<number>) => routes.filter((_, i) => set.has(i)).map((r) => r.id);
      const cables = ids(new Set(all.flatMap((s) => [...s.cables])));
      const full = walks
        .filter((w) => root(w[0]!.i) === id)
        .flatMap((w) => parts(w, (s) => stretches[s.i]!.cables.size === most))
        .sort((x, y) => dist(y) - dist(x))[0]!;
      t = { trunk: { id: cables.join(" "), cables, paths: [], labelled: ids(stretches[full[0]!.i]!.cables) }, fullest: pathOf(full) };
      found.set(id, t);
    }
    for (const part of parts(walk, (s) => !stretches[s.i]!.drawn)) {
      t.trunk.paths.push(pathOf(part));
      for (const s of part) stretches[s.i]!.drawn = true;
    }
  }
  return [...found.values()];
}

// -------------------------------------------------------------------- labels

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** The room a label pill takes, centred on `at`, with `pad` all round. */
function pillRect(at: Point, size: { w: number; h: number }, turned: boolean, pad = 0): Rect {
  const [w, h] = turned ? [size.h, size.w] : [size.w, size.h];
  return { x: at.x - w / 2 - pad, y: at.y - h / 2 - pad, w: w + 2 * pad, h: h + 2 * pad };
}

/** Something to label: the line its pill sits on, and where to put the answer. */
interface LabelSpot {
  points: Point[];
  size: { w: number; h: number };
  /** The first and last runs are leads out of ports: a last resort. */
  leads: boolean;
  set: (at: Point & { turned?: boolean }) => void;
}

/**
 * Put each label on its cable where it is easiest to read, clear of other
 * labels and of cards; failing that, where it covers least. It goes on a level
 * run if there is one, or turned to run along an upright one when that is the
 * cable's longest. Returns the room every label takes, those already `taken` included.
 */
function placeLabels(spots: LabelSpot[], hard: RouteBox[], gap: number, taken: Rect[] = []): Rect[] {
  const placed = [...taken];
  // Longest cables first: they have the most room to move their label.
  for (const { points: p, size, leads, set } of [...spots].sort((a, b) => length(b.points) - length(a.points))) {
    const cands: { at: Point; score: number; turned: boolean }[] = [];
    // The longest run between the leads decides which way the label prefers to lie.
    const longest = { level: 0, upright: 0 };
    for (let i = leads ? 1 : 0; i + (leads ? 2 : 1) < p.length; i++) {
      const way = Math.abs(p[i]!.y - p[i + 1]!.y) < EPS ? "level" : "upright";
      longest[way] = Math.max(longest[way], Math.hypot(p[i + 1]!.x - p[i]!.x, p[i + 1]!.y - p[i]!.y));
    }
    const tall = longest.upright > longest.level && longest.upright >= size.w + 4;
    for (let i = 0; i + 1 < p.length; i++) {
      const a = p[i]!;
      const b = p[i + 1]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const level = Math.abs(a.y - b.y) < EPS;
      // Level runs fit a label along them; leads are short and next to a port, so last resort.
      const lead = leads && (i === 0 || i + 2 === p.length);
      const along = len >= size.w + 4;
      const turned = !level && along;
      const fits = level ? along : len >= size.h + 4;
      for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.12, 0.88]) {
        const at = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        cands.push({ at, turned, score: (level === tall ? 1 : 0) + (fits ? 0 : 2) + (lead ? 4 : 0) + Math.abs(t - 0.5) });
      }
    }
    cands.sort((x, y) => x.score - y.score);
    let best: { at: Point; turned: boolean; cover: number } | null = null;
    for (const c of cands) {
      const rect = pillRect(c.at, size, c.turned, 1);
      // Other labels keep `gap` clear all round; cards only need the label itself off them.
      const spaced = { x: rect.x - gap, y: rect.y - gap, w: rect.w + 2 * gap, h: rect.h + 2 * gap };
      const cover = placed.reduce((s, q) => s + overlap(spaced, q), 0) * 4 + hard.reduce((s, b) => s + overlap(rect, b), 0);
      if (cover === 0) {
        best = { ...c, cover };
        break;
      }
      if (!best || cover < best.cover) best = { ...c, cover };
    }
    if (!best) continue;
    set(best.turned ? { ...best.at, turned: true } : best.at);
    placed.push(pillRect(best.at, size, best.turned));
  }
  return placed;
}

const length = (pts: Point[]) => pts.reduce((s, p, i) => (i ? s + Math.abs(p.x - pts[i - 1]!.x) + Math.abs(p.y - pts[i - 1]!.y) : 0), 0);

// ---------------------------------------------------------------- drawing

/** SVG path data for a route, each elbow rounded with radius `r`. */
export function roundedCablePath(pts: Point[], r: number): string {
  const f = (v: number) => (Math.round(v * 10) / 10).toString();
  let d = `M${f(pts[0]!.x)},${f(pts[0]!.y)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i - 1]!;
    const q = pts[i]!;
    const n = pts[i + 1]!;
    const lin = Math.hypot(q.x - p.x, q.y - p.y);
    const lout = Math.hypot(n.x - q.x, n.y - q.y);
    const k = Math.min(r, lin / 2, lout / 2);
    if (k < 0.5) {
      d += ` L${f(q.x)},${f(q.y)}`;
      continue;
    }
    d += ` L${f(q.x - ((q.x - p.x) / lin) * k)},${f(q.y - ((q.y - p.y) / lin) * k)} Q${f(q.x)},${f(q.y)} ${f(q.x + ((n.x - q.x) / lout) * k)},${f(q.y + ((n.y - q.y) / lout) * k)}`;
  }
  const last = pts[pts.length - 1]!;
  return `${d} L${f(last.x)},${f(last.y)}`;
}
