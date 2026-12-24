import type { Point } from "@signal/core";
import type { PlanShapes } from "./planShapes";

/*
 * Straightening a floor plan (Aditya, 2026-12-24): the page itself is turned,
 * lines as lines, and grows so that nothing is cut off. Whatever is marked on
 * it turns with it, so a wall stays under its corners.
 */

type Size = { width: number; height: number };
const rad = (deg: number) => (deg * Math.PI) / 180;

/** How large a page is once it is turned. */
export function turnedSize({ width, height }: Size, deg: number): Size {
  const [c, s] = [Math.abs(Math.cos(rad(deg))), Math.abs(Math.sin(rad(deg)))];
  return { width: width * c + height * s, height: width * s + height * c };
}

/** Where a point of a page is after it is turned clockwise about its middle, onto a page of another size. */
export function pointTurner(deg: number, from: Size, to: Size): (p: Point) => Point {
  const [c, s] = [Math.cos(rad(deg)), Math.sin(rad(deg))];
  return (p) => {
    const [x, y] = [p.x - from.width / 2, p.y - from.height / 2];
    return { x: x * c - y * s + to.width / 2, y: x * s + y * c + to.height / 2 };
  };
}

/** How far to turn a drawing for a line between two points on it to be level or upright, whichever is nearer. */
export function toLevel(a: Point, b: Point): number {
  const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return Math.round(deg / 90) * 90 - deg;
}

type Turn = (p: Point) => Point;

/** A path with every point turned, and the box around it. Each is rounded where it is, so that a long one doesn't drift. */
export function turnPath(path: string, turn: Turn): { d: string; box: [number, number, number, number] } {
  let [at, start]: [Point, Point] = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  // Where the turned path is, in whole steps.
  let [now, begun]: [Point, Point] = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  const put = (p: Point): Point => {
    const t = turn(p);
    const q = { x: Math.round(t.x), y: Math.round(t.y) };
    [box[0], box[1], box[2], box[3]] = [Math.min(box[0], q.x), Math.min(box[1], q.y), Math.max(box[2], q.x), Math.max(box[3], q.y)];
    return q;
  };
  let d = "";
  for (const [, op, rest] of path.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    if (op === "z") {
      d += "z";
      [at, now] = [start, begun];
      continue;
    }
    const n = (rest!.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (op === "H" || op === "V") {
      at = op === "H" ? { x: n[0]!, y: at.y } : { x: at.x, y: n[0]! };
      now = put(at);
      d += `L${now.x} ${now.y}`;
      continue;
    }
    const absolute = op === "M";
    // Lines and curves can follow each other under one letter, each from where the last ended.
    const each = op === "c" ? 6 : op === "q" ? 4 : 2;
    let out = "";
    for (let i = 0; i + each <= n.length; i += each) {
      const points: Point[] = [];
      for (let k = i; k < i + each; k += 2) points.push(absolute ? { x: n[k]!, y: n[k + 1]! } : { x: at.x + n[k]!, y: at.y + n[k + 1]! });
      const turned = points.map(put);
      for (const q of turned) out += `${out ? " " : ""}${absolute ? q.x : q.x - now.x} ${absolute ? q.y : q.y - now.y}`;
      [at, now] = [points[points.length - 1]!, turned[turned.length - 1]!];
    }
    if (op === "M" || op === "m") [start, begun] = [at, now];
    d += op + out;
  }
  return { d, box };
}

/** A page's lines, turned. They keep their order, so what was deleted stays deleted. */
export function turnPlanShapes(lines: PlanShapes, deg: number): PlanShapes {
  const { steps } = lines;
  const size = turnedSize(lines, deg);
  const [w, h] = [Math.round(size.width * steps), Math.round(size.height * steps)];
  const to = { width: w / steps, height: h / steps };
  const turn = pointTurner(deg, { width: lines.width * steps, height: lines.height * steps }, { width: w, height: h });
  const [c, s] = [Math.cos(rad(deg)), Math.sin(rad(deg))];
  const matrix = (all: string) =>
    all.replace(/matrix\(([^)]*)\)/, (_, m: string) => {
      const [a, b, cc, dd, e, f] = m.split(" ").map(Number) as [number, number, number, number, number, number];
      const at = turn({ x: e, y: f });
      return `matrix(${[a * c - b * s, a * s + b * c, cc * c - dd * s, cc * s + dd * c].map((v) => +v.toFixed(5)).join(" ")} ${+at.x.toFixed(2)} ${+at.y.toFixed(2)})`;
    });
  return {
    steps,
    ...to,
    open: lines.open
      .replace(/ width="[^"]*"/, ` width="${to.width}"`)
      .replace(/ height="[^"]*"/, ` height="${to.height}"`)
      .replace(/ viewBox="[^"]*"/, ` viewBox="0 0 ${w} ${h}"`),
    defs: lines.defs.replace(/ d="([^"]*)"/g, (_, d: string) => ` d="${turnPath(d, turn).d}"`),
    shapes: lines.shapes.map((shape) => {
      if (shape.style !== null) return { ...shape, ...turnPath(shape.d, turn) };
      const [x0, y0, x1, y1] = shape.box;
      return { ...shape, d: matrix(shape.d), box: turnPath(`M${x0} ${y0}H${x1}V${y1}H${x0}z`, turn).box };
    }),
  };
}
