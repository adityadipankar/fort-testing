import { pointInPolygon, quarterCircle, type PlanArc, type PlanLine, type Point } from "@signal/core";
import { CAD_LINE, type Crop } from "./crop";

/**
 * A page's own lines, one by one, so what isn't needed can be deleted before
 * the rest goes on a sheet (Aditya, 2026-12-24). It reads the SVG that
 * planSvg.ts writes, where shapes that look alike share a path, and writes the
 * ones that are kept the same way.
 */

/** Left, top, right, bottom, in the file's steps. */
type Box = [number, number, number, number];
interface Shape {
  /** Its attributes. Null for one that is kept as it is written: a picture, or words in a stand-in font. */
  style: string | null;
  /** Its path, or all of it when it has no style. */
  d: string;
  /** Clips around it, from the outside in. */
  wrap: string;
  box: Box;
  /** Shapes that look alike have the same. */
  look: string;
  /** How wide its line is; 0 for a shape that is only filled. */
  line: number;
  /** Words: pressed anywhere in their box, as nobody aims for a letter's edge. */
  words: boolean;
  /** All of its path is one thing, such as words or a hatch. */
  whole?: boolean;
  /** The layer it is on, in a CAD drawing. */
  layer?: string;
  /** Shapes with the same one are picked together: a door, a chair, a dimension. */
  group?: string;
  /** Which of its group's pieces it is, counted from the first. */
  nth?: number;
}
export interface PlanShapes {
  width: number;
  height: number;
  /** Steps to a page unit. */
  steps: number;
  open: string;
  defs: string;
  shapes: Shape[];
}

const NO_GROUPS: ReadonlySet<string> = new Set();
const EMPTY: Box = [Infinity, Infinity, -Infinity, -Infinity];
const meet = (a: Box, b: Box): Box => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
const join = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

/** A path's shapes: each starts at a point of its own. Lines without a fill come apart further, since many a drawing puts a whole layer in one. */
export function splitPath(path: string, apart: boolean): { d: string; box: Box }[] {
  const out: { d: string; box: Box }[] = [];
  let [x, y, sx, sy] = [0, 0, 0, 0];
  let now: { d: string; box: Box } | null = null;
  for (const [all, op, rest] of path.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    if (op === "z") {
      if (now) now.d += "z";
      [x, y] = [sx, sy];
      continue;
    }
    const n = (rest!.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (op === "M" || op === "m") {
      [x, y] = op === "M" ? [n[0]!, n[1]!] : [x + n[0]!, y + n[1]!];
      [sx, sy] = [x, y];
      if (op === "M" || apart || !now) out.push((now = { d: `M${x} ${y}`, box: [x, y, x, y] }));
      else (now.d += all, (now.box = join(now.box, [x, y, x, y])));
      continue;
    }
    if (!now) continue;
    now.d += all;
    for (let i = 0; i + 1 < n.length; i += 2) now.box = join(now.box, [x + n[i]!, y + n[i + 1]!, x + n[i]!, y + n[i + 1]!]);
    [x, y] = [x + n[n.length - 2]!, y + n[n.length - 1]!];
  }
  // A move with nothing after it draws nothing.
  return out.filter((s) => /[^M\d .-]/.test(s.d));
}

const attrsOf = (el: Element, not: string[]) =>
  [...el.attributes]
    .filter((a) => !not.includes(a.name))
    .map((a) => `${a.name}="${a.value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}"`)
    .join(" ");

/** What else a CAD drawing says about a shape (cadSvg.ts). */
const partOf = (el: Element) => ({ layer: el.getAttribute("data-l") ?? undefined, group: el.getAttribute("data-g") ?? undefined });
/** Blocks look like the others of their name. */
const lookOf = (el: Element, look: string) => (el.hasAttribute("data-b") ? `block ${el.getAttribute("data-b")}` : el.hasAttribute("data-l") ? `${look} ${el.getAttribute("data-l")}` : look);

/** Null when the file isn't lines Rigg wrote. */
export function readPlanShapes(svg: string): PlanShapes | null {
  const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  const [, , w, h] = (root.getAttribute("viewBox") ?? "").split(" ").map(Number);
  const width = Number(root.getAttribute("width"));
  if (root.nodeName !== "svg" || !w || !h || !width) return null;
  const write = new XMLSerializer();
  const bare = (el: Element) => write.serializeToString(el).replace(/ xmlns="[^"]*"/, "");
  const defs = root.querySelector("defs");
  /** Clips that are a box, which is what most are. */
  const clips = new Map<string, Box>();
  for (const c of defs?.children ?? []) {
    const m = /^M(-?\d+) (-?\d+)H(-?\d+)V(-?\d+)H-?\d+z$/.exec(c.firstElementChild?.getAttribute("d") ?? "");
    if (m) clips.set(`url(#${c.id})`, m.slice(1).map(Number) as Box);
  }
  const page: Box = [0, 0, w, h];
  // The width of lines that don't say their own.
  const thin = Number(root.getAttribute("stroke-width"));
  const shapes: Shape[] = [];
  const walk = (parent: Element, wrap: string, seen: Box) => {
    for (const el of parent.children) {
      if (el === defs) continue;
      const clip = el.getAttribute("clip-path");
      const inside = (clip && clips.has(clip) && meet(seen, clips.get(clip)!)) || seen;
      if (el.nodeName === "g") {
        walk(el, `${wrap}<g ${attrsOf(el, [])}>`, inside);
        continue;
      }
      if (el.nodeName !== "path") {
        const m = (/matrix\(([^)]*)\)/.exec(el.getAttribute("transform") ?? "")?.[1] ?? "1 0 0 1 0 0").split(" ").map(Number);
        const words = el.nodeName === "text";
        const size = Number(el.getAttribute("font-size"));
        const [iw, top, foot] = words ? [Number(el.getAttribute("textLength")), -size, size * 0.2] : [Number(el.getAttribute("width")), 0, Number(el.getAttribute("height"))];
        const box = [[0, top], [iw, top], [0, foot], [iw, foot]].reduce<Box>((b, [px, py]) => {
          const [x, y] = [m[0]! * px! + m[2]! * py! + m[4]!, m[1]! * px! + m[3]! * py! + m[5]!];
          return join(b, [x, y, x, y]);
        }, EMPTY);
        shapes.push({ style: null, d: bare(el), wrap, box: meet(box, inside), look: lookOf(el, words ? "words" : "picture"), line: 0, words: true, whole: true, ...partOf(el) });
        continue;
      }
      const style = attrsOf(el, ["d"]);
      const words = el.getAttribute("class") === "t";
      // Lines that belong together are still read one by one, to be ungrouped.
      const whole = words || (el.getAttribute("class") === "g" && !(el.hasAttribute("data-g") && el.getAttribute("fill") === "none"));
      const line = el.getAttribute("stroke") ? Number(el.getAttribute("stroke-width")) || thin : 0;
      const look = lookOf(el, words ? "words" : attrsOf(el, ["d", "clip-path", "data-g"]));
      const d = el.getAttribute("d") ?? "";
      const parts = whole ? splitPath(d, false).reduce<{ d: string; box: Box }[]>((one, p) => (one[0] ? [{ d: one[0].d + p.d, box: join(one[0].box, p.box) }] : [p]), []) : splitPath(d, el.getAttribute("fill") === "none");
      for (const p of parts) {
        const box = meet(p.box, inside);
        if (box[0] <= box[2] && box[1] <= box[3]) shapes.push({ style, d: p.d, wrap, box, look, line, words, whole, ...partOf(el) });
      }
    }
  };
  walk(root, "", page);
  const pieces = new Map<string, number>();
  for (const s of shapes)
    if (s.group !== undefined) {
      s.nth = pieces.get(s.group) ?? 0;
      pieces.set(s.group, s.nth + 1);
    }
  return { width, height: Number(root.getAttribute("height")), steps: w / width, open: `<svg ${attrsOf(root, ["xmlns"])} xmlns="http://www.w3.org/2000/svg">`, defs: defs ? bare(defs) : "", shapes };
}

