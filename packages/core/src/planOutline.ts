import type { Point } from "./model";
import { across, close, drawnNear, isSquareTo, linesAlong, pieceAt, type Run, type Ways } from "./planLines";
import { wallsAlone } from "./planWalls";

/**
 * The walls around a point on a floor plan, from the plan as a picture, so it
 * works the same on a CAD drawing and on a scan. Walls are what is long and
 * straight; doorways are closed by carrying a wall's line across them. It is a
 * first guess to be corrected by hand, never a measurement.
 */

export interface PlanPicture {
  width: number;
  height: number;
  /** How light each pixel is, 0 to 255, row by row. */
  light: Uint8Array | Uint8ClampedArray;
}

/** Shorter than this, a straight line is furniture, a letter or a symbol. */
const WALL_MM = 700;
/** A shorter one is still a wall when it joins others: beside a bay window, or between a corner and a door. */
const SHORT_MM = 200;
/** How far apart a wall's two faces are. Where both stop at once, the wall does. */
const THICK_MM = [70, 450] as const;
/** The widest opening a wall's line is carried across, a double door, and the narrowest that is one. */
const OPENING_MM = 1900;
const LEAST_OPENING_MM = 500;
/** Lines that stand on their own and are smaller than this across are furniture, however long. */
const FURNITURE_MM = 6000;
/** Nothing smaller is a room. */
const ROOM_M2 = 1.5;
/** Lines closer together than this are one wall. */
const SLIT_MM = 120;
/** A notch in the room this narrow is a symbol drawn on the wall, such as a switch or a light, not a wall (Aditya, 2026-12-25). */
const NOTCH_MM = 450;
/** What counts as drawn, from strong lines to faint ones. */
const DARK = [170, 225, 246];
/** More of the picture than this isn't wall. */
const MOST_WALL = 0.2;

/** The most rooms a picture is taken to hold. */
const MOST_ROOMS = 40;

/** The walls of the picture, read from its strong lines first, so a tinted floor isn't taken for a wall, then from fainter ones. Where walls cover much of the picture, a floor's pattern is among them. */
function wallsOf(picture: PlanPicture, mmPerPx: number) {
  const { width: w, height: h } = picture;
  return DARK.flatMap((dark) => wallsAlone(picture, dark, mmPerPx) ?? []).filter(({ walls }) => walls.reduce((sum, on) => sum + on, 0) <= MOST_WALL * w * h);
}

/**
 * Every room on the picture, largest first, as corners in the picture's
 * pixels (Aditya, 2026-12-25: "the UI can already show me the auto drawn
 * rooms"). The walls are found once, and each space they close is a room.
 */
export function outlineRooms(picture: PlanPicture, mmPerPx: number): Point[][] {
  const { width: w, height: h } = picture;
  if (!(mmPerPx > 0)) return [];
  const least = (ROOM_M2 * 1e6) / (mmPerPx * mmPerPx);
  for (const { walls: alone, ways } of wallsOf(picture, mmPerPx)) {
    // Furniture is no wall, so none of it is here to be lifted out.
    const walls = wallLines(drawnNear(alone.map((on) => 1 - on), w, h, 1), w, h, mmPerPx, ways).closed;
    const rooms: { corners: Point[]; count: number }[] = [];
    const seen = new Uint8Array(w * h);
    for (let p = 0; p < w * h && rooms.length < MOST_ROOMS; p++) {
      if (walls[p] || seen[p]) continue;
      const room = flood(walls, w, h, p % w, Math.floor(p / w), seen);
      if (!room || room.count < least) continue;
      const corners = cornersOf(room.mask, w, h, mmPerPx);
      if (corners && corners.length <= MOST_CORNERS) rooms.push({ corners, count: room.count });
    }
    if (rooms.length) return rooms.sort((a, b) => b.count - a.count).map((r) => r.corners);
  }
  return [];
}
/** An outline with more corners than this follows something other than walls. */
const MOST_CORNERS = 24;

