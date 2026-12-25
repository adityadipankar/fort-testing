import type { PlanPicture } from "./planOutline";
import { across, close, drawnNear, isSquareTo, linesAlong, open, pieceAt, waysDrawn, type Piece, type Ways } from "./planLines";

/**
 * Only the walls of a plan (Aditya, 2026-12-25): "not really following the
 * thick wall. If there is even a line drawn through the room, it's considering
 * that to be a wall." A wall is a solid band, or two lines that run close
 * together. How thick, the drawing tells itself: most of what runs side by side
 * in it is its walls. A line on its own is none, whatever its length.
 */

/** A line shorter than this isn't a wall's face. */
const FACE_MM = 200;
/** In directions other than the building's own two, only what is this long. */
const SLANTED_MM = 700;
/** How much of a face has to be there, for a scan's gaps. */
const UNBROKEN = 0.85;
/** The thinnest and thickest a wall can be. */
const [THIN_MM, THICK_MM] = [60, 450];
/** How far apart a wall's hatching can be, and how thick what that fills has to be. */
const [HATCH_MM, FILLED_MM] = [50, 60];
/** Something solid up to this wide is a column in the wall. */
const COLUMN_MM = 1000;
/** Against the thickness most walls have: a partition and an outer wall. */
const [THINNER, THICKER] = [0.4, 2.1];
/** This near the picture's edge, a line is the face of a wall the crop went through. */
const CUT = 1.3;
/** What stands alone and is smaller than this isn't a wall, unless it is the pier between two openings, each up to `OPENING_MM` wide. */
const PIER_MM = 1500;
/** A piece whose inside is dark in between these parts is drawn with letters or symbols, not as a wall: the inside of a wall is all dark (solid, or hatched and filled) or all clear (two lines). */
const WORDS: [number, number] = [0.12, 0.7];
/** How far in from a piece's edge its inside begins, past the lines' slack. */
const EDGE_PX = 3;
const OPENING_MM = 1900;
/** Four lines or more this evenly apart are stairs, tiles or a deck, unless they are as near as a window's panes, against the walls' thickness. */
const EVEN = 0.2;
const PANES = 0.7;

interface Band {
  /** Its two edges, as lines of the direction it runs in, and how thick that makes it. */
  a: number;
  b: number;
  thick: number;
  /** It is among lines evenly apart, this far. */
  even?: number;
  /** Filled in, or hatched: a wall however thick. */
  solid?: boolean;
}

/** What one place along a direction goes through: bands, and the first and last line. */
interface Place {
  bands: Band[];
  first: number;
  last: number;
}

