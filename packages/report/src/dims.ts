import { dimOn, formatLength, hasWalls, isGap, noWall, noWallSpans, ON_WALL, onWall, openingsOnWalls, unitKey, wallLine, windingOf, type FloorPlan, type LengthUnit, type PlanDevice, type PlanLayer, type SheetDim, type SheetDimEnd, type WallElevation } from "@signal/core";
import { fontFamily, palette } from "@signal/tokens";
import type { ElevationFrame } from "./elevation";
import { isIn, outerCorners, paperToPlan, planToPaper, swing, wallThick, type PlanFrame } from "./floorPlan";
import { esc } from "./svg";

/*
 * Dimensions put on a sheet by hand, the way architects draw them: a line
 * beside what it measures with a tick at each end, and thin lines from there to
 * the two points. Floor plans and wall elevations each say where an end is on
 * the paper; the drawing is the same.
 */

const P = palette.print;
const MONO = fontFamily.mono.replace(/"/g, "'");
const TEXT = 2.4;
/** The least a length is written, and how much of the sheet's width it is, so it can be read on screen too. Wall lengths and dimensions share it (Aditya, 2026-12-25). */
export const LENGTHS = { least: 3.5, of: 1 / 100 };
/** How large a length is written on a sheet `width` mm wide. */
export const lengthSize = (width: number) => +Math.max(LENGTHS.least, width * LENGTHS.of).toFixed(1);
/** From a point to where its thin line starts, and how far that runs past the dimension's own. */
const [GAP, PAST] = [0.8, 0.9];
/** Around the line, to point at it. */
const HIT = 2.4;
const n2 = (v: number) => +v.toFixed(2);

export interface Pt {
  x: number;
  y: number;
}

/** Where an end is on the paper. */
export interface DimSpot extends Pt {
  /** In a way that nobody has set, so what it measures would be a guess. */
  guess?: { x?: boolean; y?: boolean };
  /** At the edge of a device whose size is only the usual one for its type. */
  typical?: boolean;
}
/** What dimensions can be put on: a point, or anywhere along a line. */
export interface DimSheet {
  /** Null when what it is on isn't on the sheet. */
  spot: (end: SheetDimEnd) => DimSpot | null;
  /** Millimetres of paper to a real one. */
  perMm: number;
  /** A plan that is turned: how far. Its dimensions turn with it. */
  angle?: number;
  wall?: SheetDim["wall"];
  on?: SheetDim["on"];
  /** How large the numbers are written; as large as the walls' lengths on a sheet. */
  size?: number;
  points: { at: Pt; end: SheetDimEnd }[];
  /** `end` for a place on the line, given on the paper. */
  lines: { a: Pt; b: Pt; end: (p: Pt) => SheetDimEnd }[];
  /** A place that is on nothing. */
  free: (p: Pt) => SheetDimEnd;
}

const ACROSS = [
  [0, 0],
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;
/** The points of something with a middle, edges and, unless it is round, corners. */
const handles = (on: string, spot: DimSheet["spot"], round = false) =>
  ACROSS.slice(0, round ? 5 : 9).flatMap(([x, y]) => {
    const end = { x, y, on };
    const at = spot(end);
    return at ? [{ at: { x: at.x, y: at.y }, end }] : [];
  });

/** A floor plan as dimensions see it: the room's corners and walls, its openings and its devices. */
export function planDims(plan: FloorPlan, f: PlanFrame, placed: readonly PlanDevice[], layer: PlanLayer = "floor", width?: number): DimSheet {
  const free = (p: Pt) => paperToPlan(plan, f, p);
  const devices = new Map(placed.map((d) => [d.key, d]));
  const guess = plan.unscaled ? { guess: { x: true, y: true } } : {};
  const spot: DimSheet["spot"] = (e) => {
    if (!e.on) return { ...planToPaper(plan, f, e), ...guess };
    const d = devices.get(e.on);
    if (!d) return null;
    const [w, h] = [(e.x * d.size.widthMm) / 2 / plan.mmPerUnit, (e.y * d.size.depthMm) / 2 / plan.mmPerUnit];
    const [cos, sin] = [Math.cos((d.angle * Math.PI) / 180), Math.sin((d.angle * Math.PI) / 180)];
    return { ...planToPaper(plan, f, { x: d.x + w * cos - h * sin, y: d.y + w * sin + h * cos }), ...guess, ...(d.size.typical && (e.x || e.y) ? { typical: true } : {}) };
  };
  // Every room drawn on the plan (Aditya, 2026-12-25: the tool takes hold of all corners, ends and edges): the corners of both faces of its walls, the middle of each face, the ends of its openings on both faces; its faces and the jambs as lines.
  const rooms = [plan, ...(plan.moreRooms ?? []).map((r) => ({ ...r, mmPerUnit: plan.mmPerUnit }))].filter((r) => hasWalls(r));
  const points: Pt[] = [];
  const edges: { a: Pt; b: Pt }[] = [];
  for (const r of rooms) {
    const inside = r.room;
    const outside = outerCorners(r);
    points.push(...inside, ...outside);
    // The sides with no wall (an open outline's way back, a gap) are no edges, on either face.
    const none = noWallSpans(inside, r);
    const same = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;
    for (const ring of [inside, outside]) {
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length]!;
        if (same(a, b) || none.some(([p, q]) => same(p, a) && same(q, b))) return;
        edges.push({ a, b });
        points.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      });
    }
    for (const o of openingsOnWalls(r)) {
      const l = wallLine(r.room, o.wall);
      if (!l) continue;
      const thick = wallThick(r, o.wall);
      for (const e of [o.from, o.to]) {
        const back = onWall({ ...l, p: e }, 0, thick);
        points.push(e, back);
        edges.push({ a: e, b: back });
      }
    }
  }
  return {
    spot,
    free,
    perMm: f.perUnit / plan.mmPerUnit,
    ...(f.angle ? { angle: f.angle } : {}),
    ...(layer === "ceiling" ? { wall: layer } : {}),
    ...(width ? { size: lengthSize(width) } : {}),
    points: [...points.map((p) => ({ at: planToPaper(plan, f, p), end: { x: p.x, y: p.y } })), ...placed.flatMap((d) => handles(d.key, spot, d.size.round))],
    lines: edges.map((e) => ({ a: planToPaper(plan, f, e.a), b: planToPaper(plan, f, e.b), end: free })),
  };
}