/** The room around `at`, as corners in the picture's pixels, or null when no walls close around it. */
export function outlineRoom(picture: PlanPicture, mmPerPx: number, at: Point): Point[] | null {
  const { width: w, height: h } = picture;
  const [sx, sy] = [Math.floor(at.x), Math.floor(at.y)];
  if (sx < 0 || sy < 0 || sx >= w || sy >= h || !(mmPerPx > 0)) return null;
  const found = wallsOf(picture, mmPerPx);
  const drawn: ReturnType<typeof wallLines>[] = [];
  // The long walls by themselves first. Closing more finds more rooms, but may cut a corner off one that has none.
  for (const which of ["long", "closed"] as const) {
    for (const [i, { walls: alone, ways }] of found.entries()) {
      const walls = (drawn[i] ??= wallLines(drawnNear(alone.map((on) => 1 - on), w, h, 1), w, h, mmPerPx, ways))[which];
      // Without the furniture first. If the room then runs out of the picture, some of it was wall after all.
      for (const from of [withoutFurniture(walls, w, h, FURNITURE_MM / mmPerPx, sx, sy), walls]) {
        // A click on a table lands inside its outline: lift what is around it out and look again.
        for (let tries = 0; tries < 6; tries++) {
          const room = flood(from, w, h, sx, sy);
          if (!room) break;
          if (room.count * mmPerPx * mmPerPx >= ROOM_M2 * 1e6) return cornersOf(room.mask, w, h, mmPerPx);
          if (!liftAround(from, room.mask, w, h, FURNITURE_MM / mmPerPx)) break;
        }
      }
    }
  }
  return null;
}

function cornersOf(room: Uint8Array, w: number, h: number, mmPerPx: number): Point[] | null {
  // Close the slits an open door or a line of furniture cuts into the room, and the notches of what is drawn on the walls.
  const solid = close(room, w, h, Math.max(1, Math.round(NOTCH_MM / mmPerPx / 2)));
  const edge = trace(solid, w, h);
  if (edge.length < 4) return null;
  const found = square(straight(simplify(edge, Math.max(1.5, 80 / mmPerPx)), edge, 170 / mmPerPx), 60 / mmPerPx);
  // Lines were read with a pixel of slack, which the room is short of all round.
  return found.length >= 3 ? grown(found, 1) : null;
}

/** An outline with each side moved out. */
function grown(pts: Point[], by: number): Point[] {
  const turn = pts.reduce((sum, a, i) => sum + a.x * pts[(i + 1) % pts.length]!.y - pts[(i + 1) % pts.length]!.x * a.y, 0) > 0 ? 1 : -1;
  const out = (a: Point, b: Point): Point => {
    const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: ((b.y - a.y) / long) * turn, y: (-(b.x - a.x) / long) * turn };
  };
  return pts.map((p, i) => {
    const [m, n] = [out(pts[(i + pts.length - 1) % pts.length]!, p), out(p, pts[(i + 1) % pts.length]!)];
    // Where the two moved sides meet. A corner that turns back on itself only moves a little.
    const k = by / Math.max(0.5, 1 + m.x * n.x + m.y * n.y);
    return { x: p.x + (m.x + n.x) * k, y: p.y + (m.y + n.y) * k };
  });
}

/**
 * `long`: everything long and straight in the directions the walls run, with
 * openings between two lengths of the same line closed. `closed`: those, the
 * short lengths between them, and each wall that stops in the open carried
 * across the opening to the wall it faces.
 */
