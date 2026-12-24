/**
 * Turning a room scan (Apple RoomPlan on a LiDAR iPhone or iPad) into sketch
 * areas. The phone sends a small JSON summary of what RoomPlan found (see
 * apps/mobile/modules/rigg-room-scan); this file lays it out the way a
 * surveyor would draw it by hand:
 *
 * - the floor outline, as a Floor area, with every wall length measured and
 *   the doors and windows on its edges;
 * - the same outline beside it as the Ceiling area (its notes carry the
 *   ceiling height);
 * - one Wall area per wall below them, drawn as an elevation (length by height);
 * - tables as Table areas on the floor plan, and other furniture RoomPlan
 *   recognised (sofas, storage, TVs …) as plain labelled Object outlines.
 *
 * RoomPlan works in metres, y up, with 4x4 transforms stored column by column.
 * The plan is the view from above: plan x = world x, plan y = world z (which
 * points down the page when looking down, so nothing is mirrored). The whole
 * room is turned so its longest wall runs straight across the page.
 */
import { z } from "zod";
import { AREA_NAME } from "./mapping";
import type { Annotation, Area, Fixture, Point, RoomDesign, Shape } from "./model";
import { nextName } from "./ops";
import type { NewId } from "./survey";
import { shapeBounds } from "./geometry";

const Vec3 = z.tuple([z.number(), z.number(), z.number()]);
const Transform = z.array(z.number()).length(16);

export const ScanSurface = z.object({
  category: z.enum(["wall", "door", "window", "opening", "floor"]),
  /** Width, height, depth in metres. */
  dimensions: Vec3,
  transform: Transform,
  /** iOS 17+: the outline of a floor (or a non-rectangular wall), in the surface's own coordinates. */
  corners: z.array(Vec3).optional(),
});
export type ScanSurface = z.infer<typeof ScanSurface>;

export const ScanObject = z.object({
  /** RoomPlan's category, e.g. "table", "sofa", "television", "storage". */
  category: z.string().min(1).max(40),
  dimensions: Vec3,
  transform: Transform,
});
export type ScanObject = z.infer<typeof ScanObject>;

export const RoomScan = z.object({
  version: z.literal(1),
  walls: z.array(ScanSurface).default([]),
  doors: z.array(ScanSurface).default([]),
  windows: z.array(ScanSurface).default([]),
  openings: z.array(ScanSurface).default([]),
  floors: z.array(ScanSurface).default([]),
  objects: z.array(ScanObject).default([]),
});
export type RoomScan = z.infer<typeof RoomScan>;

/** What a scan added, for the message the surveyor sees afterwards. */
export interface ScanSummary {
  walls: number;
  doors: number;
  windows: number;
  objects: number;
  /** Ceiling height in mm (the tallest wall), when there were walls. */
  ceilingHeightMm?: number;
  /** Floor area in square metres. */
  floorAreaM2?: number;
}

/** Gap between the floor, ceiling and wall drawings, in mm. */
const GAP_MM = 1000;
/** Lengths are rounded to this (scans are good to a couple of centimetres, not millimetres). */
const ROUND_MM = 10;
/** Wall ends closer than this are the same corner. */
const CORNER_TOL_MM = 300;

type P2 = { x: number; y: number };

const round = (mm: number) => Math.round(mm / ROUND_MM) * ROUND_MM;

/** A point in the surface's own space, through its transform, to the plan in mm. */
function toPlan(t: number[], local: [number, number, number] = [0, 0, 0]): P2 {
  const [x, y, z] = local;
  const wx = t[0]! * x + t[4]! * y + t[8]! * z + t[12]!;
  const wz = t[2]! * x + t[6]! * y + t[10]! * z + t[14]!;
  return { x: wx * 1000, y: wz * 1000 };
}

/** The plan direction of the surface's own x axis (along a wall, across a door). */
function xAxis(t: number[]): P2 {
  const len = Math.hypot(t[0]!, t[2]!) || 1;
  return { x: t[0]! / len, y: t[2]! / len };
}

function ends(s: ScanSurface): [P2, P2] {
  const c = toPlan(s.transform);
  const u = xAxis(s.transform);
  const h = (s.dimensions[0] * 1000) / 2;
  return [
    { x: c.x - u.x * h, y: c.y - u.y * h },
    { x: c.x + u.x * h, y: c.y + u.y * h },
  ];
}