/** How far from the wall a room's dimensions are put, in millimeters of paper. */
const OFF_WALL = 8;
/** How much two sides may turn and still be one wall. */
const STRAIGHT = 0.01;
/** Ends this close together on the paper are the same. */
const SAME_END = 0.3;

/**
 * A dimension for each wall of a plan's rooms that has none yet, from corner to
 * corner inside the room (Aditya, 2026-12-26), all as far from the walls. They
 * go outside, or inside where another room or the sheet's edge is in the way. A
 * wall too short for its number is left out. From there on they are like the
 * ones put on by hand.
 */
export function roomDims(plan: FloorPlan, f: PlanFrame, space: { width: number; height: number }, unit: LengthUnit, layer: PlanLayer = "floor"): SheetDim[] {
  if (plan.unscaled) return [];
  const on = (p: Pt) => planToPaper(plan, f, p);
  const size = lengthSize(space.width);
  const rooms = [plan, ...(plan.moreRooms ?? []).map((r) => ({ ...r, mmPerUnit: plan.mmPerUnit }))].filter((r) => hasWalls(r));
  const outsides = rooms.map((r) => outerCorners(r).map(on));
  const wall = layer === "ceiling" ? { wall: layer } : {};
  const had = (plan.dims ?? []).flatMap((d) => (d.wall === wall.wall && !d.a.on && !d.b.on ? [[on(d.a), on(d.b)] as const] : []));
  const same = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y) < SAME_END;
  return rooms.flatMap((r, k) => {
    const n = r.room.length;
    const inside = r.room.map(on);
    const turn = windingOf(inside);
    // A side is part of the wall before it when it goes straight on, as a wall cut by a gap does.
    const sides = r.room.flatMap((a, i) => {
      const b = r.room[(i + 1) % n]!;
      const long = Math.hypot(b.x - a.x, b.y - a.y);
      return long < 1e-6 || (noWall(r, i) && !isGap(r, i)) ? [] : [{ i, u: { x: (b.x - a.x) / long, y: (b.y - a.y) / long } }];
    });
    const goesOn = (s: (typeof sides)[number], t: (typeof sides)[number]) => (s.i + 1) % n === t.i && Math.abs(s.u.x * t.u.y - s.u.y * t.u.x) < STRAIGHT && s.u.x * t.u.x + s.u.y * t.u.y > 0;
    const first = Math.max(0, sides.findIndex((s, j) => !goesOn(sides[(j + sides.length - 1) % sides.length]!, s)));
    const walls: number[][] = [];
    for (let j = 0; j < sides.length; j++) {
      const s = sides[(first + j) % sides.length]!;
      if (j && goesOn(sides[(first + j - 1) % sides.length]!, s)) walls.at(-1)!.push(s.i);
      else walls.push([s.i]);
    }
    return walls.flatMap((of): SheetDim[] => {
      const [i, j] = [of[0]!, (of.at(-1)! + 1) % n];
      const [a, b] = [inside[i]!, inside[j]!];
      const long = Math.hypot(b.x - a.x, b.y - a.y);
      const text = formatLength(long / (f.perUnit / plan.mmPerUnit), unit);
      if (long < text.length * size * 0.62 + 2.5 || had.some(([p, q]) => (same(p, a) && same(q, b)) || (same(p, b) && same(q, a)))) return [];
      const u = { x: (b.x - a.x) / long, y: (b.y - a.y) / long };
      const out = { x: u.y * turn, y: -u.x * turn };
      // The line, and as far to either side of it as its number goes.
      const places = (by: number) => [0, 0.25, 0.5, 0.75, 1].flatMap((t) => [-size / 2, size / 2].map((w) => ({ x: a.x + u.x * long * t + out.x * (by + w), y: a.y + u.y * long * t + out.y * (by + w) })));
      const thick = Math.max(...of.filter((w) => !noWall(r, w)).map((w) => wallThick(r, w)), 0) * f.perUnit;
      const outer = places(thick + OFF_WALL);
      const past = outer.some((p) => p.x < 0 || p.y < 0 || p.x > space.width || p.y > space.height);
      const blocked = past || outer.some((p) => outsides.some((o) => isIn(p, o)));
      // In a room too shallow for it there, it stays out when it can.
      const fits = past || places(-OFF_WALL).slice(2, -2).every((p) => isIn(p, inside));
      const by = blocked && fits ? -OFF_WALL : thick + OFF_WALL;
      return [{ a: { x: r.room[i]!.x, y: r.room[i]!.y }, b: { x: r.room[j]!.x, y: r.room[j]!.y }, off: n2(-turn * by), ...wall }];
    });
  });
}