function wallLines(near: Uint8Array, w: number, h: number, mmPerPx: number, { ways, main }: Ways): { long: Uint8Array; closed: Uint8Array } {
  const [longest, shortest, opening] = [WALL_MM / mmPerPx, SHORT_MM / mmPerPx, OPENING_MM / mmPerPx];
  const lines = new Map(ways.map((k) => [k, linesAlong(near, w, h, k)]));
  const direction = (k: number) => lines.get(k)!;
  // The building's own two directions. A floor's pattern has lines that stop side by side too.
  const square = (k: number) => isSquareTo(main, k);

  const long = new Uint8Array(w * h);
  const short: Run[][] = ways.map(() => []);
  const all: Run[][] = ways.map(() => []);
  ways.forEach((k, n) => {
    const { step, cell, runs } = direction(k);
    let last: Run | null = null;
    runs(square(k) ? shortest : longest, (r) => {
      if (square(k)) all[n]!.push(r);
      if (r.stop - r.start < longest / step) return void short[n]!.push(r);
      const from = last && last.c === r.c && r.start - last.stop <= opening / step ? last.stop : r.start;
      for (let j = from; j < r.stop; j++) long[cell(r.c, j)] = 1;
      last = r;
    });
  });

  const closed = long.slice();
  const wallAt = (k: number, r: Run, i: number, reach: number) => {
    const { cell } = direction(k);
    for (let j = Math.max(r.from, i - reach); j <= Math.min(r.to - 1, i + reach); j++) if (long[cell(r.c, j)]) return true;
    return false;
  };
  // Where a wall stops in the open: both its faces do, side by side, with its end drawn between them. Dimension lines stop too, but have no end.
  const stops = ways.map((k, n) => {
    const { step, cell } = direction(k);
    const isLong = (r: Run) => r.stop - r.start >= longest / step;
    const free = all[n]!.flatMap((r) =>
      ([-1, 1] as const).flatMap((way) => {
        const end = way < 0 ? r.start : r.stop - 1;
        const other = way < 0 ? r.stop - 1 : r.start;
        return !wallAt(k, r, end + way * 4, 2) && (isLong(r) || wallAt(k, r, other - way * 2, 2)) ? [{ r, way, end }] : [];
      }),
    );
    // Lines are three pixels thick by now, so faces nearer than that are one line.
    const [thin, thick] = [Math.max(4, (THICK_MM[0] / mmPerPx) * step), (THICK_MM[1] / mmPerPx) * step];
    const level = Math.max(3, 60 / mmPerPx);
    const capped = (a: number, b: number, end: number) =>
      [-2, -1, 0, 1, 2].some((d) => {
        let on = 0;
        for (let c = a; c <= b; c++) if (near[cell(c, end + d)]) on++;
        return on >= (b - a + 1) * 0.9;
      });
    return free.filter((a) => free.some((b) => b.way === a.way && Math.abs(b.end - a.end) <= level && Math.abs(b.r.c - a.r.c) >= thin && Math.abs(b.r.c - a.r.c) <= thick && capped(Math.min(a.r.c, b.r.c), Math.max(a.r.c, b.r.c), a.end)));
  });
  stops.forEach((ends, n) => {
    const { step, cell } = direction(ways[n]!);
    const [least, most] = [LEAST_OPENING_MM / mmPerPx / step, opening / step];
    const fill = (c: number, from: number, to: number) => {
      for (let i = Math.min(from, to); i <= Math.max(from, to); i++) closed[cell(c, i)] = 1;
    };
    for (const { r, way, end } of ends) {
      // To the other side of the opening, where that wall stops too, however short it is.
      const facing = ends.find((o) => o.way !== way && Math.abs(o.r.c - r.c) <= 1 && (o.end - end) * way >= least && (o.end - end) * way <= most);
      if (facing) {
        fill(r.c, r.start, r.stop - 1);
        fill(r.c, end, facing.end);
        continue;
      }
      if (r.stop - r.start < longest / step) continue;
      // Or to the wall that crosses its line. A door's leaf may stand open in front of that.
      let far = 0;
      for (let i = Math.ceil(least); i <= (far ? Math.min(most, far + shortest / step) : most) && end + way * i >= r.from && end + way * i < r.to; i++) if (long[cell(r.c, end + way * i)]) far = i;
      if (far) fill(r.c, end, end + way * far);
    }
  });
  // Short lengths from one long wall to another, straight or round one corner.
  const half = new Uint8Array(w * h);
  const joined = short.map((runs, n) => {
    const { cell } = direction(ways[n]!);
    return runs.flatMap((r) => {
      const [a, b] = [wallAt(ways[n]!, r, r.start, 3), wallAt(ways[n]!, r, r.stop - 1, 3)];
      if (a !== b) for (let j = r.start; j < r.stop; j++) half[cell(r.c, j)]! |= 1 << n;
      return a || b ? [{ r, open: a && b ? null : a ? r.stop - 1 : r.start }] : [];
    });
  });
  joined.forEach((runs, n) => {
    const { cell } = direction(ways[n]!);
    for (const { r, open } of runs) {
      let on = open === null;
      if (open !== null) for (let j = Math.max(r.from, open - 3); j <= Math.min(r.to - 1, open + 3); j++) if (half[cell(r.c, j)]! & ~(1 << n)) on = true;
      if (on) for (let j = r.start; j < r.stop; j++) closed[cell(r.c, j)] = 1;
    }
  });
  return { long, closed };
}

