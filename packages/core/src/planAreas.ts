import type { Point } from "./model";
import { close, drawnNear, spread } from "./planLines";
import type { PlanPicture } from "./planOutline";
import { areaOf, inOutline } from "./planRooms";

/*
 * The closed areas of a drawing (Aditya, 2026-12-26: "any closed polygon is
 * filled"): whatever its lines go all the way around, be it a room, a wall
 * drawn as a thin rectangle or a table. Lines are taken as they are in the
 * file; a picture's areas are what its lines leave open.
 */

export interface PlanArea {
  /** Its outline. */
  ring: Point[];
  /** The closed shapes inside it, which are areas of their own. */
  holes: Point[][];
}
/** A straight piece of a line. */
export interface PlanLine {
  a: Point;
  b: Point;
}

/** The smallest of the areas around a point, or null where nothing closes around it. They come smallest first. */
export const closedAt = (areas: readonly PlanArea[], p: Point): PlanArea | null => areas.find((a) => inBox(a.ring, p) && inOutline(a.ring, p) && !a.holes.some((h) => inOutline(h, p))) ?? null;

const boxes = new WeakMap<readonly Point[], [number, number, number, number]>();
function boxOf(ring: readonly Point[]) {
  let b = boxes.get(ring);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { x, y } of ring) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
    boxes.set(ring, b);
  }
  return b;
}
const inBox = (ring: readonly Point[], { x, y }: Point) => {
  const b = boxOf(ring);
  return x >= b[0] && y >= b[1] && x <= b[2] && y <= b[3];
};

// ── From lines ──────────────────────────────────────────────────────────────

/** More lines than this are slow to go through: such a page is looked at as a picture instead. */
export const MOST_LINES = 120_000;
/** The grid lines are looked up in is at most this many cells across. */
const MOST_CELLS = 512;

/**
 * Every area the lines close, smallest first. Ends that miss each other, or
 * the line they were drawn to, by up to `slack` still meet.
 */