/** The walls alone, filled in, and the directions they run in, or null when nothing on the picture is one. */
export function wallsAlone({ width: w, height: h, light }: PlanPicture, darkest: number, mmPerPx: number): { walls: Uint8Array; ways: Ways } | null {
  const drawn = light.slice();
  // A hatched wall is as good as a filled one.
  const dark = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) if (light[p]! < darkest) dark[p] = 1;
  const filled = hatched(dark, open(close(dark, w, h, Math.max(1, Math.round(HATCH_MM / 2 / mmPerPx))), w, h, Math.max(2, Math.round(FILLED_MM / 2 / mmPerPx))), w, h, THICK_MM / mmPerPx);
  for (let p = 0; p < w * h; p++) if (filled[p]) drawn[p] = 0;
  const near = drawnNear(drawn, w, h, darkest);
  const isDark = (p: number) => drawn[p]! < darkest;
  const all = waysDrawn(near, w, h, SLANTED_MM / mmPerPx);
  const { ways, main } = all;
  // Lines are three pixels wide by now, so nearer than that two of them are one.
  const thin = Math.max(4, THIN_MM / mmPerPx);
  const [thick, column] = [THICK_MM / mmPerPx, COLUMN_MM / mmPerPx];

  // How much of the drawing is that thick, a pixel at a time.
  const often = new Float64Array(Math.ceil(thick) + 2);
  const found = ways.map((k) => {
    const lines = linesAlong(near, w, h, k);
    const faces = new Uint8Array(w * h);
    lines.runs((isSquareTo(main, k) ? FACE_MM : SLANTED_MM) / mmPerPx, (r) => {
      // A row of letters looks like one too, but for the breaks in it.
      let on = 0;
      for (let i = r.start; i < r.stop; i++) if (isDark(lines.cell(r.c, i)) || isDark(lines.cell(r.c - 1, i)) || isDark(lines.cell(r.c + 1, i))) on++;
      if (on < (r.stop - r.start) * UNBROKEN) return;
      for (let i = r.start; i < r.stop; i++) faces[lines.cell(r.c, i)] = 1;
    });
    const bands: Place[] = [];
    for (let i = 0; i < lines.along; i++) {
      const at = bandsAt(lines, faces, i, thin, thick, column);
      bands.push(at);
      for (const { thick: t, even } of at.bands) if (t <= thick && !even) often[Math.round(t)]! += lines.step;
    }
    return { k, lines, bands };
  });
  let usual = 0;
  let most = 0;
  for (let t = 0; t < often.length; t++) {
    const around = (often[t - 1] ?? 0) + often[t]! + (often[t + 1] ?? 0);
    if (around > most) [usual, most] = [t, around];
  }
  if (!usual) return null;

  const walls = new Uint8Array(w * h);
  for (const { k, lines, bands } of found) {
    const own = new Uint8Array(w * h);
    bands.forEach((at, i) => {
      const fill = (a: number, b: number) => {
        for (let c = a; c <= b; c++) own[lines.cell(c, i)] = 1;
      };
      for (const { a, b, thick: t, even, solid } of at.bands) if (solid || ((!even || even < usual * PANES) && t >= usual * THINNER && t <= usual * THICKER)) fill(a, b);
      const [first, last] = lines.crossing(i);
      if (at.first - first <= usual * CUT * lines.step) fill(first, at.first);
      if (last - at.last <= usual * CUT * lines.step) fill(at.last, last);
    });
    // Two lines have to run side by side for a while.
    linesAlong(own, w, h, k).runs(FACE_MM / mmPerPx, (r) => {
      // Without the pixel of slack at its ends, unless the picture ends there.
      const [start, stop] = [r.start > r.from ? r.start + 1 : r.start, r.stop < r.to ? r.stop - 1 : r.stop];
      for (let i = start; i < stop; i++) walls[lines.cell(r.c, i)] = 1;
    });
  }
  fillCorners(walls, near, isDark, w, h, usual * THICKER);
  return { walls: withoutLetters(walls, isDark, w, h, usual, mmPerPx), ways: all };
}

/** Every band at one place along a direction. */
function bandsAt(lines: ReturnType<typeof linesAlong>, faces: Uint8Array, i: number, thin: number, thick: number, column: number): Place {
  const { cell, crossing, step } = lines;
  const drawn: [number, number][] = [];
  const [first, last] = crossing(i);
  for (let c = first, from = -1; c <= last + 1; c++) {
    const on = c <= last && faces[cell(c, i)] === 1;
    if (on && from < 0) from = c;
    // Without the pixel of slack.
    if (!on && from >= 0) drawn.push([from + 1, c - 2]), (from = -1);
  }
  const middle = ([a, b]: [number, number]) => (a + b) / 2;
  const gap = (n: number) => (middle(drawn[n + 1]!) - middle(drawn[n]!)) / step;
  // Lines evenly apart, by the run of them.
  const even = drawn.map(() => 0);
  for (let n = 0; n + 1 < drawn.length; ) {
    let m = n + 1;
    while (m + 1 < drawn.length && Math.abs(gap(m) - gap(n)) <= EVEN * gap(n)) m++;
    if (m - n >= 3 && gap(n) >= thin) for (let e = n; e <= m; e++) even[e] = gap(n);
    n = m;
  }
  const out: Band[] = [];
  drawn.forEach(([a, b], n) => {
    const own = (b - a + 1) / step;
    if (own >= thin) return void (own <= column && out.push({ a, b, thick: own, solid: true }));
    for (let m = n + 1; m < drawn.length; m++) {
      const [c, d] = drawn[m]!;
      const t = (d - a + 1) / step;
      if (t > thick) break;
      if ((d - c + 1) / step < thin && t >= thin) out.push({ a, b: d, thick: t, even: Math.max(even[n]!, even[m]!) });
    }
  });
  return { bands: out, first: drawn[0]?.[1] ?? Infinity, last: drawn.at(-1)?.[0] ?? -Infinity };
}