/** The empty space around a point; null when it runs off the picture. */
function flood(walls: Uint8Array, w: number, h: number, sx: number, sy: number, seen?: Uint8Array): { mask: Uint8Array; count: number } | null {
  const mask = new Uint8Array(w * h);
  let seed = sy * w + sx;
  // A click on a line means the space beside it.
  if (walls[seed]) {
    const free = [-w, w, -1, 1].map((d) => [1, 2, 3, 4, 5, 6].map((n) => seed + d * n).find((p) => p >= 0 && p < w * h && !walls[p])).find((p) => p !== undefined);
    if (free === undefined) return null;
    seed = free;
  }
  const stack = [seed];
  mask[seed] = 1;
  let count = 0;
  while (stack.length) {
    const p = stack.pop()!;
    count++;
    const x = p % w;
    const y = (p - x) / w;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
      // The whole of it, so it isn't gone over again.
      if (seen) while (stack.length) {
          const q = stack.pop()!;
          seen[q] = 1;
          for (const r of [q - 1, q + 1, q - w, q + w]) if (r >= 0 && r < w * h && !mask[r] && !walls[r]) (mask[r] = 1), stack.push(r);
        }
      return null;
    }
    if (seen) seen[p] = 1;
    for (const q of [p - 1, p + 1, p - w, p + w]) if (!mask[q] && !walls[q]) (mask[q] = 1), stack.push(q);
  }
  return { mask, count };
}

/** The lines without the small free-standing pieces, except any that may be the room itself, around the click. */
function withoutFurniture(walls: Uint8Array, w: number, h: number, size: number, sx: number, sy: number): Uint8Array {
  const out = walls.slice();
  const seen = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    if (!walls[p] || seen[p]) continue;
    const piece = pieceAt(walls, seen, w, h, p);
    const around = piece.x0 <= sx && piece.x1 >= sx && piece.y0 <= sy && piece.y1 >= sy;
    if (across(piece) <= size && !around) for (const q of piece.pixels) out[q] = 0;
  }
  return out;
}

/** Rub out the free-standing pieces that touch an area. False when everything around it is part of the building. */
function liftAround(walls: Uint8Array, area: Uint8Array, w: number, h: number, size: number): boolean {
  let lifted = false;
  const seen = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    if (!area[p]) continue;
    for (const from of [p - 1, p + 1, p - w, p + w]) {
      if (!walls[from] || seen[from]) continue;
      const piece = pieceAt(walls, seen, w, h, from);
      if (across(piece) > size) continue;
      for (const q of piece.pixels) walls[q] = 0;
      lifted = true;
    }
  }
  return lifted;
}

