import type { Point } from "./model";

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
/** The widest opening a wall's line is carried across: a double door. */
const OPENING_MM = 1900;
/** Lines that stand on their own and are smaller than this across are furniture, however long. */
const FURNITURE_MM = 6000;
/** Nothing smaller is a room. */
const ROOM_M2 = 1.5;
/** Lines closer together than this are one wall. */
const SLIT_MM = 120;
const DIRECTIONS = 60;
/** What counts as drawn: strong lines first, so a tinted floor isn't taken for a wall, then fainter ones. */
const DARK = [170, 225, 246];

/** The room around `at`, as corners in the picture's pixels, or null when no walls close around it. */
export function outlineRoom(picture: PlanPicture, mmPerPx: number, at: Point): Point[] | null {
  const { width: w, height: h } = picture;
  const [sx, sy] = [Math.floor(at.x), Math.floor(at.y)];
  if (sx < 0 || sy < 0 || sx >= w || sy >= h || !(mmPerPx > 0)) return null;
  for (const dark of DARK) {
    const walls = wallLines(picture, dark, WALL_MM / mmPerPx, OPENING_MM / mmPerPx);
    // Without the furniture first. If the room then runs out of the picture, some of it was wall after all.
    for (const from of [withoutFurniture(walls, w, h, FURNITURE_MM / mmPerPx, sx, sy), walls]) {
      // A click on a table lands inside its outline: lift what is around it out and look again.
      for (let tries = 0; tries < 6; tries++) {
        const room = flood(from, w, h, sx, sy);
        if (!room) break;
        if (room.count * mmPerPx * mmPerPx >= ROOM_M2 * 1e6) return corners(room.mask, w, h, mmPerPx);
        if (!liftAround(from, room.mask, w, h, FURNITURE_MM / mmPerPx)) break;
      }
    }
  }
  return null;
}

function corners(room: Uint8Array, w: number, h: number, mmPerPx: number): Point[] | null {
  // Close the slits an open door or a line of furniture cuts into the room.
  const solid = close(room, w, h, Math.max(1, Math.round(SLIT_MM / mmPerPx / 2)));
  const edge = trace(solid, w, h);
  if (edge.length < 4) return null;
  const found = square(simplify(edge, Math.max(1.5, 80 / mmPerPx)), 60 / mmPerPx);
  return found.length >= 3 ? found : null;
}

/** Everything long and straight, in the directions the walls run, with openings between two lengths of the same line closed. */
function wallLines({ width: w, height: h, light }: PlanPicture, darkest: number, long: number, opening: number): Uint8Array {
  // A pixel of slack either side, for lines that aren't quite straight.
  const near = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (light[y * w + x]! < darkest) for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) near[v * w + u] = 1;
  const out = new Uint8Array(w * h);
  /** Go over every line in one direction, a pixel at a time along its longer way. Returns how much of it is wall. */
  const sweep = (k: number, draw: boolean): number => {
    const angle = (k * Math.PI) / DIRECTIONS;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const flat = Math.abs(cos) >= Math.abs(sin);
    const slope = flat ? sin / cos : cos / sin;
    const [along, across] = flat ? [w, h] : [h, w];
    const step = Math.hypot(1, slope);
    const [min, gap] = [long / step, opening / step];
    let total = 0;
    const cell = (c: number, i: number) => {
      const j = Math.round(c + slope * i);
      return flat ? j * w + i : i * w + j;
    };
    for (let c = Math.floor(Math.min(0, -slope * along)); c <= Math.ceil(Math.max(across, across - slope * along)); c++) {
      // Where this line is on the picture.
      const ends = slope ? [(-0.5 - c) / slope, (across - 0.5 - c) / slope].sort((a, b) => a - b) : c >= 0 && c < across ? [0, along] : [0, -1];
      const [from, to] = [Math.max(0, Math.ceil(ends[0]! + 0.001)), Math.min(along, Math.floor(ends[1]! - 0.001) + 1)];
      let start = -1;
      let last = -1;
      for (let i = from; i <= to; i++) {
        if (i < to && near[cell(c, i)]) {
          if (start < 0) start = i;
          continue;
        }
        if (start < 0) continue;
        if (i - start >= min) {
          total += (i - start) * step;
          if (draw) for (let j = last >= 0 && start - last <= gap ? last : start; j < i; j++) out[cell(c, j)] = 1;
          last = i;
        }
        start = -1;
      }
    }
    return total;
  };
  // A thick wall also holds slanted lines: only the directions that stand out are walls.
  const totals = Array.from({ length: DIRECTIONS }, (_, k) => sweep(k, false));
  const top = Math.max(...totals);
  totals.forEach((t, k) => {
    const beside = [-3, -2, -1, 1, 2, 3].map((d) => totals[(k + d + DIRECTIONS) % DIRECTIONS]!);
    if (t > 0 && t >= top * 0.04 && beside.every((b) => b <= t)) sweep(k, true);
  });
  return out;
}

