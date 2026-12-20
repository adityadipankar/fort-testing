import type { Fixture, Point, Shape, Sketch } from "./model";

/**
 * Sketch geometry. World coordinates are millimetres; the canvas maps them
 * to screen points with a pan offset and a zoom (screen px per mm).
 */

export interface Viewport {
  /** Screen position of world origin. */
  tx: number;
  ty: number;
  /** Screen pixels per millimetre. */
  scale: number;
}

export const DEFAULT_VIEWPORT: Viewport = { tx: 40, ty: 200, scale: 0.035 };
export const MIN_SCALE = 0.005;
export const MAX_SCALE = 0.5;

export const toScreen = (p: Point, v: Viewport): Point => ({ x: p.x * v.scale + v.tx, y: p.y * v.scale + v.ty });
export const toWorld = (p: Point, v: Viewport): Point => ({ x: (p.x - v.tx) / v.scale, y: (p.y - v.ty) / v.scale });

export const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

/** Zoom by `factor` keeping the screen point `focus` fixed. */
export function zoomAt(v: Viewport, focus: Point, factor: number): Viewport {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor));
  const k = scale / v.scale;
  return { scale, tx: focus.x - (focus.x - v.tx) * k, ty: focus.y - (focus.y - v.ty) * k };
}

/** Fit world bounds into a screen box with padding. */
export function fitViewport(bounds: Bounds | null, width: number, height: number, pad = 40, top = 0): Viewport {
  if (!bounds) return DEFAULT_VIEWPORT;
  const w = Math.max(bounds.maxX - bounds.minX, 1000);
  const h = Math.max(bounds.maxY - bounds.minY, 1000);
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min((width - 2 * pad) / w, (height - 2 * pad - top) / h)));
  return {
    scale,
    tx: (width - w * scale) / 2 - bounds.minX * scale,
    ty: top + (height - top - h * scale) / 2 - bounds.minY * scale,
  };
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function boundsOf(points: Point[]): Bounds | null {
  if (points.length === 0) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/** Vertices of a shape in drawing order (rectangle expanded to 4 corners). */
export function shapeVertices(s: Shape): Point[] {
  if (s.kind === "rectangle") {
    const [a, b] = s.points as [Point, Point];
    return [
      { x: a.x, y: a.y },
      { x: b.x, y: a.y },
      { x: b.x, y: b.y },
      { x: a.x, y: b.y },
    ];
  }
  return s.points;
}

export function shapeBounds(s: Shape): Bounds {
  if (s.kind === "circle") {
    const [c, e] = s.points as [Point, Point];
    const r = distance(c, e);
    return { minX: c.x - r, minY: c.y - r, maxX: c.x + r, maxY: c.y + r };
  }
  return boundsOf(shapeVertices(s))!;
}

export function isClosedShape(s: Shape): boolean {
  return s.kind === "rectangle" || s.kind === "circle" || (s.kind === "polygon" && s.closed);
}

/** Edges as [start, end] pairs; closed shapes include the closing edge. */
export function shapeEdges(s: Shape): [Point, Point][] {
  if (s.kind === "circle") return [];
  const v = shapeVertices(s);
  const edges: [Point, Point][] = [];
  for (let i = 0; i < v.length - 1; i++) edges.push([v[i]!, v[i + 1]!]);
  if (isClosedShape(s) && v.length > 2) edges.push([v[v.length - 1]!, v[0]!]);
  return edges;
}

/** Edge length in mm: the measured value when the surveyor entered one, else the drawn length. */
export function edgeLength(s: Shape, index: number): { mm: number; measured: boolean } {
  const measured = s.edgeLengthsMm[String(index)];
  if (measured !== undefined) return { mm: measured, measured: true };
  const e = shapeEdges(s)[index];
  return { mm: e ? distance(e[0], e[1]) : 0, measured: false };
}

/** Round lengths a map-style scale bar can show, in mm: 10 cm up to 100 m. */
export const SCALE_BAR_STEPS_MM = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000] as const;

/**
 * A map-style scale bar: the longest round length whose bar fits in
 * `maxLength` screen units at `scale` (screen units per mm), and its label.
 * Shared by the Rigg Survey app and the web sketch so both read the same.
 */
export function scaleBar(scale: number, maxLength: number): { mm: number; length: number; label: string } {
  const mm = [...SCALE_BAR_STEPS_MM].reverse().find((l) => l * scale <= maxLength) ?? SCALE_BAR_STEPS_MM[0];
  return { mm, length: mm * scale, label: mm >= 1000 ? `${mm / 1000} m` : `${mm / 10} cm` };
}

/** "3.60" metres, the way measurement chips read. */
export function formatMetres(mm: number): string {
  return (mm / 1000).toFixed(2);
}