/** The outer edge of a filled shape, corner by corner along the pixels' sides. */
function trace(mask: Uint8Array, w: number, h: number): Point[] {
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
  const first = mask.indexOf(1);
  if (first < 0) return [];
  const start = { x: first % w, y: Math.floor(first / w) };
  const out: Point[] = [];
  let { x, y } = start;
  // Clockwise with the shape on the right: right, down, left, up.
  let dir = 0;
  const STEP = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
  const right = [(px: number, py: number) => on(px, py), (px: number, py: number) => on(px - 1, py), (px: number, py: number) => on(px - 1, py - 1), (px: number, py: number) => on(px, py - 1)];
  const left = [right[3]!, right[0]!, right[1]!, right[2]!];
  for (let n = 0; n < 4 * w * h; n++) {
    out.push({ x, y });
    x += STEP[dir]![0];
    y += STEP[dir]![1];
    if (x === start.x && y === start.y) break;
    if (left[dir]!(x, y)) dir = (dir + 3) % 4;
    else if (!right[dir]!(x, y)) dir = (dir + 1) % 4;
  }
  return out;
}

const off = (p: Point, a: Point, b: Point) => {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return len ? Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / len : Math.hypot(p.x - a.x, p.y - a.y);
};

/** Fewer points along the same line, none further than `slack` from it (Douglas-Peucker). */
function simplify(points: Point[], slack: number): Point[] {
  const far = (from: number) => points.reduce((best, p, i) => (Math.hypot(p.x - points[from]!.x, p.y - points[from]!.y) > Math.hypot(points[best]!.x - points[from]!.x, points[best]!.y - points[from]!.y) ? i : best), from);
  const [a, b] = [far(0), far(far(0))].sort((p, q) => p - q) as [number, number];
  const ring = [...points.slice(a), ...points.slice(0, a)];
  const part = (from: number, to: number): Point[] => {
    const end = ring[to % ring.length]!;
    let [worst, at] = [slack, -1];
    for (let i = from + 1; i < to; i++) {
      const d = off(ring[i]!, ring[from]!, end);
      if (d > worst) [worst, at] = [d, i];
    }
    return at < 0 ? [ring[from]!] : [...part(from, at), ...part(at, to)];
  };
  return [...part(0, b - a), ...part(b - a, ring.length)];
}

/** A side that leans because of a jamb or a niche too shallow to be a corner goes back to where most of its wall is. One that leans all along stays. */
function straight(pts: Point[], edge: readonly Point[], lean: number): Point[] {
  const at = new Map(edge.map((p, i) => [p, i]));
  const out = pts.map((p) => ({ ...p }));
  pts.forEach((a, n) => {
    const b = pts[(n + 1) % pts.length]!;
    for (const [on, off] of [["x", "y"], ["y", "x"]] as const) {
      const leans = Math.abs(a[off] - b[off]);
      if (!leans || leans > lean || Math.abs(a[on] - b[on]) < 4 * leans) continue;
      const [from, to] = [at.get(a)!, at.get(b)!];
      const between = Array.from({ length: ((to - from + edge.length) % edge.length) + 1 }, (_, i) => edge[(from + i) % edge.length]![off]).sort((p, q) => p - q);
      const most = between[Math.floor(between.length / 2)]!;
      if (between.filter((v) => Math.abs(v - most) <= 1.5).length < between.length / 2) continue;
      out[n]![off] = out[(n + 1) % pts.length]![off] = most;
    }
  });
  return out;
}

function square(pts: Point[], level: number): Point[] {
  const out = pts.map((p) => ({ ...p }));
  for (let i = 0; i < out.length; i++) {
    const [a, b] = [out[i]!, out[(i + 1) % out.length]!];
    if (Math.abs(a.y - b.y) <= level && Math.abs(a.x - b.x) > 4 * Math.abs(a.y - b.y)) a.y = b.y = (a.y + b.y) / 2;
    else if (Math.abs(a.x - b.x) <= level && Math.abs(a.y - b.y) > 4 * Math.abs(a.x - b.x)) a.x = b.x = (a.x + b.x) / 2;
  }
  return out.filter((p, i) => off(p, out[(i + out.length - 1) % out.length]!, out[(i + 1) % out.length]!) > level / 2);
}