/** The file again, without what was deleted. */
export function writePlanShapes({ open, defs, shapes }: PlanShapes, gone: ReadonlySet<number>): string {
  const out: string[] = [open, defs];
  const close = (s: Shape | null) => s && out.push(s.style === null ? "" : `"/>`, "</g>".repeat(s.wrap.split("<g").length - 1));
  let was: Shape | null = null;
  for (const [i, s] of shapes.entries()) {
    if (gone.has(i)) continue;
    // Words and hatches stay a path each, to be picked as one the next time.
    if (was && s.style !== null && !s.whole && was.style === s.style && was.wrap === s.wrap) {
      out.push(s.d);
      continue;
    }
    close(was);
    out.push(s.wrap, s.style === null ? s.d : `<path ${s.style} d="${s.d}`);
    was = s;
  }
  close(was);
  return out.join("") + "</svg>";
}

/** With lines as thin as they should be when only this much of the page is shown. Only CAD drawings leave that open. */
export const thinFor = (svg: string, crop: Crop, { steps }: PlanShapes): string =>
  svg.replace(/^(<svg [^>]*?stroke-width=")\d+(?:\.\d+)?"/, (_, start: string) => `${start}${Math.max(1, Math.round(Math.max(crop.width, crop.height) * CAD_LINE * steps))}"`);

/** A drawing's layers by name, with how many things each has, a door or a chair being one, and whether any of them show. */
export function layersOf({ shapes }: PlanShapes, gone: ReadonlySet<number>): { name: string; count: number; on: boolean }[] {
  const layers = new Map<string, { name: string; count: number; on: boolean }>();
  const counted = new Set<string>();
  for (const [i, { layer, group }] of shapes.entries()) {
    if (layer === undefined) continue;
    let l = layers.get(layer);
    if (!l) layers.set(layer, (l = { name: layer, count: 0, on: false }));
    const key = `${group} ${layer}`;
    if (group === undefined || !counted.has(key)) l.count++;
    if (group !== undefined) counted.add(key);
    if (!gone.has(i)) l.on = true;
  }
  return [...layers.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Whole words that a layer of furniture, writing or dimensions has in its name, however the office writes it: A-FURN, Dim @ 24, Cabinetry. */
const EXTRAS = /^(furn(iture|ishings?)?|cabinet(ry|s)?|case(work)?|millwork|appl(iances?)?|seat(s|ing)?|chairs?|desks?|tables?|te?xt|anno(tations?)?|notes?|labels?|tags?|m?leaders?|dim(s|ensions?)?)$/i;
const isExtra = (name: string) => name.split(/[^A-Za-z]+|(?<=[a-z])(?=[A-Z])/).some((w) => EXTRAS.test(w));

/** Whole words that a layer of walls has in its name: A-WALL-FULL, Walls, Partitions, or in the languages next door. */
const WALLS = /^(walls?|partitions?|murs?|muros?|muri|wand|wände|waende|parede?s?|paret[ei])$/i;
/** What is not on a layer of walls, or already gone. Null when no layer that shows says it has them. */
export function butWalls({ shapes }: PlanShapes, gone: ReadonlySet<number>): Set<number> | null {
  const isWall = (name: string) => name.split(/[^\p{L}]+|(?<=\p{Ll})(?=\p{Lu})/u).some((w) => WALLS.test(w));
  const not = new Set(shapes.flatMap((s, i) => (gone.has(i) || s.layer === undefined || !isWall(s.layer) ? [i] : [])));
  return not.size < shapes.length ? not : null;
}

/** What starts switched off in a drawing with layers (Aditya, 2026-12-24): its furniture, text and dimensions, going by their names. */
export function extrasOf({ shapes }: PlanShapes): Set<number> {
  const off = new Set(shapes.flatMap((s, i) => (s.layer !== undefined && isExtra(s.layer) ? [i] : [])));
  // A drawing that is nothing but these is shown as it is.
  return off.size < shapes.length ? off : new Set();
}

/** What starts switched off in a newer file of a drawing: the layers that were off in the old one, and of those it didn't have, the usual ones. */
export function offLike(lines: PlanShapes, whole: PlanShapes, kept: PlanShapes): Set<number> {
  const names = (l: PlanShapes) => new Set(l.shapes.map((s) => s.layer));
  const [had, shown] = [names(whole), names(kept)];
  const usual = extrasOf(lines);
  const off = new Set(lines.shapes.flatMap((s, i) => ((s.layer !== undefined && had.has(s.layer) ? !shown.has(s.layer) : usual.has(i)) ? [i] : [])));
  return off.size < lines.shapes.length ? off : usual;
}

/** What is gone from the whole page in the part of it that was kept. Null when that isn't a part of this page. */
export function goneFrom(whole: PlanShapes, kept: PlanShapes): Set<number> | null {
  const same = (s: Shape) => `${s.layer}|${s.wrap}|${s.style}|${s.d}`;
  const left = new Map<string, number>();
  for (const s of kept.shapes) left.set(same(s), (left.get(same(s)) ?? 0) + 1);
  const gone = new Set<number>();
  for (const [i, s] of whole.shapes.entries()) {
    const n = left.get(same(s)) ?? 0;
    if (n) left.set(same(s), n - 1);
    else gone.add(i);
  }
  return whole.shapes.length - gone.size === kept.shapes.length ? gone : null;
}

/** These shapes with the rest of the things they are part of, except those taken apart. */
export function togetherWith({ shapes }: PlanShapes, gone: ReadonlySet<number>, these: readonly number[], apart: ReadonlySet<string> = NO_GROUPS): number[] {
  const groups = new Set(these.flatMap((i) => shapes[i]!.group ?? []).filter((g) => !apart.has(g)));
  if (!groups.size) return [...these];
  return shapes.flatMap((s, i) => (!gone.has(i) && s.group !== undefined && groups.has(s.group) ? [i] : [])).concat(these.filter((i) => !groups.has(shapes[i]!.group ?? "")));
}

/** The part of the page that what is left takes up, in page units. Null when nothing is. */
export function keptPart({ shapes, steps, width, height }: PlanShapes, gone: ReadonlySet<number>): Crop | null {
  const b = shapes.reduce((sum, s, i) => (gone.has(i) ? sum : join(sum, s.box)), EMPTY).map((v) => v / steps) as Box;
  if (b[0] > b[2]) return null;
  const pad = Math.max(width, height) * 0.01;
  const [x, y] = [Math.max(0, b[0] - pad), Math.max(0, b[1] - pad)];
  return { x, y, width: Math.min(width, b[2] + pad) - x, height: Math.min(height, b[3] + pad) - y };
}

/** How many straight pieces stand in for a curve. */
const CURVE_STEPS = 12;
/** More of the page than this, and a fill is what the drawing is on. */
const BACKDROP = 0.8;

/** A path's lines, with curves as short straight ones, told by `curve`. `closing` ones are only there for its fill. */
function* piecesOf(path: string): Generator<{ a: Point; b: Point; closing: boolean; curve?: boolean }> {
  let at: Point = { x: 0, y: 0 };
  let start = at;
  for (const [, op, rest] of path.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    if (op === "z") {
      yield { a: at, b: start, closing: false };
      at = start;
      continue;
    }
    const n = (rest!.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (op === "M" || op === "m") {
      if (at !== start) yield { a: at, b: start, closing: true };
      at = start = op === "M" ? { x: n[0]!, y: n[1]! } : { x: at.x + n[0]!, y: at.y + n[1]! };
      continue;
    }
    const from = at;
    const to = { x: from.x + n[n.length - 2]!, y: from.y + n[n.length - 1]! };
    if (n.length === 6)
      for (let i = 1; i < CURVE_STEPS; i++) {
        const t = i / CURVE_STEPS;
        const on = (c1: number, c2: number, end: number) => 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t ** 2 * c2 + t ** 3 * end;
        const next = { x: from.x + on(n[0]!, n[2]!, n[4]!), y: from.y + on(n[1]!, n[3]!, n[5]!) };
        yield { a: at, b: next, closing: false, curve: true };
        at = next;
      }
    yield { a: at, b: to, closing: false, curve: n.length === 6 };
    at = to;
  }
  if (at !== start) yield { a: at, b: start, closing: true };
}

/** Nothing closed that takes up less of the page than this is a room, whatever its scale. */
const LEAST_SHARE = 0.0005;
/** How far apart a room's outline may end, of its size. */
const GAP_SHARE = 0.05;
const [LEAST_ROOM_CORNERS, MOST_ROOM_CORNERS] = [4, 40];

/** The closed shapes in the drawing that could be rooms, going by their size and corners, in page units. */
export function closedShapes({ shapes, steps, width, height }: PlanShapes): Point[][] {
  const page = width * height * steps * steps;
  const out: Point[][] = [];
  const seen = new Set<string>();
  for (const s of shapes) {
    if (s.words || s.style === null) continue;
    const area = (s.box[2] - s.box[0]) * (s.box[3] - s.box[1]);
    if (area < page * LEAST_SHARE || area > page * BACKDROP) continue;
    // Filled ones come with their holes; each ring is looked at by itself.
    for (const { d } of splitPath(s.d, true)) {
      const points: Point[] = [];
      let open = 0;
      for (const { a, b, closing } of piecesOf(d)) {
        if (closing) open = Math.hypot(b.x - a.x, b.y - a.y);
        if ((a.x !== b.x || a.y !== b.y) && points.push(a) > 4 * MOST_ROOM_CORNERS) break;
      }
      // A line that doesn't come back to where it began goes around nothing.
      if (open > GAP_SHARE * Math.sqrt(area) && s.style.includes(`fill="none"`)) continue;
      const corners = points.filter((p, i) => {
        const [a, b] = [points[(i + points.length - 1) % points.length]!, points[(i + 1) % points.length]!];
        const [u, v] = [{ x: p.x - a.x, y: p.y - a.y }, { x: b.x - p.x, y: b.y - p.y }];
        return Math.abs(u.x * v.y - u.y * v.x) > 0.02 * Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y);
      });
      if (corners.length < LEAST_ROOM_CORNERS || corners.length > MOST_ROOM_CORNERS) continue;
      const key = corners.map((p) => `${Math.round(p.x / steps)} ${Math.round(p.y / steps)}`).sort().join();
      if (seen.has(key)) continue;
      seen.add(key);
      const ring = corners.map((p) => ({ x: p.x / steps, y: p.y / steps }));
      if (Math.abs(ring.reduce((sum, a, i) => sum + a.x * ring[(i + 1) % ring.length]!.y - ring[(i + 1) % ring.length]!.x * a.y, 0)) / 2 >= width * height * LEAST_SHARE) out.push(ring);
    }
  }
  return out;
}

/** The quarter circles among the lines that are left, as doors swing, in page units. However they are drawn: as a curve, as many short lines, or in dashes. */
export function quarterCircles({ shapes, steps }: PlanShapes, gone: ReadonlySet<number>): (PlanArc & { /** The shapes it is drawn with. */ of: number[] })[] {
  const out: (PlanArc & { of: number[] })[] = [];
  const straight: { a: Point; b: Point }[] = [];
  let run: Point[] = [];
  let of = new Set<number>();
  let [way, style] = [0, ""];
  const end = () => {
    const arc = quarterCircle(run);
    // The smallest are corners of furniture and parts of symbols.
    if (arc && Math.hypot(arc.ends[0].x - arc.center.x, arc.ends[0].y - arc.center.y) > SMALLEST_SWING * steps) out.push({ ...arc, of: [...of] });
    [run, way, of] = [[], 0, new Set()];
  };
  for (const [i, s] of shapes.entries()) {
    if (s.words || s.style === null || gone.has(i)) continue;
    for (const { d } of splitPath(s.d, true)) {
      const pieces = [...piecesOf(d)].filter(({ a, b, closing }) => !closing && (a.x !== b.x || a.y !== b.y));
      const first = pieces[0];
      if (!first) continue;
      const long = pieces.reduce((sum, { a, b }) => sum + Math.hypot(b.x - a.x, b.y - a.y), 0);
      // The next dash of the same line: it starts near where the last one ended, and goes on the same way.
      const last = run[run.length - 1];
      const dash = last && style === s.style && Math.hypot(first.a.x - last.x, first.a.y - last.y) < 2 * long && bend(run[run.length - 2]!, last, first.a) < MOST_BEND;
      if (dash) (run.push(first.a), (way = 0));
      else end();
      style = s.style;
      for (const { a: from, b } of pieces) {
        straight.push({ a: from, b });
        const a = run[run.length - 1] ?? from;
        // Points this near each other only say how the file was rounded.
        if (Math.hypot(b.x - a.x, b.y - a.y) < ROUNDED * steps) continue;
        const p = run[run.length - 2];
        const turn = p ? bend(p, a, b) : 0;
        const side = p ? Math.sign((a.x - p.x) * (b.y - a.y) - (a.y - p.y) * (b.x - a.x)) : 0;
        // A swing ends where its line turns sharply, or the other way: at the leaf, or at the wall.
        if (turn > MOST_BEND || (way && side === -way && turn > WOBBLE)) end();
        else way = side || way;
        if (!run.length) run.push(a);
        run.push(b);
        of.add(i);
      }
    }
  }
  end();
  const toPage = (p: Point) => ({ x: p.x / steps, y: p.y / steps });
  return out.map(({ center, ends, of }) => {
    // The open leaf is drawn from the hinge to one end; the wall's opening is at the other.
    const leaf = ends.map((e) => drawnAlong(straight, center, e) > 0.8);
    return { center: toPage(center), ends: ends.map(toPage) as PlanArc["ends"], of, ...(leaf[0] !== leaf[1] ? { open: leaf[0] ? (0 as const) : (1 as const) } : {}) };
  });
}

/** A fill this light is there to cover what is under it. */
const PAPER = 0.93;
const isPaper = (style: string) => {
  const hex = /fill="#([0-9a-f]{6})"/i.exec(style)?.[1];
  return !!hex && [0, 2, 4].every((i) => parseInt(hex.slice(i, i + 2), 16) / 255 > PAPER);
};
/** A doorway's line is this much longer than the door at each end, of its width, to reach the wall whatever the frame looks like. */
const PAST = 0.08;
/** How far from a door's swing its line may be, of its size. */
const OFF_SWING = 0.05;

/**
 * What can go around an area to fill, in page units (Aditya, 2026-12-26): the
 * drawing's lines, without its words and hatching. A door is shut: its swing
 * goes, and a line goes across the doorway instead. `swings` are how wide the
 * doors are.
 */
export function linesAround(lines: PlanShapes): { lines: PlanLine[]; swings: number[] } {
  const { shapes, steps, width, height } = lines;
  const page = width * height * steps * steps;
  const doors = quarterCircles(lines, new Set());
  const swinging = new Map<number, typeof doors>();
  for (const d of doors) for (const i of d.of) swinging.set(i, [...(swinging.get(i) ?? []), d]);
  const swings = doors.map(({ center, ends }) => Math.hypot(ends[0].x - center.x, ends[0].y - center.y));
  const out: PlanLine[] = [];
  const toPage = (p: Point) => ({ x: p.x / steps, y: p.y / steps });
  shapes.forEach((s, i) => {
    if (s.words || s.whole || s.style === null) return;
    const filled = !s.style.includes('fill="none"');
    if (filled && !s.line && (isPaper(s.style) || (s.box[2] - s.box[0]) * (s.box[3] - s.box[1]) > page * BACKDROP)) return;
    for (const piece of piecesOf(s.d)) {
      // The side that only closes a fill isn't drawn.
      if (piece.closing && !filled) continue;
      const [a, b] = [toPage(piece.a), toPage(piece.b)];
      const onSwing = swinging.get(i)?.some(({ center, ends }) => {
        const r = Math.hypot(ends[0].x - center.x, ends[0].y - center.y);
        return [a, b].every((p) => Math.abs(Math.hypot(p.x - center.x, p.y - center.y) - r) < OFF_SWING * r);
      });
      if (!onSwing) out.push({ a, b });
    }
  });
  for (const { center, ends, open } of doors) {
    for (const [k, e] of ends.entries()) {
      if (k === open) continue;
      const [ux, uy] = [(e.x - center.x) * PAST, (e.y - center.y) * PAST];
      out.push({ a: { x: center.x - ux, y: center.y - uy }, b: { x: e.x + ux, y: e.y + uy } });
    }
  }
  return { lines: out, swings };
}

interface Piece {
  a: Point;
  b: Point;
  curve: boolean;
}
/** Two curves that meet with more of a turn than this have a corner there; less, and they go on as one. */
const CORNER = (20 * Math.PI) / 180;
/** Straight lines have one at any turn that shows, however slight, and not only from how finely the file is read, in its steps. */
const [SLIGHT, OFF_LINE] = [(1 * Math.PI) / 180, 1];
/** Whether there is a corner where a line goes on in the next one: wherever its angle changes (Aditya, 2026-12-26), and where a straight line becomes a curve. */
function turns(p: Piece, next: Piece): boolean {
  if (p.curve !== next.curve) return true;
  const turn = bend(p.a, p.b, next.b);
  if (p.curve) return turn > CORNER;
  const [x, y] = [next.b.x - p.a.x, next.b.y - p.a.y];
  const off = Math.abs(x * (p.b.y - p.a.y) - y * (p.b.x - p.a.x)) / (Math.hypot(x, y) || 1);
  return turn > SLIGHT && (off > OFF_LINE || turn > CORNER);
}

/** What is left of a line inside a box, or null. */
function within(a: Point, b: Point, [x0, y0, x1, y1]: Box): { a: Point; b: Point } | null {
  let [from, to] = [0, 1];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  for (const [d, low, high] of [[dx, x0 - a.x, x1 - a.x], [dy, y0 - a.y, y1 - a.y]] as const) {
    if (d === 0) {
      if (low > 0 || high < 0) return null;
      continue;
    }
    [from, to] = [Math.max(from, Math.min(low / d, high / d)), Math.min(to, Math.max(low / d, high / d))];
  }
  if (from > to) return null;
  const on = (t: number) => (t === 0 ? a : t === 1 ? b : { x: a.x + t * dx, y: a.y + t * dy });
  return { a: on(from), b: on(to) };
}

/**
 * The drawing's own lines within `crop`, exactly as the file has them, with
 * their ends and corners, in page units: what a room traced by hand lands on
 * (Aditya, 2026-12-26). Without its words, hatching and backdrop. `scan`: it
 * also has a picture in it.
 */
export function linesToCatch({ shapes, steps, width, height }: PlanShapes, crop: Crop): { corners: Point[]; lines: PlanLine[]; scan: boolean } {
  const page = width * height * steps * steps;
  const kept: Box = [crop.x * steps, crop.y * steps, (crop.x + crop.width) * steps, (crop.y + crop.height) * steps];
  const toPage = (p: Point) => ({ x: p.x / steps, y: p.y / steps });
  const corners: Point[] = [];
  const lines: PlanLine[] = [];
  const inBox = (p: Point, b: Box) => p.x >= b[0] && p.y >= b[1] && p.x <= b[2] && p.y <= b[3];
  for (const s of shapes) {
    if (s.words || s.whole || s.style === null) continue;
    const filled = !s.style.includes('fill="none"');
    if (filled && !s.line && (isPaper(s.style) || (s.box[2] - s.box[0]) * (s.box[3] - s.box[1]) > page * BACKDROP)) continue;
    const box = meet(s.box, kept);
    if (box[0] > box[2] || box[1] > box[3]) continue;
    const corner = (p: Point) => inBox(p, box) && corners.push(toPage(p));
    let run: Piece[] = [];
    const end = () => {
      const [first, last] = [run[0], run[run.length - 1]];
      if (first && last) {
        const closed = run.length > 1 && first.a.x === last.b.x && first.a.y === last.b.y;
        if (!closed) (corner(first.a), corner(last.b));
        run.forEach((p, i) => {
          const next = run[i + 1] ?? (closed ? first : undefined);
          if (next && turns(p, next)) corner(p.b);
        });
      }
      run = [];
    };
    for (const { a, b, closing, curve = false } of piecesOf(s.d)) {
      // The side that only closes a fill isn't drawn.
      if ((closing && !filled) || (a.x === b.x && a.y === b.y)) continue;
      const last = run[run.length - 1];
      if (last && (last.b.x !== a.x || last.b.y !== a.y)) end();
      run.push({ a, b, curve });
      const seen = within(a, b, box);
      if (seen && (seen.a.x !== seen.b.x || seen.a.y !== seen.b.y)) lines.push({ a: toPage(seen.a), b: toPage(seen.b) });
    }
    end();
  }
  return { corners, lines, scan: shapes.some((s) => s.look === "picture") };
}

/** How near a room's outline a point may be and still be on it, of the room's size: traced corners are only so exact, and a wall's inside face is drawn right along it. */
const ON_OUTLINE = 0.01;
/** How far into the wall a door's hinge may be, of its swing: in the wall, however thick. */
const HINGE = 0.4;
/** How far off a door's leaf may start and end, of its swing. */
const LEAF_OFF = 0.08;

/** How far a point is from the nearest edge of a ring. */
function offRing(p: Point, ring: readonly Point[]): number {
  let least = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [a, b] = [ring[i]!, ring[(i + 1) % ring.length]!];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const t = dx || dy ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy))) : 0;
    least = Math.min(least, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
  }
  return least;
}