const dist = (a: P2, b: P2) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: P2, b: P2): P2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Shoelace area (signed, mm²). */
function signedArea(pts: P2[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

function convexHull(pts: P2[]): P2[] {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o: P2, a: P2, b: P2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: P2[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: P2[] = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/**
 * The room's outline from its walls: walk from wall to wall through the
 * corners they share. When the walls don't close into one loop (a wall
 * missed, an open-plan side) the outline falls back to the hull of all the
 * wall ends.
 */
export function outlineFromWalls(walls: [P2, P2][]): P2[] {
  if (walls.length < 3) return convexHull(walls.flat());
  const used = new Set<number>([0]);
  const loop: P2[] = [walls[0]![0], walls[0]![1]];
  let end = walls[0]![1];
  while (used.size < walls.length) {
    let best: { i: number; flip: boolean; d: number } | null = null;
    walls.forEach(([a, b], i) => {
      if (used.has(i)) return;
      const da = dist(end, a);
      const db = dist(end, b);
      const d = Math.min(da, db);
      if (!best || d < best.d) best = { i, flip: db < da, d };
    });
    if (!best || (best as { d: number }).d > CORNER_TOL_MM) return convexHull(walls.flat());
    const { i, flip } = best as { i: number; flip: boolean };
    used.add(i);
    const [a, b] = flip ? [walls[i]![1], walls[i]![0]] : walls[i]!;
    // The shared corner is where the two walls meet: halfway between their ends.
    loop[loop.length - 1] = mid(loop[loop.length - 1]!, a);
    loop.push(b);
    end = b;
  }
  if (dist(end, loop[0]!) > CORNER_TOL_MM) return convexHull(walls.flat());
  loop[0] = mid(loop[0]!, loop.pop()!);
  return loop;
}

/** Drop corners that sit on a straight line (two scanned walls in line read as one). */
function dropStraightCorners(pts: P2[]): P2[] {
  if (pts.length <= 3) return pts;
  const out = pts.filter((p, i) => {
    const a = pts[(i - 1 + pts.length) % pts.length]!;
    const b = pts[(i + 1) % pts.length]!;
    const off = Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / (dist(a, b) || 1);
    return off > 20;
  });
  return out.length >= 3 ? out : pts;
}

const normDeg = (d: number) => ((d % 360) + 360) % 360;
const roundDeg = (d: number) => Math.round(normDeg(d) * 10) / 10 % 360;

/**
 * Add a scanned room to a sketch. Everything goes to the right of what is
 * already drawn, so a second scan (another room, or a redo) never lands on top
 * of the first.
 */
export function addScannedRoom(d: RoomDesign, scanInput: unknown, newId: NewId): { design: RoomDesign; summary: ScanSummary; added: string[] } {
  const scan = RoomScan.parse(scanInput);

  // --- Plan geometry, in mm, before it is straightened and moved into place.
  const wallLines = scan.walls.map(ends);
  let outline: P2[] = [];
  const floor = scan.floors[0];
  if (floor?.corners && floor.corners.length >= 3) outline = floor.corners.map((c) => toPlan(floor.transform, c));
  else if (wallLines.length) outline = outlineFromWalls(wallLines);
  else if (floor) {
    // A floor with no corners or walls: its rectangle.
    const c = toPlan(floor.transform);
    const u = xAxis(floor.transform);
    const v = { x: -u.y, y: u.x };
    const hw = (floor.dimensions[0] * 1000) / 2;
    const hd = (floor.dimensions[1] * 1000) / 2;
    outline = [
      { x: c.x - u.x * hw - v.x * hd, y: c.y - u.y * hw - v.y * hd },
      { x: c.x + u.x * hw - v.x * hd, y: c.y + u.y * hw - v.y * hd },
      { x: c.x + u.x * hw + v.x * hd, y: c.y + u.y * hw + v.y * hd },
      { x: c.x - u.x * hw + v.x * hd, y: c.y - u.y * hw + v.y * hd },
    ];
  }
  if (outline.length < 3) throw new Error("The scan found no walls or floor.");

  // Straighten: the longest wall (or outline edge) runs left to right.
  const edges: [P2, P2][] = wallLines.length ? wallLines : outline.map((p, i) => [p, outline[(i + 1) % outline.length]!]);
  const longest = edges.reduce((a, b) => (dist(b[0], b[1]) > dist(a[0], a[1]) ? b : a));
  let turn = -Math.atan2(longest[1].y - longest[0].y, longest[1].x - longest[0].x);
  // Keep the turn small: a wall running right-to-left is just as straight.
  while (turn > Math.PI / 2) turn -= Math.PI;
  while (turn < -Math.PI / 2) turn += Math.PI;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const turnDeg = (turn * 180) / Math.PI;
  const rot = (p: P2): P2 => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos });

  outline = dropStraightCorners(outline.map(rot));
  // Clockwise on the page (y down), as hand-drawn outlines are.
  if (signedArea(outline) < 0) outline.reverse();

  // Move it to the right of what is already on the sketch.
  const existing = d.sketch.shapes.map(shapeBounds);
  const startX = existing.length ? Math.max(...existing.map((b) => b.maxX)) + GAP_MM * 2 : 0;
  const startY = existing.length ? Math.min(...existing.map((b) => b.minY)) : 0;
  const minX = Math.min(...outline.map((p) => p.x));
  const minY = Math.min(...outline.map((p) => p.y));
  const place = (p: P2): Point => ({ x: round(rot(p).x - minX + startX), y: round(rot(p).y - minY + startY) });
  const placeRotated = (p: P2): Point => ({ x: round(p.x - minX + startX), y: round(p.y - minY + startY) });

  const floorPts = outline.map(placeRotated);
  const floorW = Math.max(...floorPts.map((p) => p.x)) - startX;
  const floorH = Math.max(...floorPts.map((p) => p.y)) - startY;
  const measured = (pts: Point[]) =>
    Object.fromEntries(pts.map((p, i) => [String(i), round(dist(p, pts[(i + 1) % pts.length]!))]));

  const shapes: Shape[] = [];
  const areas: Area[] = [];
  const fixtures: Fixture[] = [];
  const annotations: Annotation[] = [];
  const names = d.areas.map((a) => a.name);
  const nameFor = (kind: Area["kind"]) => {
    const n = nextName(AREA_NAME[kind], names);
    names.push(n);
    return n;
  };
  const addArea = (shape: Shape, kind: Area["kind"], notes = ""): Area => {
    shapes.push(shape);
    const area: Area = { id: newId(), name: nameFor(kind), kind, shapeId: shape.id, notes };
    areas.push(area);
    shape.label = area.name;
    return area;
  };

  const heights = scan.walls.map((w) => round(w.dimensions[1] * 1000));
  const ceilingHeightMm = heights.length ? Math.max(...heights) : undefined;
  const floorAreaM2 = Math.round(Math.abs(signedArea(floorPts)) / 1e4) / 100;
  const sizeNote = `Scanned: ${floorAreaM2} m²` + (ceilingHeightMm ? `, ceiling ${(ceilingHeightMm / 1000).toFixed(2)} m` : "") + ".";

  // --- Floor and ceiling: the same outline, side by side.
  addArea({ id: newId(), kind: "polygon", closed: true, points: floorPts, edgeLengthsMm: measured(floorPts) }, "floor", sizeNote);
  const ceilingPts = floorPts.map((p) => ({ x: p.x + floorW + GAP_MM, y: p.y }));
  addArea(
    { id: newId(), kind: "polygon", closed: true, points: ceilingPts, edgeLengthsMm: measured(ceilingPts) },
    "ceiling",
    ceilingHeightMm ? `Ceiling height ${(ceilingHeightMm / 1000).toFixed(2)} m above the floor (scanned).` : "",
  );

  // --- Walls: an elevation each, in a row under the plans, named in order
  // round the room, with the name written just inside that wall on the floor plan.
  const centre = floorPts.reduce((a, p) => ({ x: a.x + p.x / floorPts.length, y: a.y + p.y / floorPts.length }), { x: 0, y: 0 });
  const wallOrder = scan.walls
    .map((w) => {
      const [a, b] = ends(w).map(place) as [Point, Point];
      const m = mid(a, b);
      return { w, a, b, m, angle: Math.atan2(m.y - centre.y, m.x - centre.x) };
    })
    // Clockwise from the top (north on the page), as people walk a room.
    .sort((p, q) => normDeg((p.angle * 180) / Math.PI + 90) - normDeg((q.angle * 180) / Math.PI + 90));
  let x = startX;
  const rowY = startY + floorH + GAP_MM;
  for (const { w, m } of wallOrder) {
    const len = round(w.dimensions[0] * 1000);
    const h = round(w.dimensions[1] * 1000);
    if (len <= 0 || h <= 0) continue;
    const area = addArea(
      { id: newId(), kind: "rectangle", closed: true, points: [{ x, y: rowY }, { x: x + len, y: rowY + h }], edgeLengthsMm: { "0": len, "1": h, "2": len, "3": h } },
      "wall",
    );
    // The wall's name on the plan, pulled in from the wall towards the middle of the room.
    const inward = { x: centre.x - m.x, y: centre.y - m.y };
    const k = Math.min(400, Math.hypot(inward.x, inward.y) / 2) / (Math.hypot(inward.x, inward.y) || 1);
    annotations.push({ id: newId(), kind: "text", position: { x: round(m.x + inward.x * k), y: round(m.y + inward.y * k) }, text: area.name });
    x += len + GAP_MM / 2;
  }

  // --- Doors and windows on the floor plan, along their walls.
  const along = (s: ScanSurface) => roundDeg((Math.atan2(xAxis(s.transform).y, xAxis(s.transform).x) * 180) / Math.PI + turnDeg);
  for (const s of scan.doors) {
    const [a, b] = ends(s).map(place) as [Point, Point];
    const rotationDeg = roundDeg((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI);
    // A door's leaf swings to its +y side (turned with it): make that the inside of the room.
    const r = (rotationDeg * Math.PI) / 180;
    const swing = { x: -Math.sin(r), y: Math.cos(r) };
    const inside = (centre.x - a.x) * swing.x + (centre.y - a.y) * swing.y > 0;
    fixtures.push({ id: newId(), kind: "door", position: a, rotationDeg, widthMm: round(dist(a, b)), ...(inside ? {} : { flipY: true }) });
  }
  for (const s of scan.windows) {
    const [a, b] = ends(s).map(place) as [Point, Point];
    fixtures.push({ id: newId(), kind: "window", position: { x: round((a.x + b.x) / 2), y: round((a.y + b.y) / 2) }, rotationDeg: along(s), widthMm: round(dist(a, b)) });
  }

  // --- Furniture: tables are areas (AV goes on them); the rest are outlines to work around.
  for (const o of scan.objects) {
    const c = toPlan(o.transform);
    const u = xAxis(o.transform);
    const v = { x: -u.y, y: u.x };
    const hw = (o.dimensions[0] * 1000) / 2;
    const hd = (o.dimensions[2] * 1000) / 2;
    const pts = [
      { x: c.x - u.x * hw - v.x * hd, y: c.y - u.y * hw - v.y * hd },
      { x: c.x + u.x * hw - v.x * hd, y: c.y + u.y * hw - v.y * hd },
      { x: c.x + u.x * hw + v.x * hd, y: c.y + u.y * hw + v.y * hd },
      { x: c.x - u.x * hw + v.x * hd, y: c.y - u.y * hw + v.y * hd },
    ].map(place);
    const shape: Shape = { id: newId(), kind: "polygon", closed: true, points: pts, edgeLengthsMm: {} };
    if (o.category === "table") addArea(shape, "table");
    else shapes.push({ ...shape, label: objectLabel(o.category) });
  }

  const design: RoomDesign = {
    ...d,
    sketch: {
      ...d.sketch,
      shapes: [...d.sketch.shapes, ...shapes],
      fixtures: [...d.sketch.fixtures, ...fixtures],
      annotations: [...d.sketch.annotations, ...annotations],
      ...(ceilingHeightMm ? { ceilingHeightMm } : {}),
    },
    areas: [...d.areas, ...areas],
  };
  return {
    design,
    summary: { walls: wallOrder.length, doors: scan.doors.length, windows: scan.windows.length, objects: scan.objects.length, ceilingHeightMm, floorAreaM2 },
    added: shapes.map((s) => s.id),
  };
}

const OBJECT_LABEL: Record<string, string> = {
  washerDryer: "Washer / dryer",
  television: "TV",
};

/** RoomPlan's category as a label: "sofa" → "Sofa", "washerDryer" → "Washer / dryer". */
export function objectLabel(category: string): string {
  if (OBJECT_LABEL[category]) return OBJECT_LABEL[category]!;
  const words = category.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** One line for the surveyor after a scan: "Added the floor, ceiling and 4 walls, 1 door and 2 windows." */
export function describeScan(s: ScanSummary): string {
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const parts = [`the floor, ceiling and ${n(s.walls, "wall", "walls")}`];
  if (s.doors) parts.push(n(s.doors, "door", "doors"));
  if (s.windows) parts.push(n(s.windows, "window", "windows"));
  if (s.objects) parts.push(n(s.objects, "piece of furniture", "pieces of furniture"));
  const last = parts.pop()!;
  return `Added ${parts.length ? `${parts.join(", ")} and ${last}` : last}.`;
}