/** Where two walls meet, neither has both its faces. What walls mostly go round, up to `size` across, is wall too. */
function fillCorners(walls: Uint8Array, near: Uint8Array, isDark: (p: number) => boolean, w: number, h: number, size: number): void {
  const seen = new Uint8Array(w * h);
  const most = size * size;
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || walls[s] || near[s]) continue;
    const spot = [s];
    seen[s] = 1;
    let [x0, x1, y0, y1] = [w, 0, h, 0];
    for (let n = 0; n < spot.length; n++) {
      const p = spot[n]!;
      const x = p % w;
      const y = (p - x) / w;
      [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
      if (x > 0 && !seen[p - 1] && !walls[p - 1] && !near[p - 1]) (seen[p - 1] = 1), spot.push(p - 1);
      if (x < w - 1 && !seen[p + 1] && !walls[p + 1] && !near[p + 1]) (seen[p + 1] = 1), spot.push(p + 1);
      if (y > 0 && !seen[p - w] && !walls[p - w] && !near[p - w]) (seen[p - w] = 1), spot.push(p - w);
      if (y < h - 1 && !seen[p + w] && !walls[p + w] && !near[p + w]) (seen[p + w] = 1), spot.push(p + w);
    }
    if (spot.length > most || x1 - x0 > size || y1 - y0 > size || x0 < 4 || y0 < 4 || x1 > w - 5 || y1 > h - 5) continue;
    // A few pixels out, past the lines around it.
    let [on, all] = [0, 0];
    for (let x = x0; x <= x1; x++) for (const y of [y0 - 4, y1 + 4]) all++, (on += walls[y * w + x]!);
    for (let y = y0; y <= y1; y++) for (const x of [x0 - 4, x1 + 4]) all++, (on += walls[y * w + x]!);
    if (on < all * 0.3) continue;
    for (let y = y0 - 3; y <= y1 + 3; y++) for (let x = x0 - 3; x <= x1 + 3; x++) if (isDark(y * w + x) || seen[y * w + x]) walls[y * w + x] = 1;
  }
}

/** Big letters and symbols have lines side by side as well. A pier is as thick as the walls and in line with one on both sides. */
function withoutLetters(walls: Uint8Array, isDark: (p: number) => boolean, w: number, h: number, usual: number, mmPerPx: number): Uint8Array {
  const seen = new Uint8Array(w * h);
  const [small, opening] = [PIER_MM / mmPerPx, OPENING_MM / mmPerPx];
  const loose: { pixels: number[]; x0: number; y0: number; x1: number; y1: number }[] = [];
  const rest = walls.slice();
  for (let p = 0; p < w * h; p++) {
    if (!walls[p] || seen[p]) continue;
    const piece = pieceAt(walls, seen, w, h, p);
    // One at the picture's edge goes on past it.
    const inside = piece.x0 > 0 && piece.y0 > 0 && piece.x1 < w - 1 && piece.y1 < h - 1;
    if (inside && across(piece) <= small) loose.push(piece);
    // A wall is drawn solid, or as two lines with nothing between them; a room's name, however long, is partly dark all through (Aditya, 2026-12-25: a line of letters is no wall).
    else if (inside && isWords(piece, isDark, w, h)) for (const q of piece.pixels) rest[q] = 0;
  }
  for (const { pixels } of loose) for (const p of pixels) rest[p] = 0;
  // Whether a wall goes on from there, rather than across.
  const inLine = (x: number, y: number, dx: number, dy: number) => {
    const n = Math.round(usual * 2.5);
    const [u, v] = [x + dx * n, y + dy * n];
    const at = (a: number, b: number) => a >= 0 && b >= 0 && a < w && b < h && rest[b * w + a] === 1;
    const side = Math.round(usual * 1.5);
    return at(u, v) && !at(u + dy * side, v + dx * side) && !at(u - dy * side, v - dx * side);
  };
  const out = rest.slice();
  for (const { pixels, x0, y0, x1, y1 } of loose) {
    const [wide, high] = [x1 - x0 + 1, y1 - y0 + 1];
    const deep = Math.min(wide, high);
    if (deep < usual * 0.6 || deep > usual * 1.6 || pixels.length < wide * high * 0.8) continue;
    const meets = (dx: number, dy: number) => {
      const [x, y] = [dx > 0 ? x1 : dx < 0 ? x0 : Math.round((x0 + x1) / 2), dy > 0 ? y1 : dy < 0 ? y0 : Math.round((y0 + y1) / 2)];
      for (let n = 1; n <= opening; n++) {
        const [u, v] = [x + dx * n, y + dy * n];
        if (u < 0 || v < 0 || u >= w || v >= h) return 0;
        if (rest[v * w + u]) return inLine(u, v, dx, dy) ? 2 : 1;
      }
      return 0;
    };
    const between = (a: number, b: number) => a > 0 && b > 0 && a + b > 2;
    if (between(meets(1, 0), meets(-1, 0)) || between(meets(0, 1), meets(0, -1))) for (const p of pixels) out[p] = 1;
  }
  return out;
}