/**
 * Everything drawn wholly inside a room (Aditya, 2026-12-25): its furniture,
 * words, hatching and dimensions. The walls stay, as their inside faces lie on
 * the outline; so do the doors, which swing from a hinge in a wall, and anything
 * that reaches out of the room. Things that belong together go together. `rooms`
 * are outlines in page units.
 */
export function shapesInside(lines: PlanShapes, gone: ReadonlySet<number>, rooms: readonly (readonly Point[])[]): number[] {
  const { shapes, steps } = lines;
  const rings = rooms.filter((r) => r.length >= 3).map((r) => {
    const ring = r.map((p) => ({ x: p.x * steps, y: p.y * steps }));
    const box = ring.reduce((b, p) => join(b, [p.x, p.y, p.x, p.y]), EMPTY);
    return { ring, box, near: ON_OUTLINE * Math.min(box[2] - box[0], box[3] - box[1]) };
  });
  if (!rings.length) return [];
  // A door is a quarter circle hinged on a wall, with its leaf drawn from the hinge.
  const doors = new Set<number>();
  const arcs = quarterCircles(lines, gone).map((arc) => ({ center: { x: arc.center.x * steps, y: arc.center.y * steps }, ends: arc.ends.map((e) => ({ x: e.x * steps, y: e.y * steps })), of: arc.of }));
  const hinged = arcs.filter(({ center, ends }) => rings.some(({ ring, near }) => offRing(center, ring) <= Math.max(near, HINGE * Math.hypot(ends[0]!.x - center.x, ends[0]!.y - center.y))));
  for (const { of } of hinged) for (const i of of) doors.add(i);
  /** Where it is drawn: the ends of each of its lines, or a box's corners. With `between`, the middle of each too: a line from one wall to another crosses the room, though neither end is in it. */
  const pointsOf = (s: Shape, between = false): Point[] => {
    if (s.style === null || s.words) return [{ x: s.box[0], y: s.box[1] }, { x: s.box[2], y: s.box[1] }, { x: s.box[2], y: s.box[3] }, { x: s.box[0], y: s.box[3] }, ...(between ? [{ x: (s.box[0] + s.box[2]) / 2, y: (s.box[1] + s.box[3]) / 2 }] : [])];
    const out: Point[] = [];
    for (const { a, b, closing } of piecesOf(s.d)) {
      if (!out.length) out.push(a);
      if (closing) continue;
      if (between) out.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      out.push(b);
    }
    return out;
  };
  for (const [i, s] of shapes.entries()) {
    if (gone.has(i) || doors.has(i) || s.style === null || s.words) continue;
    const ends = pointsOf(s);
    if (ends.length !== 2) continue;
    const r = Math.hypot(ends[1]!.x - ends[0]!.x, ends[1]!.y - ends[0]!.y);
    if (hinged.some(({ center, ends: [p, q] }) => [ends, [ends[1]!, ends[0]!]].some(([c, e]) => Math.hypot(c!.x - center.x, c!.y - center.y) <= LEAF_OFF * r && [p!, q!].some((end) => Math.hypot(e!.x - end.x, e!.y - end.y) <= LEAF_OFF * r)))) doors.add(i);
  }
  // Each thing as a whole: a block's pieces together.
  const things = new Map<string, number[]>();
  for (const [i, s] of shapes.entries()) if (!gone.has(i)) things.set(s.group ?? `#${i}`, [...(things.get(s.group ?? `#${i}`) ?? []), i]);
  const out: number[] = [];
  for (const members of things.values()) {
    if (members.some((i) => doors.has(i))) continue;
    const box = members.reduce((b, i) => join(b, shapes[i]!.box), EMPTY);
    const inside = rings.some(({ ring, box: rb, near }) => {
      if (box[0] < rb[0] - near || box[1] < rb[1] - near || box[2] > rb[2] + near || box[3] > rb[3] + near) return false;
      let within = false;
      for (const i of members)
        for (const p of pointsOf(shapes[i]!, true)) {
          const [on, in_] = [offRing(p, ring) <= near, pointInPolygon(p, ring)];
          if (!on && !in_) return false;
          if (!on && in_) within = true;
        }
      return within;
    });
    if (inside) out.push(...members);
  }
  return out.sort((a, b) => a - b);
}
/** How much of the way from one point to another has a line drawn along it, 0 to 1. */
function drawnAlong(lines: readonly { a: Point; b: Point }[], p: Point, q: Point): number {
  const long = Math.hypot(q.x - p.x, q.y - p.y);
  const u = { x: (q.x - p.x) / long, y: (q.y - p.y) / long };
  const seen = new Array<boolean>(20).fill(false);
  for (const { a, b } of lines) {
    const [s, t, m, n] = [(a.x - p.x) * u.x + (a.y - p.y) * u.y, (b.x - p.x) * u.x + (b.y - p.y) * u.y, (a.y - p.y) * u.x - (a.x - p.x) * u.y, (b.y - p.y) * u.x - (b.x - p.x) * u.y];
    if (Math.abs(m) > 0.08 * long || Math.abs(n) > 0.08 * long) continue;
    for (let i = 0; i < 20; i++) if (((i + 0.5) / 20) * long >= Math.min(s, t) && ((i + 0.5) / 20) * long <= Math.max(s, t)) seen[i] = true;
  }
  return seen.filter(Boolean).length / 20;
}
/** How sharply a line turns at a point, in radians. */
const bend = (p: Point, q: Point, r: Point) => Math.abs(Math.atan2((q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x), (q.x - p.x) * (r.x - q.x) + (q.y - p.y) * (r.y - q.y)));
/** Between two short lines that stand in for a curve, in radians. */
const MOST_BEND = 0.5;
/** How far a curve in short lines may turn the other way, as its points are rounded. */
const WOBBLE = 0.3;
/** In page units. */
const ROUNDED = 0.3;
/** In page units: about a door at 1:200. */
const SMALLEST_SWING = 6;

