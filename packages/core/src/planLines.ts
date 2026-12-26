/**
 * The straight lines on a plan seen as a picture, looked for direction by
 * direction: what a room's outline and its walls are both told from.
 */

/** How many directions there are, half way round. */
export const DIRECTIONS = 60;

/** One length drawn without a break. */
export interface Run {
  /** Which line it is on, how far the picture goes along that, and where the run starts and stops. */
  c: number;
  from: number;
  to: number;
  start: number;
  stop: number;
}

/** What is darker than `darkest`, with a pixel of slack either side for lines that aren't quite straight. */
export function drawnNear(light: ArrayLike<number>, w: number, h: number, darkest: number): Uint8Array {
  const near = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (light[y * w + x]! < darkest) for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) near[v * w + u] = 1;
  return near;
}

/**
 * The lines in one direction. Each is gone over a pixel at a time along its
 * longer way: `cell(c, i)` is the pixel at place `i` of line `c`, `step` how
 * far apart two places are, and `runs` its drawn lengths of at least `least`.
 */
export function linesAlong(near: Uint8Array, w: number, h: number, k: number) {
  const angle = (k * Math.PI) / DIRECTIONS;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const flat = Math.abs(cos) >= Math.abs(sin);
  const slope = flat ? sin / cos : cos / sin;
  const step = Math.hypot(1, slope);
  const [along, across] = flat ? [w, h] : [h, w];
  const [first, last] = [Math.floor(Math.min(0, -slope * along)), Math.ceil(Math.max(across, across - slope * along))];
  const cell = (c: number, i: number) => {
    const j = Math.round(c + slope * i);
    return flat ? j * w + i : i * w + j;
  };
  const runs = (least: number, each: (run: Run) => void, skip = 1) => {
    for (let c = first; c <= last; c += skip) {
      // Where this line is on the picture.
      const ends = slope ? [(-0.5 - c) / slope, (across - 0.5 - c) / slope].sort((a, b) => a - b) : c >= 0 && c < across ? [0, along] : [0, -1];
      const [from, to] = [Math.max(0, Math.ceil(ends[0]! + 0.001)), Math.min(along, Math.floor(ends[1]! - 0.001) + 1)];
      let start = -1;
      for (let i = from; i <= to; i++) {
        if (i < to && near[cell(c, i)]) {
          if (start < 0) start = i;
          continue;
        }
        if (start >= 0 && i - start >= least / step) each({ c, from, to, start, stop: i });
        start = -1;
      }
    }
  };
  /** The lines that cross place `i`, first and last. */
  const crossing = (i: number): [number, number] => [Math.max(first, Math.ceil(-0.499 - slope * i)), Math.min(last, Math.floor(across - 0.501 - slope * i))];
  return { along, step, cell, runs, crossing };
}

/** The directions the walls run in, and the building's own of them. */
export type Ways = ReturnType<typeof waysDrawn>;

/** The directions most of what is long runs in. A thick wall also holds slanted lines: only those that stand out are its own. `main` is the one with the most, or -1. */
export function waysDrawn(near: Uint8Array, w: number, h: number, longest: number): { ways: number[]; main: number } {
  const totals = Array.from({ length: DIRECTIONS }, (_, k) => {
    let total = 0;
    const { runs, step } = linesAlong(near, w, h, k);
    // Every line is three pixels wide by now, so one in three finds them all.
    runs(longest, (r) => (total += (r.stop - r.start) * step), 3);
    return total;
  });
  const top = Math.max(...totals);
  const ways = totals.flatMap((t, k) => {
    const beside = [-3, -2, -1, 1, 2, 3].map((d) => totals[(k + d + DIRECTIONS) % DIRECTIONS]!);
    return t > 0 && t >= top * 0.04 && beside.every((b) => b <= t) ? [k] : [];
  });
  return { ways, main: top > 0 ? totals.indexOf(top) : -1 };
}

/** Whether a direction is one of the building's own two. */
export const isSquareTo = (main: number, k: number) => [0, DIRECTIONS / 2].some((turn) => k === (main + turn) % DIRECTIONS);

/** Lines that join up. */
export interface Piece {
  pixels: number[];
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** All the lines that join up with one pixel. */
export function pieceAt(walls: Uint8Array, seen: Uint8Array, w: number, h: number, from: number): Piece {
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
export const across = (p: Piece) => Math.max(p.x1 - p.x0, p.y1 - p.y0);

/** Every pixel within `r` of one that is `on`, across and down, is that too. */
export function spread(src: Uint8Array, w: number, h: number, r: number, on: 0 | 1): Uint8Array {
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
}

/** Grow then shrink by `r`, so gaps up to twice that fill in. */
export const close = (mask: Uint8Array, w: number, h: number, r: number) => spread(spread(mask, w, h, r, 1), w, h, r, 0);
/** Shrink then grow by `r`, so what is up to twice that across goes. */
export const open = (mask: Uint8Array, w: number, h: number, r: number) => spread(spread(mask, w, h, r, 0), w, h, r, 1);