export function closedAreas(lines: readonly PlanLine[], slack: number): PlanArea[] {
  const xs: number[] = [];
  const ys: number[] = [];
  const near = new Map<string, number[]>();
  /** The corner at a place: one that is there already, or a new one. */
  const corner = (x: number, y: number): number => {
    const [cx, cy] = [Math.floor(x / slack), Math.floor(y / slack)];
    let [best, far] = [-1, slack];
    for (let v = cy - 1; v <= cy + 1; v++)
      for (let u = cx - 1; u <= cx + 1; u++)
        for (const i of near.get(`${u} ${v}`) ?? []) {
          const d = Math.hypot(xs[i]! - x, ys[i]! - y);
          if (d <= far) [best, far] = [i, d];
        }
    if (best >= 0) return best;
    const key = `${cx} ${cy}`;
    const cell = near.get(key);
    if (cell) cell.push(xs.length);
    else near.set(key, [xs.length]);
    ys.push(y);
    return xs.push(x) - 1;
  };
  const seen = new Set<string>();
  const sides: [number, number][] = [];
  for (const { a, b } of lines) {
    const [i, j] = [corner(a.x, a.y), corner(b.x, b.y)];
    const key = i < j ? `${i} ${j}` : `${j} ${i}`;
    if (i !== j && !seen.has(key)) seen.add(key), sides.push([i, j]);
  }
  if (sides.length < 3) return [];

  // Where they meet and cross.
  const own = xs.length;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < own; i++) [x0, y0, x1, y1] = [Math.min(x0, xs[i]!), Math.min(y0, ys[i]!), Math.max(x1, xs[i]!), Math.max(y1, ys[i]!)];
  const across = Math.min(MOST_CELLS, Math.max(4, Math.ceil(Math.sqrt(sides.length))));
  const size = Math.max((x1 - x0) / across, (y1 - y0) / across, slack * 4);
  const wide = Math.floor((x1 - x0) / size) + 1;
  const high = Math.floor((y1 - y0) / size) + 1;
  const col = (x: number) => Math.min(wide - 1, Math.max(0, Math.floor((x - x0) / size)));
  const row = (y: number) => Math.min(high - 1, Math.max(0, Math.floor((y - y0) / size)));
  const cells: number[][] = Array.from({ length: wide * high }, () => []);
  sides.forEach(([i, j], n) => {
    const [ax, ay, bx, by] = xs[i]! <= xs[j]! ? [xs[i]!, ys[i]!, xs[j]!, ys[j]!] : [xs[j]!, ys[j]!, xs[i]!, ys[i]!];
    for (let u = col(ax - slack); u <= col(bx + slack); u++) {
      // How far up and down the line goes in this column.
      const at = (x: number) => (bx - ax < 1e-9 ? null : ay + ((by - ay) * (Math.min(bx, Math.max(ax, x)) - ax)) / (bx - ax));
      const [p, q] = [at(x0 + u * size - slack) ?? ay, at(x0 + (u + 1) * size + slack) ?? by];
      for (let v = row(Math.min(p, q) - slack); v <= row(Math.max(p, q) + slack); v++) cells[v * wide + u]!.push(n);
    }
  });
  const on: number[][] = sides.map(() => []);
  const way = (n: number, x: number, y: number) => {
    const [i, j] = sides[n]!;
    const [dx, dy] = [xs[j]! - xs[i]!, ys[j]! - ys[i]!];
    return ((x - xs[i]!) * dx + (y - ys[i]!) * dy) / (dx * dx + dy * dy);
  };
  for (let k = 0; k < own; k++) {
    const [x, y] = [xs[k]!, ys[k]!];
    for (const n of cells[row(y) * wide + col(x)]!) {
      const [i, j] = sides[n]!;
      if (i === k || j === k) continue;
      const t = way(n, x, y);
      if (t > 0 && t < 1 && Math.hypot(xs[i]! + (xs[j]! - xs[i]!) * t - x, ys[i]! + (ys[j]! - ys[i]!) * t - y) <= slack) on[n]!.push(k);
    }
  }
  cells.forEach((cell, c) => {
    for (let m = 0; m < cell.length; m++)
      for (let o = m + 1; o < cell.length; o++) {
        const [[a, b], [d, e]] = [sides[cell[m]!]!, sides[cell[o]!]!];
        if (a === d || a === e || b === d || b === e) continue;
        const [ux, uy, vx, vy] = [xs[b]! - xs[a]!, ys[b]! - ys[a]!, xs[e]! - xs[d]!, ys[e]! - ys[d]!];
        const turn = ux * vy - uy * vx;
        if (Math.abs(turn) < 1e-12) continue;
        const [wx, wy] = [xs[d]! - xs[a]!, ys[d]! - ys[a]!];
        const [t, s] = [(wx * vy - wy * vx) / turn, (wx * uy - wy * ux) / turn];
        if (t <= 0 || t >= 1 || s <= 0 || s >= 1) continue;
        const [x, y] = [xs[a]! + ux * t, ys[a]! + uy * t];
        // Both are in the cells beside this one as well.
        if (row(y) * wide + col(x) !== c) continue;
        // An end that is right on the other line has been put on it.
        if ([a, b, d, e].some((i) => Math.hypot(xs[i]! - x, ys[i]! - y) <= slack)) continue;
        const k = corner(x, y);
        on[cell[m]!]!.push(k);
        on[cell[o]!]!.push(k);
      }
  });

  // The pieces between, each way round, without the ones that lead nowhere.
  const to: Set<number>[] = xs.map(() => new Set());
  sides.forEach(([i, j], n) => {
    const stops = [i, ...on[n]!.map((k) => ({ k, t: way(n, xs[k]!, ys[k]!) })).sort((p, q) => p.t - q.t).map((p) => p.k), j];
    for (let m = 1; m < stops.length; m++) if (stops[m] !== stops[m - 1]) to[stops[m]!]!.add(stops[m - 1]!), to[stops[m - 1]!]!.add(stops[m]!);
  });
  const ends = to.flatMap((t, i) => (t.size === 1 ? [i] : []));
  while (ends.length) {
    const i = ends.pop()!;
    for (const j of to[i]!) {
      to[j]!.delete(i);
      if (to[j]!.size === 1) ends.push(j);
    }
    to[i]!.clear();
  }

  // Around each area with the area always on the same side: at each corner, the next line beside the one it came along.
  const next = new Map<number, Map<number, number>>();
  to.forEach((t, i) => {
    if (!t.size) return;
    const around = [...t].map((j) => ({ j, at: Math.atan2(ys[j]! - ys[i]!, xs[j]! - xs[i]!) })).sort((p, q) => p.at - q.at);
    next.set(i, new Map(around.map(({ j }, n) => [j, around[(n + around.length - 1) % around.length]!.j])));
  });
  // Lines that join up are one group.
  const group = new Int32Array(xs.length).fill(-1);
  for (const i of next.keys()) {
    if (group[i]! >= 0) continue;
    const todo = [i];
    group[i] = i;
    while (todo.length) for (const j of to[todo.pop()!]!) if (group[j]! < 0) (group[j] = i), todo.push(j);
  }
  const least = (4 * slack) ** 2;
  const areas: (PlanArea & { size: number; group: number })[] = [];
  const outsides: { ring: Point[]; group: number }[] = [];
  const done = new Set<number>();
  const id = (i: number, j: number) => i * xs.length + j;
  for (const [i, ways] of next)
    for (const j of ways.keys()) {
      if (done.has(id(i, j))) continue;
      const ring: Point[] = [];
      let [from, at] = [i, j];
      let twice = 0;
      while (!done.has(id(from, at))) {
        done.add(id(from, at));
        ring.push({ x: xs[from]!, y: ys[from]! });
        twice += (xs[from]! - x0) * (ys[at]! - y0) - (xs[at]! - x0) * (ys[from]! - y0);
        [from, at] = [at, next.get(at)!.get(from)!];
      }
      if (twice / 2 > least) areas.push({ ring, holes: [], size: twice / 2, group: group[i]! });
      else if (twice / 2 < -least) outsides.push({ ring, group: group[i]! });
    }
  areas.sort((p, q) => p.size - q.size);
  // What stands free inside an area is cut out of it.
  for (const { ring, group } of outsides) areas.find((a) => a.group !== group && inBox(a.ring, ring[0]!) && inOutline(a.ring, ring[0]!))?.holes.push(ring);
  const thin = (r: Point[]) => simplify(r, slack / 4);
  return areas.map((a) => ({ ring: thin(a.ring), holes: a.holes.map(thin) }));
}

