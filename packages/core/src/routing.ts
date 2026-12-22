import type { Point, RoomDesign } from "./model";
import type { SnapGuide } from "./snap";

/*
 * Cable routing for the signal flow map. Every cable leaves its port in a
 * straight lead, then finds an orthogonal path around device cards (and,
 * at a cost, through racks it doesn't belong to), with as few bends as it can.
 * Cables that end up sharing a run are spread into a bundle, ordered so they
 * cross as little as possible, and each cable's label is placed where it
 * doesn't sit on another label or a card.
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
}

export interface CableRoute {
  id: string;
  /** Port to port, every segment horizontal or vertical. */
  points: Point[];
  /** Centre of the label pill. `turned`: it runs up the cable, rotated 90° to read from bottom to top. */
  label?: Point & { turned?: boolean };
  pinned: boolean;
}

export interface RouteOptions {
  /** Straight run out of a port before the first bend. */
  lead: number;
  /** Space kept between a cable and a card it passes. */
  clearance: number;
  /** Space between neighbouring cables in a bundle. */
  lane: number;
  /** A bend costs as much as this much extra length. */
  bendCost?: number;
  /** Length through a soft box counts this many times. */
  softCost?: number;
  /** Clear space kept between two cable labels, so a bundle's names read apart (they stagger along the run). */
  labelGap?: number;
}

const EPS = 0.01;
/** Each cable already along an edge makes it this much dearer per px, so cables spread over free channels. */
const CROWD = 0.6;
type Dir = 0 | 1 | 2 | 3; // right, down, left, up
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];
const horizontal = (d: number) => d === 0 || d === 2;