/** A wall elevation as dimensions see it: the wall's corners and edges, the floor and the ceiling, and the devices on it. */
export function wallDims(wall: WallElevation, f: ElevationFrame): DimSheet {
  const at = (xMm: number, heightMm: number): Pt => ({ x: f.x + xMm * f.scale, y: f.floor - heightMm * f.scale });
  const free = (p: Pt) => ({ x: (p.x - f.x) / f.scale, y: (f.floor - p.y) / f.scale });
  const devices = new Map(wall.devices.map((d) => [unitKey(d.id, d.unit), d]));
  const spot: DimSheet["spot"] = (e) => {
    if (!e.on) return at(e.x, e.y);
    if (e.on === ON_WALL) return { ...at((wall.lengthMm * (1 + e.x)) / 2, (wall.heightMm * (1 - e.y)) / 2), guess: { x: wall.length === "none" && e.x > -1, y: !wall.heightKnown && e.y < 1 } };
    const d = devices.get(e.on);
    if (!d) return null;
    const p = at(d.xMm + ((d.size?.w ?? 0) * e.x) / 2, d.heightMm - ((d.size?.h ?? 0) * e.y) / 2);
    return { ...p, guess: { x: !d.xSet, y: d.height === "none" }, ...(d.typicalSize && (e.x || e.y) ? { typical: true } : {}) };
  };
  const onWall = (p: Pt): SheetDimEnd => {
    const m = free(p);
    return { x: (2 * m.x) / wall.lengthMm - 1, y: 1 - (2 * m.y) / wall.heightMm, on: ON_WALL };
  };
  const corners = [at(0, 0), at(wall.lengthMm, 0), at(wall.lengthMm, wall.heightMm), at(0, wall.heightMm)];
  return {
    spot,
    free,
    perMm: f.scale,
    wall: wall.side,
    ...(wall.key === wall.side ? {} : { on: wall.key }),
    // A symbol has only a middle: its edges aren't the device's.
    points: [...corners.map((p) => ({ at: p, end: onWall(p) })), ...wall.devices.flatMap((d) => handles(unitKey(d.id, d.unit), spot).slice(0, d.size ? 9 : 1))],
    lines: corners.map((a, i) => ({ a, b: corners[(i + 1) % 4]!, end: onWall })),
  };
}

/** How far a dimension's "across the sheet" is turned from the sheet's. */
export const dimTurn = (d: Pick<SheetDim, "turn">, sheet: Pick<DimSheet, "angle">) => (d.turn ?? 0) + (sheet.angle ?? 0);

/** Which way a dimension's line is moved away from what it measures. */
export function dimNormal(a: Pt, b: Pt, way: SheetDim["way"], deg = 0): Pt {
  if (way) return swing(way === "x" ? { x: 0, y: 1 } : { x: 1, y: 0 }, deg);
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: -(b.y - a.y) / l, y: (b.x - a.x) / l };
}