// ── Lines that close nothing, and openings that are closed ──────────────────

/** This many alike side by side are a hatch. */
const HATCH_LEAST = 6;
/** How much more or less than the last one a hatch's spacing may be. */
const HATCH_EVEN = 0.25;

/**
 * The lines without the hatching (Aditya, 2026-12-26): slanted lines of one
 * direction side by side, evenly spaced and close together for their length.
 * They are there to fill a wall, and it is the wall that is wanted.
 */
export function withoutHatching(lines: readonly PlanLine[]): PlanLine[] {
  const ways = new Map<number, { n: number; c: number; from: number; to: number }[]>();
  lines.forEach(({ a, b }, n) => {
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    if (!long) return;
    let deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    if (deg < 0) deg += 180;
    // Level and upright lines are walls, steps and shelves.
    if (Math.abs(((deg + 45) % 90) - 45) < 10) return;
    const key = Math.round(deg);
    const [cos, sin] = [Math.cos((key * Math.PI) / 180), Math.sin((key * Math.PI) / 180)];
    const along = [a.x * cos + a.y * sin, b.x * cos + b.y * sin].sort((p, q) => p - q) as [number, number];
    ways.set(key, [...(ways.get(key) ?? []), { n, c: ((a.y + b.y) / 2) * cos - ((a.x + b.x) / 2) * sin, from: along[0], to: along[1] }]);
  });
  const gone = new Set<number>();
  for (const all of ways.values()) {
    all.sort((p, q) => p.c - q.c);
    const used = new Set<number>();
    for (let i = 0; i < all.length; i++) {
      if (used.has(i)) continue;
      const run = [i];
      let gap = 0;
      for (let j = i + 1; j < all.length; j++) {
        const [last, one] = [all[run[run.length - 1]!]!, all[j]!];
        const [step, long] = [one.c - last.c, Math.max(one.to - one.from, last.to - last.from)];
        if (step > (gap ? gap * (1 + HATCH_EVEN) : 3 * long)) break;
        // Beside the last one, or just past its end, as in a wall.
        if (step < (gap ? gap * (1 - HATCH_EVEN) : 1e-6) || one.from > last.to + 2 * step || one.to < last.from - 2 * step) continue;
        gap ||= step;
        run.push(j);
      }
      if (run.length < HATCH_LEAST) continue;
      for (const j of run) used.add(j), gone.add(all[j]!.n);
    }
  }
  return gone.size ? lines.filter((_, n) => !gone.has(n)) : [...lines];
}