/** Whether any of a line is in a box, its edges included. */
function crosses(a: Point, b: Point, [x0, y0, x1, y1]: Box): boolean {
  let [from, to] = [0, 1];
  for (const [p, d, lo, hi] of [[a.x, b.x - a.x, x0, x1], [a.y, b.y - a.y, y0, y1]] as const) {
    if (d === 0) {
      if (p < lo || p > hi) return false;
      continue;
    }
    const [t0, t1] = [(lo - p) / d, (hi - p) / d];
    from = Math.max(from, Math.min(t0, t1));
    to = Math.min(to, Math.max(t0, t1));
    if (from > to) return false;
  }
  return true;
}

/** Whether a box reaches any of what is drawn: a line of it, or its fill. */
function touches(s: Shape, box: Box, page: number): boolean {
  const half = s.line / 2;
  if (box[0] > s.box[2] + half || box[2] < s.box[0] - half || box[1] > s.box[3] + half || box[3] < s.box[1] - half) return false;
  if (s.box[0] >= box[0] && s.box[2] <= box[2] && s.box[1] >= box[1] && s.box[3] <= box[3]) return true;
  const backdrop = (s.box[2] - s.box[0]) * (s.box[3] - s.box[1]) > page * BACKDROP;
  // Words are picked by their box, as by a press.
  if (s.words) return !backdrop;
  const filled = !s.style!.includes(`fill="none"`);
  const reach: Box = [box[0] - half, box[1] - half, box[2] + half, box[3] + half];
  // No line of it in the box leaves the box all in its fill, or all out of it.
  const [x, y] = [box[0], box[1]];
  let [turns, times] = [0, 0];
  for (const { a, b, closing } of piecesOf(s.d)) {
    if ((filled || !closing) && crosses(a, b, reach)) return true;
    if (a.y <= y === b.y <= y || a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x) <= x) continue;
    turns += b.y > a.y ? 1 : -1;
    times++;
  }
  return filled && !backdrop && (s.style!.includes("evenodd") ? times % 2 === 1 : turns !== 0);
}