export function pointInPolygon(p: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function pointInShape(p: Point, s: Shape): boolean {
  if (s.kind === "circle") {
    const [c, e] = s.points as [Point, Point];
    return distance(p, c) <= distance(c, e);
  }
  if (!isClosedShape(s)) return false;
  return pointInPolygon(p, shapeVertices(s));
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return distance(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return distance(p, { x: a.x + t * dx, y: a.y + t * dy });
}

/** True when p is within `tolerance` mm of the shape's outline. */
export function nearShapeOutline(p: Point, s: Shape, tolerance: number): boolean {
  if (s.kind === "circle") {
    const [c, e] = s.points as [Point, Point];
    return Math.abs(distance(p, c) - distance(c, e)) <= tolerance;
  }
  return shapeEdges(s).some(([a, b]) => distanceToSegment(p, a, b) <= tolerance);
}

/**
 * Snap the next polygon point so the new edge is horizontal or vertical when
 * it is within `toleranceDeg` of one (the 90° snapping in the mockups).
 */
export function snapOrthogonal(prev: Point, next: Point, toleranceDeg = 8): { point: Point; snapped: boolean } {
  const dx = next.x - prev.x;
  const dy = next.y - prev.y;
  const angle = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI);
  const fromHorizontal = Math.min(angle, 180 - angle);
  const fromVertical = Math.abs(90 - angle);
  if (fromHorizontal <= toleranceDeg) return { point: { x: next.x, y: prev.y }, snapped: true };
  if (fromVertical <= toleranceDeg) return { point: { x: prev.x, y: next.y }, snapped: true };
  return { point: next, snapped: false };
}

/** Interior angle at b (degrees, 0–180) between edges b→a and b→c. */
export function angleAt(a: Point, b: Point, c: Point): number {
  const v1 = { x: a.x - b.x, y: a.y - b.y };
  const v2 = { x: c.x - b.x, y: c.y - b.y };
  const dot = v1.x * v2.x + v1.y * v2.y;
  const n = Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y);
  if (n === 0) return 0;
  return (Math.acos(Math.max(-1, Math.min(1, dot / n))) * 180) / Math.PI;
}

export function translatePoint(p: Point, dx: number, dy: number): Point {
  return { x: p.x + dx, y: p.y + dy };
}

/** Normalise a rectangle so points[0] is top-left and points[1] bottom-right. */
export function normaliseRect(a: Point, b: Point): [Point, Point] {
  return [
    { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) },
    { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) },
  ];
}

/**
 * Whether a screen point lands on a door or window as the sketch draws it,
 * with `tol` px of slack. `center` is the fixture's position on screen and
 * `width` its drawn width in px. A door is its leaf (from the hinge along +x)
 * plus the quarter circle it swings through; a window is an 8 px tall bar
 * centred on its position. Rotation is clockwise in degrees, as SVG rotates.
 */
export function pointOnFixture(
  pt: Point,
  center: Point,
  rotationDeg: number,
  kind: "door" | "window",
  width: number,
  tol: number,
  flip: { flipX?: boolean; flipY?: boolean } = {},
): boolean {
  const a = (-rotationDeg * Math.PI) / 180;
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  let x = dx * Math.cos(a) - dy * Math.sin(a);
  let y = dx * Math.sin(a) + dy * Math.cos(a);
  // A flipped door is mirrored about the middle of its opening (a window is symmetric).
  if (kind === "door" && flip.flipX) x = width - x;
  if (flip.flipY) y = -y;
  if (kind === "window") return Math.abs(x) <= width / 2 + tol && Math.abs(y) <= 4 + tol;
  const onLeaf = x >= -tol && x <= width + tol && Math.abs(y) <= tol;
  const inSwing = x >= -tol && y >= -tol && Math.hypot(x, y) <= width + tol;
  return onLeaf || inSwing;
}

/** Where a door's opening runs on the plan: from its hinge, along its rotation, its width (900 mm unless set). */
/** The two ends of a door's or window's opening along its wall: a door from its hinge, a window about its middle. */
export function fixtureOpening(f: Pick<Fixture, "kind" | "position" | "rotationDeg" | "widthMm">): [Point, Point] {
  const w = f.widthMm ?? 900;
  const r = (f.rotationDeg * Math.PI) / 180;
  const d = { x: Math.cos(r), y: Math.sin(r) };
  const p = f.position;
  return f.kind === "door"
    ? [p, { x: p.x + d.x * w, y: p.y + d.y * w }]
    : [{ x: p.x - (d.x * w) / 2, y: p.y - (d.y * w) / 2 }, { x: p.x + (d.x * w) / 2, y: p.y + (d.y * w) / 2 }];
}

export function doorOpening(f: Fixture): [Point, Point] {
  return fixtureOpening(f);
}

/**
 * The openings of doors that sit on a drawn edge: a plan drawing breaks the
 * wall line there. A door counts when both ends of its opening are within
 * `tolMm` of the same edge.
 */
export function doorGaps(sketch: Sketch, tolMm: number): [Point, Point][] {
  const edges = sketch.shapes.flatMap((s) => (s.kind === "circle" ? [] : shapeEdges(s)));
  // Doors and windows both break the wall line, as on an architect's plan.
  return sketch.fixtures
    .map(fixtureOpening)
    .filter(([a, b]) => edges.some(([p, q]) => distanceToSegment(a, p, q) <= tolMm && distanceToSegment(b, p, q) <= tolMm));
}

/**
 * The SVG transform for a door or window drawn at `c` (screen) with its width
 * `w` along +x: rotated about its hinge (a window's middle), then any flip
 * mirrors it about the middle of its opening.
 */
export function fixtureTransform(f: Pick<Fixture, "kind" | "rotationDeg" | "flipX" | "flipY">, c: Point, w: number): string {
  const rot = `rotate(${f.rotationDeg} ${c.x} ${c.y})`;
  if (!f.flipX && !f.flipY) return rot;
  const mx = c.x + (f.kind === "door" ? w / 2 : 0);
  return `${rot} translate(${mx} ${c.y}) scale(${f.flipX ? -1 : 1} ${f.flipY ? -1 : 1}) translate(${-mx} ${-c.y})`;
}