/** A wall's end, how thick it can be, and the openings that are closed from one to the next. */
const [END_MM, OPENING_MM] = [[50, 500], [400, 2600]] as const;
/** A wall goes on for this many times its thickness, which a chair doesn't. */
const WALL_RUN = 1.5;

/**
 * What closes the plain openings in walls (Aditya, 2026-12-26: a doorway
 * counts as closed): a line from each side of a wall's end to the wall's end
 * that faces it. An end is a short line with both faces of the wall going off
 * from it the same way. One of the two can be a stub, beside a corner; not both,
 * or a row of chairs would do.
 */
export function acrossOpenings(lines: readonly PlanLine[], mmPerUnit: number, slack: number): PlanLine[] {
  const at = new Map<string, Point[]>();
  const key = (p: Point) => `${Math.round(p.x / slack)} ${Math.round(p.y / slack)}`;
  const put = (p: Point, q: Point) => {
    const k = key(p);
    const have = at.get(k);
    if (have) have.push(q);
    else at.set(k, [q]);
  };
  for (const { a, b } of lines) put(a, b), put(b, a);
  const from = (p: Point) => [-1, 0, 1].flatMap((v) => [-1, 0, 1].flatMap((u) => at.get(`${Math.round(p.x / slack) + u} ${Math.round(p.y / slack) + v}`) ?? []));
  const jambs: { a: Point; b: Point; mid: Point; out: Point; thick: number; stub: boolean }[] = [];
  for (const { a, b } of lines) {
    const thick = Math.hypot(b.x - a.x, b.y - a.y);
    if (thick * mmPerUnit < END_MM[0] || thick * mmPerUnit > END_MM[1]) continue;
    const n = { x: -(b.y - a.y) / thick, y: (b.x - a.x) / thick };
    let run = 0;
    /** Which way the wall's face goes from this end of the line: 1 or -1 along `n`, square to it. */
    const faces = (p: Point) =>
      new Set(
        from(p).flatMap((q) => {
          const [dx, dy] = [q.x - p.x, q.y - p.y];
          const [off, along] = [dx * n.x + dy * n.y, (dx * (b.x - a.x) + dy * (b.y - a.y)) / thick];
          if (Math.abs(off) * mmPerUnit < END_MM[0] || Math.abs(along) >= 0.05 * Math.abs(off)) return [];
          run = Math.max(run, Math.abs(off));
          return [Math.sign(off)];
        }),
      );
    const [p, q] = [faces(a), faces(b)];
    for (const side of [1, -1]) if (p.has(side) && q.has(side) && !p.has(-side) && !q.has(-side)) jambs.push({ a, b, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, out: { x: -side * n.x, y: -side * n.y }, thick, stub: run < WALL_RUN * thick });
  }
  const made: PlanLine[] = [];
  for (const j of jambs) {
    let [best, far]: [(typeof jambs)[number] | null, number] = [null, OPENING_MM[1] / mmPerUnit];
    for (const o of jambs) {
      if (j.stub && o.stub) continue;
      const [dx, dy] = [o.mid.x - j.mid.x, o.mid.y - j.mid.y];
      const [away, off] = [dx * j.out.x + dy * j.out.y, Math.abs(dx * j.out.y - dy * j.out.x)];
      if (away * mmPerUnit < OPENING_MM[0] || away >= far || off > 0.3 * j.thick || j.out.x * o.out.x + j.out.y * o.out.y > -0.98) continue;
      [best, far] = [o, away];
    }
    if (!best) continue;
    // Each side of the one to the same side of the other.
    const near = Math.hypot(best.a.x - j.a.x, best.a.y - j.a.y) + Math.hypot(best.b.x - j.b.x, best.b.y - j.b.y) <= Math.hypot(best.b.x - j.a.x, best.b.y - j.a.y) + Math.hypot(best.a.x - j.b.x, best.a.y - j.b.y);
    made.push({ a: j.a, b: near ? best.a : best.b }, { a: j.b, b: near ? best.b : best.a });
  }
  return made;
}

// ── From a picture ──────────────────────────────────────────────────────────

/** Darker than this is a line. */
const DARK = 170;
/** An area this many pixels large is the smallest that can be aimed at. */
const LEAST_PX = 60;
/** Lines are read this many pixels wider than they are; an area goes on under them by as many, and one more. */
const UNDER_PX = 2;
/** Of the picture's longer side: what stands in an area and is smaller than this is a letter or a mark, not a shape of its own. */
const MARK = 0.02;
/** How far from the outline of a room its walls may be. */
const BESIDE_PX = 6;