/** Whether a piece is a row of letters or symbols, by how much of its inside, away from its edges, is drawn. */
function isWords({ pixels, x0, y0, x1, y1 }: Piece, isDark: (p: number) => boolean, w: number, _h: number): boolean {
  const [wide, high] = [x1 - x0 + 1, y1 - y0 + 1];
  const on = new Uint8Array(wide * high);
  for (const p of pixels) on[(Math.floor(p / w) - y0) * wide + (p % w) - x0] = 1;
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < wide && y < high && on[y * wide + x] === 1;
  let inside = 0;
  let dark = 0;
  for (const p of pixels) {
    const [x, y] = [(p % w) - x0, Math.floor(p / w) - y0];
    let deep = true;
    for (let dy = -EDGE_PX; dy <= EDGE_PX && deep; dy++) for (let dx = -EDGE_PX; dx <= EDGE_PX && deep; dx++) deep = at(x + dx, y + dy);
    if (!deep) continue;
    inside++;
    if (isDark(p)) dark++;
  }
  if (inside < pixels.length / 4) return false;
  const part = dark / inside;
  return part > WORDS[0] && part < WORDS[1];
}

/** Of the filled pieces, those that are hatched walls: bands up to `thick` across, drawn mostly with slanted lines. Letters and symbols are drawn with level and plumb ones, and a hatched floor is no band. */
function hatched(dark: Uint8Array, filled: Uint8Array, w: number, h: number, thick: number): Uint8Array {
  const out = new Uint8Array(w * h);
  const seen = new Uint8Array(w * h);
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && dark[y * w + x] === 1;
  // How far a drawn line runs through a pixel each way.
  const run = (x: number, y: number, dx: number, dy: number) => {
    let n = 1;
    for (let k = 1; k <= 4 && on(x + dx * k, y + dy * k); k++) n++;
    for (let k = 1; k <= 4 && on(x - dx * k, y - dy * k); k++) n++;
    return n;
  };
  for (let p = 0; p < w * h; p++) {
    if (!filled[p] || seen[p]) continue;
    const piece = pieceAt(filled, seen, w, h, p);
    if (piece.pixels.length > across(piece) * thick * 2.5) continue;
    let [slanted, square] = [0, 0];
    for (const q of piece.pixels) {
      if (!dark[q]) continue;
      const x = q % w;
      const y = (q - x) / w;
      if (Math.max(run(x, y, 1, 1), run(x, y, 1, -1)) >= 4) slanted++;
      if (Math.max(run(x, y, 1, 0), run(x, y, 0, 1)) >= 4) square++;
    }
    if (slanted > square) for (const q of piece.pixels) out[q] = 1;
  }
  return out;
}