/** The empty space around a point; null when it runs off the picture. */
function flood(walls: Uint8Array, w: number, h: number, sx: number, sy: number): { mask: Uint8Array; count: number } | null {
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
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) return null;
    for (const q of [p - 1, p + 1, p - w, p + w]) if (!mask[q] && !walls[q]) (mask[q] = 1), stack.push(q);
  }
  return { mask, count };
}

interface Piece {
  pixels: number[];
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** All the lines that join up with one pixel. */
function pieceAt(walls: Uint8Array, seen: Uint8Array, w: number, h: number, from: number): Piece {
  const piece: Piece = { pixels: [from], x0: w, y0: h, x1: 0, y1: 0 };
  seen[from] = 1;
  for (let i = 0; i < piece.pixels.length; i++) {
    const x = piece.pixels[i]! % w;
    const y = (piece.pixels[i]! - x) / w;
    piece.x0 = Math.min(piece.x0, x);
    piece.y0 = Math.min(piece.y0, y);
    piece.x1 = Math.max(piece.x1, x);
    piece.y1 = Math.max(piece.y1, y);
    for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++)
      for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) {
        const q = v * w + u;
        if (walls[q] && !seen[q]) (seen[q] = 1), piece.pixels.push(q);
      }
  }
  return piece;
}
const across = (p: Piece) => Math.max(p.x1 - p.x0, p.y1 - p.y0);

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

/** Grow then shrink by `r`, so gaps up to twice that fill in. */
function close(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const spread = (src: Uint8Array, on: 0 | 1) => {
    let cur = src;
    for (const [n, m, at] of [[h, w, (a: number, b: number) => a * w + b], [w, h, (a: number, b: number) => b * w + a]] as const) {
      const next = new Uint8Array(cur);
      for (let a = 0; a < n; a++) {
        let until = -1;
        for (let b = 0; b < m; b++) (cur[at(a, b)] === on && (until = b + r), b <= until && (next[at(a, b)] = on));
        until = m;
        for (let b = m - 1; b >= 0; b--) (cur[at(a, b)] === on && (until = b - r), b >= until && (next[at(a, b)] = on));
      }
      cur = next;
    }
    return cur;
  };
  return spread(spread(mask, 1), 0);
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

function square(pts: Point[], level: number): Point[] {
  const out = pts.map((p) => ({ ...p }));
  for (let i = 0; i < out.length; i++) {
    const [a, b] = [out[i]!, out[(i + 1) % out.length]!];
    if (Math.abs(a.y - b.y) <= level && Math.abs(a.x - b.x) > 4 * Math.abs(a.y - b.y)) a.y = b.y = (a.y + b.y) / 2;
    else if (Math.abs(a.x - b.x) <= level && Math.abs(a.y - b.y) > 4 * Math.abs(a.x - b.x)) a.x = b.x = (a.x + b.x) / 2;
  }
  return out.filter((p, i) => off(p, out[(i + out.length - 1) % out.length]!, out[(i + 1) % out.length]!) > level / 2);
}