/** Everything that a box drawn on the page touches, as in Figma (Aditya, 2026-12-24), in page units. Things that belong together come whole. */
export function shapesIn(lines: PlanShapes, gone: ReadonlySet<number>, a: Point, b: Point, apart: ReadonlySet<string> = NO_GROUPS): number[] {
  const { shapes, steps, width, height } = lines;
  const box: Box = [Math.min(a.x, b.x) * steps, Math.min(a.y, b.y) * steps, Math.max(a.x, b.x) * steps, Math.max(a.y, b.y) * steps];
  const page = width * height * steps * steps;
  return togetherWith(lines, gone, shapes.flatMap((s, i) => (!gone.has(i) && touches(s, box, page) ? [i] : [])), apart);
}

/** The groups that are picked as a whole, as far as they are still there. */
export function wholeGroups({ shapes }: PlanShapes, gone: ReadonlySet<number>, picked: ReadonlySet<number>): Set<string> {
  const groups = new Set([...picked].flatMap((i) => shapes[i]!.group ?? []));
  const pieces = new Map<string, number>();
  for (const [i, { group }] of shapes.entries()) {
    if (group === undefined || !groups.has(group) || gone.has(i)) continue;
    pieces.set(group, (pieces.get(group) ?? 0) + 1);
    if (!picked.has(i)) groups.delete(group);
  }
  // One line by itself is nothing to take apart.
  return new Set([...groups].filter((g) => pieces.get(g)! > 1));
}

