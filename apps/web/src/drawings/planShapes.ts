import type { Point } from "@signal/core";
import type { Crop } from "./crop";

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
        shapes.push({ style: null, d: bare(el), wrap, box: meet(box, inside), look: words ? "words" : "picture", line: 0, words: true });
        continue;
      }
      const style = attrsOf(el, ["d"]);
      const words = el.getAttribute("class") === "t";
      const line = el.getAttribute("stroke") ? Number(el.getAttribute("stroke-width")) : 0;
      const look = words ? "words" : attrsOf(el, ["d", "clip-path"]);
      const d = el.getAttribute("d") ?? "";
      const parts = words ? splitPath(d, false).reduce<{ d: string; box: Box }[]>((one, p) => (one[0] ? [{ d: one[0].d + p.d, box: join(one[0].box, p.box) }] : [p]), []) : splitPath(d, el.getAttribute("fill") === "none");
      for (const p of parts) {
        const box = meet(p.box, inside);
        if (box[0] <= box[2] && box[1] <= box[3]) shapes.push({ style, d: p.d, wrap, box, look, line, words });
      }
    }
  };
  walk(root, "", page);
  return { width, height: Number(root.getAttribute("height")), steps: w / width, open: `<svg ${attrsOf(root, ["xmlns"])} xmlns="http://www.w3.org/2000/svg">`, defs: defs ? bare(defs) : "", shapes };
}

/** The file again, without what was deleted. */
export function writePlanShapes({ open, defs, shapes }: PlanShapes, gone: ReadonlySet<number>): string {
  const out: string[] = [open, defs];
  const close = (s: Shape | null) => s && out.push(s.style === null ? "" : `"/>`, "</g>".repeat(s.wrap.split("<g").length - 1));
  let was: Shape | null = null;
  for (const [i, s] of shapes.entries()) {
    if (gone.has(i)) continue;
    // Words stay a path each, to be picked as one the next time.
    if (was && s.style !== null && !s.words && was.style === s.style && was.wrap === s.wrap) {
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

/** The part of the page that what is left takes up, in page units. Null when nothing is. */
export function keptPart({ shapes, steps, width, height }: PlanShapes, gone: ReadonlySet<number>): Crop | null {
  const b = shapes.reduce((sum, s, i) => (gone.has(i) ? sum : join(sum, s.box)), EMPTY).map((v) => v / steps) as Box;
  if (b[0] > b[2]) return null;
  const pad = Math.max(width, height) * 0.01;
  const [x, y] = [Math.max(0, b[0] - pad), Math.max(0, b[1] - pad)];
  return { x, y, width: Math.min(width, b[2] + pad) - x, height: Math.min(height, b[3] + pad) - y };
}

/** Everything wholly inside a box drawn on the page, in page units. */
export function shapesIn({ shapes, steps }: PlanShapes, gone: ReadonlySet<number>, a: Point, b: Point): number[] {
  const [x0, x1, y0, y1] = [Math.min(a.x, b.x) * steps, Math.max(a.x, b.x) * steps, Math.min(a.y, b.y) * steps, Math.max(a.y, b.y) * steps];
  return shapes.flatMap((s, i) => (!gone.has(i) && s.box[0] >= x0 && s.box[2] <= x1 && s.box[1] >= y0 && s.box[3] <= y1 ? [i] : []));
}

/** Everything that looks like what is picked: the same line or fill, or all words. */
export function shapesLike({ shapes }: PlanShapes, gone: ReadonlySet<number>, picked: ReadonlySet<number>): Set<number> {
  const looks = new Set([...picked].map((i) => shapes[i]!.look));
  return new Set(shapes.flatMap((s, i) => (!gone.has(i) && looks.has(s.look) ? [i] : [])));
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

/** The picked shapes as one path, and a box around each that has none. */
export const outlineOf = ({ shapes }: PlanShapes, picked: ReadonlySet<number>): string =>
  [...picked].map((i) => shapes[i]!).map((s) => (s.style === null ? `M${s.box[0]} ${s.box[1]}H${s.box[2]}V${s.box[3]}H${s.box[0]}z` : s.d)).join("");