/**
 * The areas between a picture's lines, smallest first, in its pixels. `rooms`
 * are the rooms made out on it, whose doorways are closed: an area ends where
 * its room does.
 */
export function pictureAreas({ width: w, height: h, light }: PlanPicture, rooms: readonly Point[][]): PlanArea[] {
  // Gaps of a pixel or two are how it was scanned.
  const lines = close(drawnNear(light, w, h, DARK), w, h, 1);
  const room = new Uint8Array(w * h);
  [...rooms]
    .sort((a, b) => areaOf(b) - areaOf(a))
    .slice(0, 255)
    .forEach((pts, i) => fillIn(pts, w, h, (p) => (room[p] = i + 1)));
  // The strip between a room's outline and its walls is the room's.
  if (rooms.length) {
    for (let n = 0; n < BESIDE_PX; n++) {
      const was = room.slice();
      for (let p = 0; p < w * h; p++) if (!was[p] && !lines[p]) for (const q of [p - 1, p + 1, p - w, p + w]) if (was[q]) room[p] = was[q]!;
    }
  }
  const of = new Int32Array(w * h);
  const found: { x0: number; y0: number; x1: number; y1: number; count: number; open: boolean }[] = [{ x0: 0, y0: 0, x1: 0, y1: 0, count: 0, open: true }];
  const stack: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (lines[start] || of[start]) continue;
    const n = found.length;
    const it = { x0: w, y0: h, x1: 0, y1: 0, count: 0, open: false };
    of[start] = n;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w;
      const y = (p - x) / w;
      it.count++;
      if (x < it.x0) it.x0 = x;
      if (x > it.x1) it.x1 = x;
      if (y < it.y0) it.y0 = y;
      if (y > it.y1) it.y1 = y;
      if ((x === 0 || y === 0 || x === w - 1 || y === h - 1) && !room[p]) it.open = true;
      if (x > 0 && !lines[p - 1] && !of[p - 1] && room[p - 1] === room[p]) (of[p - 1] = n), stack.push(p - 1);
      if (x < w - 1 && !lines[p + 1] && !of[p + 1] && room[p + 1] === room[p]) (of[p + 1] = n), stack.push(p + 1);
      if (y > 0 && !lines[p - w] && !of[p - w] && room[p - w] === room[p]) (of[p - w] = n), stack.push(p - w);
      if (y < h - 1 && !lines[p + w] && !of[p + w] && room[p + w] === room[p]) (of[p + w] = n), stack.push(p + w);
    }
    found.push(it);
  }
  const mark = MARK * Math.max(w, h);
  const out: (PlanArea & { size: number })[] = [];
  found.forEach((a, n) => {
    if (a.open || a.count < LEAST_PX) return;
    // The area by itself, with space around it, grown to under its lines.
    const pad = UNDER_PX + 2;
    const [bw, bh] = [a.x1 - a.x0 + 1 + 2 * pad, a.y1 - a.y0 + 1 + 2 * pad];
    const [ox, oy] = [a.x0 - pad, a.y0 - pad];
    const own = new Uint8Array(bw * bh);
    for (let y = a.y0; y <= a.y1; y++) for (let x = a.x0; x <= a.x1; x++) if (of[y * w + x] === n) own[(y - oy) * bw + x - ox] = 1;
    const grown = spread(own, bw, bh, UNDER_PX, 1);
    for (let p = 0; p < bw * bh; p++) {
      if (!grown[p] || own[p]) continue;
      const [x, y] = [(p % bw) + ox, Math.floor(p / bw) + oy];
      if (x < 0 || y < 0 || x >= w || y >= h || of[y * w + x]) grown[p] = 0;
    }
    const rings = edgesOf(grown, bw, bh).map((r) => ({ size: areaOf(r), ring: r }));
    const outer = rings.reduce((best, r) => (r.size > best.size ? r : best), rings[0]!);
    const back = (r: Point[]) => simplify(r.map((p) => ({ x: p.x + ox, y: p.y + oy })), 1);
    const holes = rings.filter((r) => {
      if (r === outer) return false;
      const b = boxOf(r.ring);
      return Math.min(b[2] - b[0], b[3] - b[1]) >= mark;
    });
    const ring = back(outer.ring);
    if (ring.length >= 3) out.push({ ring, holes: holes.map((r) => back(r.ring)).filter((r) => r.length >= 3), size: outer.size });
  });
  return out.sort((p, q) => p.size - q.size).map(({ ring, holes }) => ({ ring, holes }));
}