/** Everything that looks like what is picked: the same line or fill, or all words. For a piece of a block, that piece of every copy of it. */
export function shapesLike(lines: PlanShapes, gone: ReadonlySet<number>, picked: ReadonlySet<number>): Set<number> {
  const whole = wholeGroups(lines, gone, picked);
  const piece = (s: Shape) => `${s.nth} ${s.look}`;
  const looks = new Set<string>();
  const pieces = new Set<string>();
  for (const i of picked) {
    const s = lines.shapes[i]!;
    if (s.group === undefined || whole.has(s.group) || !s.look.startsWith("block ")) looks.add(s.look);
    else pieces.add(piece(s));
  }
  return new Set(lines.shapes.flatMap((s, i) => (!gone.has(i) && (looks.has(s.look) || (s.group !== undefined && pieces.has(piece(s)))) ? [i] : [])));
}

const paths = new WeakMap<Shape, Path2D>();
const pathOf = (s: Shape) => paths.get(s) ?? (paths.set(s, new Path2D(s.d)), paths.get(s)!);
let ctx: CanvasRenderingContext2D | null = null;

/** What is drawn at a point of the page, the topmost first. `near`: how far off a thin line may be pressed, in page units. */
export function shapeAt({ shapes, steps }: PlanShapes, gone: ReadonlySet<number>, p: Point, near: number): number | null {
  ctx ??= document.createElement("canvas").getContext("2d")!;
  const [x, y, r] = [p.x * steps, p.y * steps, near * steps];
  for (let i = shapes.length - 1; i >= 0; i--) {
    const s = shapes[i]!;
    if (gone.has(i) || x < s.box[0] - r || x > s.box[2] + r || y < s.box[1] - r || y > s.box[3] + r) continue;
    if (s.words) return i;
    ctx.lineWidth = Math.max(s.line, 2 * r);
    if (s.line && ctx.isPointInStroke(pathOf(s), x, y)) return i;
    if (!s.style!.includes(`fill="none"`) && ctx.isPointInPath(pathOf(s), x, y, s.style!.includes("evenodd") ? "evenodd" : "nonzero")) return i;
  }
  return null;
}

/** Everything on a layer, shown or not: its lines as one path, and the boxes of its words as another. */
export function layerOutline(lines: PlanShapes, name: string): { lines: string; words: string } {
  const of = (words: boolean) => outlineOf(lines, new Set(lines.shapes.flatMap((s, i) => (s.layer === name && (s.style === null) === words ? [i] : []))));
  return { lines: of(false), words: of(true) };
}

/** The picked shapes as one path, and a box around each that has none. */
export const outlineOf = ({ shapes }: PlanShapes, picked: ReadonlySet<number>): string =>
  [...picked].map((i) => shapes[i]!).map((s) => (s.style === null ? `M${s.box[0]} ${s.box[1]}H${s.box[2]}V${s.box[3]}H${s.box[0]}z` : s.d)).join("");