/** A dimension on the paper: both points, the ends of its line, and how long that is. Null when an end isn't on the sheet, or there is nothing to measure. */
export function dimLine(d: Pick<SheetDim, "a" | "b" | "way" | "turn" | "off">, sheet: Pick<DimSheet, "spot" | "angle">) {
  const [a, b] = [sheet.spot(d.a), sheet.spot(d.b)];
  if (!a || !b) return null;
  const n = dimNormal(a, b, d.way, dimTurn(d, sheet));
  const on = (p: Pt) => {
    const by = d.off + (a.x - p.x) * n.x + (a.y - p.y) * n.y;
    return { x: p.x + n.x * by, y: p.y + n.y * by };
  };
  const [p, q] = [on(a), on(b)];
  const long = Math.hypot(q.x - p.x, q.y - p.y);
  return long < 1e-3 ? null : { a, b, p, q, long };
}

/** What a dimension says. A place nobody has set gives no number. */
export function dimText(d: Pick<SheetDim, "a" | "b" | "way" | "turn" | "off">, sheet: Pick<DimSheet, "spot" | "perMm" | "angle">, unit: LengthUnit): string {
  const l = dimLine(d, sheet);
  if (!l) return "";
  const across = Math.abs(l.q.x - l.p.x) > 1e-3;
  const up = Math.abs(l.q.y - l.p.y) > 1e-3;
  if ([l.a, l.b].some((e) => (across && e.guess?.x) || (up && e.guess?.y))) return "Not set";
  return formatLength(l.long / sheet.perMm, unit) + (l.a.typical || l.b.typical ? " (typical)" : "");
}

function dimSvg(d: SheetDim, i: number, sheet: DimSheet, unit: LengthUnit): string {
  const l = dimLine(d, sheet);
  if (!l) return "";
  const { a, b, p, q, long } = l;
  const u = { x: (q.x - p.x) / long, y: (q.y - p.y) / long };
  const text = dimText(d, sheet, unit);
  const line = (from: Pt, to: Pt) => `M${n2(from.x)} ${n2(from.y)}L${n2(to.x)} ${n2(to.y)}`;
  const reach = (from: Pt, to: Pt) => {
    const far = Math.hypot(to.x - from.x, to.y - from.y);
    if (far <= GAP) return "";
    const v = { x: (to.x - from.x) / far, y: (to.y - from.y) / far };
    return line({ x: from.x + v.x * GAP, y: from.y + v.y * GAP }, { x: to.x + v.x * PAST, y: to.y + v.y * PAST });
  };
  const tick = (e: Pt) => line({ x: e.x - (u.x - u.y) * 0.7, y: e.y - (u.y + u.x) * 0.7 }, { x: e.x + (u.x - u.y) * 0.7, y: e.y + (u.y + u.x) * 0.7 });
  // Read from the bottom or the right of the sheet.
  let turned = (Math.atan2(u.y, u.x) * 180) / Math.PI;
  if (turned >= 89.9) turned -= 180;
  if (turned < -90.1) turned += 180;
  // Too short to hold its number, it has it past its end.
  const size = sheet.size ?? TEXT;
  const wide = text.length * size * 0.62;
  const out = long < wide + 2.5 ? long / 2 + wide / 2 + 1.5 : 0;
  const mid = { x: (p.x + q.x) / 2 + u.x * out, y: (p.y + q.y) / 2 + u.y * out };
  return (
    `<g class="sh-dim" data-dim="${i}"><path class="sh-hit" d="${line(p, q)}" fill="none" stroke="none" stroke-width="${HIT}" pointer-events="stroke"/>` +
    `<path class="sh-line" d="${reach(a, p)}${reach(b, q)}${line(p, q)}" fill="none" stroke="${P.ink}" stroke-width="0.18"/><path class="sh-line" d="${tick(p)}${tick(q)}" fill="none" stroke="${P.ink}" stroke-width="0.35"/>` +
    `<text transform="translate(${n2(mid.x)} ${n2(mid.y)}) rotate(${n2(turned)})" y="${n2(size * 0.35)}" font-size="${size}" font-family="${MONO}" text-anchor="middle" fill="${P.ink}" stroke="${P.white}" stroke-width="${n2(size / 2)}" paint-order="stroke">${esc(text)}</text></g>`
  );
}

/** A sheet's dimensions, each with its place in the list. Those of other walls, or of the room's other plan, are left out. */
export const dimsSvg = (dims: readonly SheetDim[], sheet: DimSheet, unit: LengthUnit): string => dims.map((d, i) => (dimOn(d, sheet) ? dimSvg(d, i, sheet, unit) : "")).join("");