/** Every pixel whose middle is inside an outline. */
function fillIn(pts: readonly Point[], w: number, h: number, each: (p: number) => void) {
  const [, y0, , y1] = boxOf(pts);
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(h - 1, Math.ceil(y1)); y++) {
    const at = y + 0.5;
    const hits = pts.flatMap((a, i) => {
      const b = pts[(i + 1) % pts.length]!;
      return a.y > at !== b.y > at ? [a.x + ((b.x - a.x) * (at - a.y)) / (b.y - a.y)] : [];
    });
    hits.sort((a, b) => a - b);
    for (let i = 0; i + 1 < hits.length; i += 2) for (let x = Math.max(0, Math.ceil(hits[i]! - 0.5)); x <= Math.min(w - 1, Math.floor(hits[i + 1]! - 0.5)); x++) each(y * w + x);
  }
}

/** Every edge of a shape, along the pixels' sides: around it and around its holes. */
function edgesOf(mask: Uint8Array, w: number, h: number): Point[][] {
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
  // Sides with the shape on their right, by where they start: right, down, left, up.
  const sides = new Map<number, number>();
  const id = (x: number, y: number) => y * (w + 1) + x;
  const add = (x: number, y: number, dir: number) => sides.set(id(x, y), (sides.get(id(x, y)) ?? 0) | (1 << dir));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!on(x, y)) continue;
      if (!on(x, y - 1)) add(x, y, 0);
      if (!on(x + 1, y)) add(x + 1, y, 1);
      if (!on(x, y + 1)) add(x + 1, y + 1, 2);
      if (!on(x - 1, y)) add(x, y + 1, 3);
    }
  const STEP = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
  const out: Point[][] = [];
  for (const [start] of sides) {
    while (sides.get(start)) {
      let [x, y] = [start % (w + 1), Math.floor(start / (w + 1))];
      let dir = [0, 1, 2, 3].find((d) => sides.get(start)! & (1 << d))!;
      const ring: Point[] = [];
      for (;;) {
        const have = sides.get(id(x, y)) ?? 0;
        // Where two parts of it touch at a corner, they stay apart: right first, then ahead, then left.
        const turn = ring.length ? [(dir + 1) % 4, dir, (dir + 3) % 4].find((d) => have & (1 << d)) : dir;
        if (turn === undefined) break;
        if (turn !== dir || !ring.length) ring.push({ x, y });
        dir = turn;
        sides.set(id(x, y), have & ~(1 << dir));
        x += STEP[dir]![0];
        y += STEP[dir]![1];
      }
      if (ring.length >= 4) out.push(ring);
    }
  }
  return out;
}

/** Fewer points along the same outline, none further than `slack` from it (Douglas-Peucker). */
function simplify(ring: readonly Point[], slack: number): Point[] {
  const n = ring.length;
  if (n < 4) return [...ring];
  const far = (from: number) => ring.reduce((best, p, i) => (Math.hypot(p.x - ring[from]!.x, p.y - ring[from]!.y) > Math.hypot(ring[best]!.x - ring[from]!.x, ring[best]!.y - ring[from]!.y) ? i : best), from);
  const a = far(0);
  const b = far(a);
  const keep = new Set([a, b]);
  const todo: [number, number][] = [[Math.min(a, b), Math.max(a, b)], [Math.max(a, b), Math.min(a, b) + n]];
  while (todo.length) {
    const [from, to] = todo.pop()!;
    const [p, q] = [ring[from % n]!, ring[to % n]!];
    const long = Math.hypot(q.x - p.x, q.y - p.y);
    let [worst, at] = [slack, -1];
    for (let i = from + 1; i < to; i++) {
      const r = ring[i % n]!;
      const off = long ? Math.abs((q.x - p.x) * (p.y - r.y) - (p.x - r.x) * (q.y - p.y)) / long : Math.hypot(r.x - p.x, r.y - p.y);
      if (off > worst) [worst, at] = [off, i];
    }
    if (at >= 0) keep.add(at % n), todo.push([from, at], [at, to]);
  }
  return [...keep].sort((p, q) => p - q).map((i) => ring[i]!);
}