/** Route every cable. Results come back in the order asked. */
export function routeCables(requested: CableRequest[], boxes: RouteBox[], opts: RouteOptions): CableRoute[] {
  const o: Required<RouteOptions> = { bendCost: opts.lead * 2, softCost: 40, ...opts, labelGap: opts.labelGap ?? 0 };
  const hard = boxes.filter((b) => !b.soft);
  const soft = boxes.filter((b) => b.soft);
  const cables = requested.map((c) => ({ ...c, a: leaveRack(c.a, soft, hard), b: leaveRack(c.b, soft, hard) }));
  const grid = cables.some((c) => !c.via) ? buildGrid(cables, hard, soft, o) : null;
  const routes: CableRoute[] = cables.map((c) => {
    if (c.via?.length) return { id: c.id, points: pinnedPoints(c, o.lead), pinned: true };
    const pts = grid ? findPath(grid, c, o) : null;
    return { id: c.id, points: simplify(pts ?? fallback(c, o.lead)), pinned: false };
  });
  bundle(routes, "h", cables, hard, o);
  bundle(routes, "v", cables, hard, o);
  for (const r of routes) r.points = simplify(r.points);
  placeLabels(routes, cables, hard, o.labelGap);
  return routes;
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
    const [x0, x1] = span(xs, b.x, b.x + b.w);
    const [y0, y1] = span(ys, b.y, b.y + b.h);
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const n = j * W + i;
        if (i + 1 < W && inside(b, (xs[i]! + xs[i + 1]!) / 2, ys[j]!, 0)) add(hSoft, n, bi);
        if (j + 1 < H && inside(b, xs[i]!, (ys[j]! + ys[j + 1]!) / 2, 0)) add(vSoft, n, bi);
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
function findPath(g: Grid, c: CableRequest, o: Required<RouteOptions>): Point[] | null {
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
  const softCost = (list: number[] | null) => (list && list.some((i) => !own.has(i)) ? o.softCost : 1);
  const startDir: Dir = c.a.side === "r" ? 0 : 2;
  // The cable has to arrive at the far lead heading into the port.
  const endDir: Dir = c.b.side === "r" ? 2 : 0;
  const N = W * H * 4;
  const dist = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const heap = new Heap();
  const h = (i: number, j: number) => Math.abs(g.xs[i]! - sb.x) + Math.abs(g.ys[j]! - sb.y);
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
      const nc = cost + len * (softCost(horizontal(nd) ? g.hSoft[e]! : g.vSoft[e]!) + used * CROWD) + (nd === d ? 0 : o.bendCost);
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
    // Count this cable on the edge it arrived along.
    const p0 = prev[st]!;
    if (p0 >= 0 && p0 >> 2 !== n) {
      const m = p0 >> 2;
      if (Math.abs(m - n) === 1) g.hUse[Math.min(m, n)]!++;
      else g.vUse[Math.min(m, n)]!++;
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

// ------------------------------------------------------------------ bundling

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

/**
 * Spread cables that share a run (same line, overlapping) `lane` apart, centred
 * on the run but kept clear of cards, and keep each lead's straight length.
 */
function bundle(routes: CableRoute[], axis: "h" | "v", cables: CableRequest[], hard: RouteBox[], o: Required<RouteOptions>) {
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
  // Group runs that overlap and lie closer than a lane apart (transitively): they read as one bundle.
  const groups: Seg[][] = [];
  const open: { segs: Seg[]; at: number; lo: number; hi: number }[] = [];
  for (const s of segs) {
    const g = open.find((x) => s.at - x.at < o.lane - EPS && s.lo < x.hi - EPS && s.hi > x.lo + EPS);
    if (g) {
      g.segs.push(s);
      g.at = s.at;
      g.lo = Math.min(g.lo, s.lo);
      g.hi = Math.max(g.hi, s.hi);
    } else open.push({ segs: [s], at: s.at, lo: s.lo, hi: s.hi });
  }
  for (const g of open) if (g.segs.length > 1) groups.push(g.segs);

  for (const g of groups) {
    // One cable may run twice along the same line; it only needs one lane.
    if (new Set(g.map((s) => s.route)).size < 2) continue;
    g.sort((s, t) => s.key - t.key || s.route - t.route);
    const movable = g.filter((s) => !s.fixed);
    const base = movable.reduce((t, s) => t + s.at, 0) / Math.max(1, movable.length);
    const n = g.length;
    const fixedAt = g.findIndex((s) => s.fixed);
    const origin = fixedAt >= 0 ? g[fixedAt]!.at : base;
    /** How far the whole bundle may shift with these lanes: clear of cards (on the side each run already is), leads kept. */
    const range = (slot: number[]) => {
      let min = -Infinity;
      let max = Infinity;
      g.forEach((s, i) => {
        const at = origin + slot[i]!;
        for (const b of hard) {
          const [bl, bh, ba, bz] = axis === "h" ? [b.x, b.x + b.w, b.y, b.y + b.h] : [b.y, b.y + b.h, b.x, b.x + b.w];
          if (bh <= s.lo + EPS || bl >= s.hi - EPS) continue;
          if (bz <= s.at + EPS) min = Math.max(min, bz + o.clearance / 2 - at);
          else if (ba >= s.at - EPS) max = Math.min(max, ba - o.clearance / 2 - at);
        }
        if (axis !== "v" || s.fixed) return;
        const c = cables[s.route]!;
        const len = routes[s.route]!.points.length;
        // A vertical run straight after a lead must stay at least a lead away from that card.
        const lead = (e: RouteEnd) => {
          const need = (e.edge ?? e.x) + (e.side === "r" ? o.lead : -o.lead) - at;
          if (e.side === "r") min = Math.max(min, need);
          else max = Math.min(max, need);
        };
        if (s.index === 1) lead(c.a);
        if (s.index + 3 === len) lead(c.b);
      });
      return { min, max };
    };
    // Full lanes if they fit, else closer lanes; failing that the runs stay where they were routed.
    let slot: number[] | null = null;
    let shift = 0;
    for (const f of [1, 0.75, 0.5]) {
      const tryS = g.map((_, i) => (fixedAt >= 0 ? i - fixedAt : i - (n - 1) / 2) * o.lane * f);
      const { min, max } = range(tryS);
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
      const p = routes[s.route]!.points;
      for (const k of [s.index, s.index + 1]) {
        if (axis === "h") p[k] = { x: p[k]!.x, y: v };
        else p[k] = { x: v, y: p[k]!.y };
      }
    });
  }
}

// -------------------------------------------------------------------- labels

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/**
 * Put each label on its cable where it is easiest to read, clear of other
 * labels and of cards; failing that, where it covers least. It goes on a level
 * run if there is one, or turned to run along an upright one when that is the
 * cable's longest.
 */
function placeLabels(routes: CableRoute[], cables: CableRequest[], hard: RouteBox[], gap: number) {
  const placed: Rect[] = [];
  // Longest cables first: they have the most room to move their label.
  const order = routes.map((_, i) => i).sort((i, j) => length(routes[j]!.points) - length(routes[i]!.points));
  for (const ri of order) {
    const size = cables[ri]!.label;
    const r = routes[ri]!;
    if (!size) continue;
    const p = r.points;
    const pill = (at: Point, turned: boolean, pad: number): Rect => {
      const [w, h] = turned ? [size.h, size.w] : [size.w, size.h];
      return { x: at.x - w / 2 - pad, y: at.y - h / 2 - pad, w: w + 2 * pad, h: h + 2 * pad };
    };
    const cands: { at: Point; score: number; turned: boolean }[] = [];
    // The longest run between the leads decides which way the label prefers to lie.
    const longest = { level: 0, upright: 0 };
    for (let i = 1; i + 2 < p.length; i++) {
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
      const lead = i === 0 || i + 2 === p.length;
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
      const rect = pill(c.at, c.turned, 1);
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
    r.label = best.turned ? { ...best.at, turned: true } : best.at;
    placed.push(pill(best.at, best.turned, 0));
  }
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
