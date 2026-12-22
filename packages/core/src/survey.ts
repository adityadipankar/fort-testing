import { distanceToSegment, fixtureOpening, normaliseRect, pointInShape, shapeBounds, shapeEdges, shapeVertices, translatePoint } from "./geometry";
import type { Annotation, Area, AreaKind, DeviceObject, Fixture, MediaRef, Point, RoomDesign, Shape, SketchBackground } from "./model";
import { coverageOf } from "./coverage";
import { getObjectType } from "./objectTypes";
import { nextName, nextRef } from "./ops";

/**
 * Pure edits to a room survey (the sketch drawn on site), shared by the
 * Rigg Survey app and the desktop survey editor. Each returns a new design
 * (for undo/redo).
 */

export type NewId = () => string;

const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** True for a name the app made up from `base` ("Wall" or "Wall 3"), so it can be replaced freely. */
export function isDefaultName(name: string, base: string): boolean {
  return new RegExp(`^${escape(base)}( \\d+)?$`, "i").test(name.trim());
}

export function defaultObjectName(d: RoomDesign, objectType: string, exceptId?: string): string {
  return nextName(getObjectType(objectType)?.label ?? "Object", d.objects.filter((o) => o.id !== exceptId).map((o) => o.name));
}

export function addShape(d: RoomDesign, shape: Shape): RoomDesign {
  return { ...d, sketch: { ...d.sketch, shapes: [...d.sketch.shapes, shape] } };
}

/** A closed shape becomes an area (wall / floor / ceiling …). */
export function addAreaForShape(d: RoomDesign, shapeId: string, kind: AreaKind, name: string, newId: NewId): { design: RoomDesign; area: Area } {
  const area: Area = { id: newId(), name, kind, shapeId, notes: "" };
  return { design: { ...d, areas: [...d.areas, area] }, area };
}

export function areaForShape(d: RoomDesign, shapeId: string): Area | undefined {
  return d.areas.find((a) => a.shapeId === shapeId);
}

/**
 * Turn an area back into a plain drawn shape (a table, a pillar): the outline
 * stays but it is no longer an area, so it gets no name tag and starts no
 * flowmap area. Devices that were in it join the area underneath, or sit loose
 * in the room when there is none. Unchanged when the shape isn't an area.
 */
export function shapeToObject(d: RoomDesign, shapeId: string): RoomDesign {
  const area = areaForShape(d, shapeId);
  if (!area) return d;
  const rest: RoomDesign = { ...d, areas: d.areas.filter((a) => a.id !== area.id) };
  return {
    ...rest,
    objects: d.objects.map((o) => {
      if (o.placement.kind !== "area" || o.placement.areaId !== area.id) return o;
      const position = o.placement.position;
      if (!position) return { ...o, placement: { kind: "room" } };
      const under = areaAt(rest, position);
      return { ...o, placement: under ? { kind: "area", areaId: under.id, position } : { kind: "room", position } };
    }),
  };
}

/** The area whose shape contains p; the smallest one wins when shapes overlap. */
export function areaAt(d: RoomDesign, p: Point): Area | undefined {
  let best: { area: Area; size: number } | undefined;
  for (const area of d.areas) {
    const shape = d.sketch.shapes.find((s) => s.id === area.shapeId);
    if (!shape || !pointInShape(p, shape)) continue;
    const b = shapeBounds(shape);
    const size = (b.maxX - b.minX) * (b.maxY - b.minY);
    if (!best || size < best.size) best = { area, size };
  }
  return best?.area;
}

/** Where an object sits on the sketch: in an area or loose in the room ("Room (no area)"); racked objects have no spot. */
export function objectPosition(o: DeviceObject): Point | undefined {
  return o.placement.kind === "area" || o.placement.kind === "room" ? o.placement.position : undefined;
}

/** Objects placed in the room but in no area (or in an area that no longer exists), listed as "Room (no area)". */
export function looseObjects(d: RoomDesign): DeviceObject[] {
  const ids = new Set(d.areas.map((a) => a.id));
  return d.objects.filter((o) => o.placement.kind === "room" || (o.placement.kind === "area" && !ids.has(o.placement.areaId)));
}

/** Room left around objects when an area is fitted to them: a symbol's half-width (320 mm) plus clearance. */
export const AREA_FIT_PAD_MM = 500;

/**
 * Snap a rectangle area's corner to the objects inside it (a double-tap on the
 * corner handle): the two edges that meet at that corner move to hug the
 * objects, `pad` mm out; the opposite corner stays put. Corners are 0..3 =
 * top-left, top-right, bottom-right, bottom-left. Returns the design unchanged
 * for an empty area, a shape that isn't an area's rectangle, or a snap that
 * would turn the rectangle inside out.
 */
export function fitAreaCorner(d: RoomDesign, shapeId: string, corner: number, pad = AREA_FIT_PAD_MM): RoomDesign {
  const shape = d.sketch.shapes.find((s) => s.id === shapeId);
  const area = d.areas.find((a) => a.shapeId === shapeId);
  if (!shape || shape.kind !== "rectangle" || !area || corner < 0 || corner > 3) return d;
  const at = d.objects.flatMap((o) => (o.placement.kind === "area" && o.placement.areaId === area.id && o.placement.position ? [o.placement.position] : []));
  if (!at.length) return d;
  const xs = at.map((p) => p.x);
  const ys = at.map((p) => p.y);
  const opposite = shapeVertices(shape)[(corner + 2) % 4]!;
  const left = corner === 0 || corner === 3;
  const top = corner === 0 || corner === 1;
  const x = left ? Math.min(...xs) - pad : Math.max(...xs) + pad;
  const y = top ? Math.min(...ys) - pad : Math.max(...ys) + pad;
  if ((left ? x >= opposite.x : x <= opposite.x) || (top ? y >= opposite.y : y <= opposite.y)) return d;
  return { ...d, sketch: { ...d.sketch, shapes: d.sketch.shapes.map((s) => (s.id === shapeId ? { ...s, points: normaliseRect(opposite, { x, y }) } : s)) } };
}

/** Place an object where it was tapped: in the area under it, or loose in the room when there is none. */
export function placeObject(
  d: RoomDesign,
  objectType: string,
  position: Point,
  newId: NewId,
): { design: RoomDesign; object: DeviceObject } | { error: string } {
  const area = areaAt(d, position);
  const type = getObjectType(objectType);
  const object: DeviceObject = {
    id: newId(),
    ref: nextRef(d, type?.refPrefix ?? "OB"),
    name: defaultObjectName(d, objectType),
    objectType,
    placement: area ? { kind: "area", areaId: area.id, position } : { kind: "room", position },
    mount: type?.defaultMount,
    notes: "",
    media: [],
    bomQuantity: 1,
    ports: [],
  };
  return { design: { ...d, objects: [...d.objects, object] }, object };
}

/** Move an object; it joins whichever area it is dropped in, or sits loose in the room outside every area. */
export function moveObject(d: RoomDesign, objectId: string, position: Point): RoomDesign {
  const area = areaAt(d, position);
  return {
    ...d,
    objects: d.objects.map((o) => {
      if (o.id !== objectId || o.placement.kind === "rack") return o;
      return { ...o, placement: area ? { kind: "area", areaId: area.id, position } : { kind: "room", position } };
    }),
  };
}

export function duplicateObject(d: RoomDesign, objectId: string, newId: NewId, offset = 400): RoomDesign {
  const src = d.objects.find((o) => o.id === objectId);
  if (!src || src.placement.kind === "rack") return d;
  const type = getObjectType(src.objectType);
  const pos = src.placement.position ? translatePoint(src.placement.position, offset, 0) : undefined;
  const copy: DeviceObject = {
    ...structuredClone(src),
    id: newId(),
    locked: undefined,
    ref: nextRef(d, type?.refPrefix ?? src.ref.split("-")[0] ?? "OB"),
    // "Speaker 2" copies as "Speaker 3"; "Main display" as "Main display 1".
    name: nextName(src.name.replace(/ \d+$/, "") || "Object", d.objects.map((o) => o.name)),
    media: [],
    placement: { ...src.placement, position: pos },
  };
  return { ...d, objects: [...d.objects, copy] };
}

/** Something on the sketch that can be duplicated. */
export type SketchItem = { kind: "object" | "shape" | "fixture" | "annotation"; id: string };

/**
 * Duplicate anything on the sketch, the copy (dx, dy) mm from the original
 * (⌘D, or ⌥/Alt while dragging). An area's copy is a new area with copies of
 * its objects and of the doors, windows and notes on it. Null: nothing to copy.
 */
export function duplicateSketchItem(d: RoomDesign, item: SketchItem, newId: (prefix: string) => string, dx = 0, dy = 0): { design: RoomDesign; item: SketchItem } | null {
  const move = (p: Point) => translatePoint(p, dx, dy);
  const copyObject = (from: RoomDesign, id: string, areaId?: string): RoomDesign => {
    const next = duplicateObject(from, id, () => newId("ob"), 0);
    if (next === from) return from;
    const copy = next.objects[next.objects.length - 1]!;
    const at = copy.placement.kind === "rack" ? undefined : copy.placement.position;
    const placed: DeviceObject = areaId ? { ...copy, placement: { kind: "area", areaId, position: at && move(at) } } : copy;
    const out = { ...next, objects: [...next.objects.slice(0, -1), placed] };
    return areaId || !at ? out : moveObject(out, copy.id, move(at));
  };
  if (item.kind === "object") {
    const design = copyObject(d, item.id);
    return design === d ? null : { design, item: { kind: "object", id: design.objects[design.objects.length - 1]!.id } };
  }
  if (item.kind === "fixture") {
    const f = d.sketch.fixtures.find((x) => x.id === item.id);
    if (!f) return null;
    const id = newId("fx");
    return { design: addFixture(d, { ...f, id, position: move(f.position) }), item: { kind: "fixture", id } };
  }
  if (item.kind === "annotation") {
    const a = d.sketch.annotations.find((x) => x.id === item.id);
    if (!a) return null;
    const id = newId("an");
    return { design: { ...d, sketch: { ...d.sketch, annotations: [...d.sketch.annotations, { ...a, id, position: move(a.position) }] } }, item: { kind: "annotation", id } };
  }
  const shape = d.sketch.shapes.find((s) => s.id === item.id);
  if (!shape) return null;
  const id = newId("shp");
  const on = attachedToShape(shape);
  let next: RoomDesign = {
    ...d,
    sketch: {
      ...d.sketch,
      shapes: [...d.sketch.shapes, { ...shape, id, points: shape.points.map(move) }],
      fixtures: [...d.sketch.fixtures, ...d.sketch.fixtures.filter((f) => on(f.position)).map((f) => ({ ...f, id: newId("fx"), position: move(f.position) }))],
      annotations: [...d.sketch.annotations, ...d.sketch.annotations.filter((a) => on(a.position)).map((a) => ({ ...a, id: newId("an"), position: move(a.position) }))],
    },
  };
  const area = areaForShape(d, shape.id);
  if (area) {
    const areaId = newId("ar");
    const name = nextName(area.name.replace(/\s+\d+$/, "") || area.name, d.areas.map((a) => a.name));
    next = { ...next, areas: [...next.areas, { ...area, id: areaId, name, shapeId: id }] };
    for (const o of d.objects) if (o.placement.kind === "area" && o.placement.areaId === area.id) next = copyObject(next, o.id, areaId);
  }
  return { design: next, item: { kind: "shape", id } };
}

export function deleteObject(d: RoomDesign, objectId: string): RoomDesign {
  return {
    ...d,
    objects: d.objects.filter((o) => o.id !== objectId),
    connections: d.connections.filter((c) => c.from.objectId !== objectId && c.to.objectId !== objectId),
    comments: d.comments.filter((c) => !(c.target.kind === "object" && c.target.objectId === objectId)),
  };
}

export function addMedia(d: RoomDesign, objectId: string, media: MediaRef): RoomDesign {
  return { ...d, objects: d.objects.map((o) => (o.id === objectId ? { ...o, media: [...o.media, media] } : o)) };
}

export function removeMedia(d: RoomDesign, objectId: string, mediaId: string): RoomDesign {
  return {
    ...d,
    objects: d.objects.map((o) => (o.id === objectId ? { ...o, media: o.media.filter((m) => m.id !== mediaId) } : o)),
  };
}

/** Move a shape together with the objects, fixtures and notes inside it. */
export function moveShape(d: RoomDesign, shapeId: string, dx: number, dy: number): RoomDesign {
  const shape = d.sketch.shapes.find((s) => s.id === shapeId);
  if (!shape) return d;
  const area = areaForShape(d, shapeId);
  // Doors and windows on its walls, and notes on or in it, go with it.
  const inside = attachedToShape(shape);
  return {
    ...d,
    sketch: {
      ...d.sketch,
      shapes: d.sketch.shapes.map((s) =>
        s.id === shapeId ? { ...s, points: s.points.map((p) => translatePoint(p, dx, dy)) } : s,
      ),
      fixtures: d.sketch.fixtures.map((f) => (inside(f.position) ? { ...f, position: translatePoint(f.position, dx, dy) } : f)),
      annotations: d.sketch.annotations.map((a) =>
        inside(a.position) ? { ...a, position: translatePoint(a.position, dx, dy) } : a,
      ),
    },
    objects: d.objects.map((o) =>
      o.placement.kind === "area" && o.placement.areaId === area?.id && o.placement.position
        ? { ...o, placement: { ...o.placement, position: translatePoint(o.placement.position, dx, dy) } }
        : o,
    ),
  };
}

/** A turn shown with its direction: "+25°", "−12.5°", "0°". */
export function formatTurn(deg: number): string {
  const n = normaliseDeg(deg);
  const signed = n > 180 ? n - 360 : n;
  if (!signed) return "0°";
  const abs = Math.abs(signed);
  return `${signed > 0 ? "+" : "−"}${Number.isInteger(abs) ? abs : abs.toFixed(1)}°`;
}

/** The point a shape turns about: a circle's centre, else the middle of its bounds. */
export function shapePivot(s: Shape): Point {
  if (s.kind === "circle") return s.points[0]!;
  const b = shapeBounds(s);
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
}

function turnPoint(p: Point, c: Point, deg: number): Point {
  const a = (deg * Math.PI) / 180;
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  // Clockwise on screen (y down), the same sense as an object's rotationDeg.
  return { x: c.x + dx * Math.cos(a) - dy * Math.sin(a), y: c.y + dx * Math.sin(a) + dy * Math.cos(a) };
}

/**
 * Turn a shape by `deltaDeg` (clockwise) about its middle. A rectangle becomes
 * a closed four-point polygon, since a rectangle is kept as two corners. Like
 * moving an area, what is in it turns with it: its objects (which also face
 * round by the same amount), and the doors, windows and notes inside.
 */
export function rotateShape(d: RoomDesign, shapeId: string, deltaDeg: number): RoomDesign {
  const shape = d.sketch.shapes.find((s) => s.id === shapeId);
  if (!shape || !normaliseDeg(deltaDeg)) return d;
  const c = shapePivot(shape);
  const area = areaForShape(d, shapeId);
  const inside = (p: Point) => pointInShape(p, shape);
  const turned: Shape =
    shape.kind === "rectangle"
      ? { ...shape, kind: "polygon", closed: true, points: shapeVertices(shape).map((p) => turnPoint(p, c, deltaDeg)) }
      : { ...shape, points: shape.points.map((p) => turnPoint(p, c, deltaDeg)) };
  let next: RoomDesign = {
    ...d,
    sketch: {
      ...d.sketch,
      shapes: d.sketch.shapes.map((s) => (s.id === shapeId ? turned : s)),
      fixtures: d.sketch.fixtures.map((f) => (inside(f.position) ? { ...f, position: turnPoint(f.position, c, deltaDeg), rotationDeg: normaliseDeg(f.rotationDeg + deltaDeg) } : f)),
      annotations: d.sketch.annotations.map((a) => (inside(a.position) ? { ...a, position: turnPoint(a.position, c, deltaDeg) } : a)),
    },
    objects: d.objects.map((o) =>
      o.placement.kind === "area" && o.placement.areaId === area?.id && o.placement.position
        ? { ...o, placement: { ...o.placement, position: turnPoint(o.placement.position, c, deltaDeg) } }
        : o,
    ),
  };
  for (const o of next.objects)
    if (o.placement.kind === "area" && o.placement.areaId === area?.id && o.placement.position) next = setObjectRotation(next, o.id, (o.rotationDeg ?? 0) + deltaDeg);
  return next;
}

export function setEdgeLength(d: RoomDesign, shapeId: string, edgeIndex: number, mm: number | null): RoomDesign {
  return {
    ...d,
    sketch: {
      ...d.sketch,
      shapes: d.sketch.shapes.map((s) => {
        if (s.id !== shapeId) return s;
        const edgeLengthsMm = { ...s.edgeLengthsMm };
        if (mm === null) delete edgeLengthsMm[String(edgeIndex)];
        else edgeLengthsMm[String(edgeIndex)] = mm;
        return { ...s, edgeLengthsMm };
      }),
    },
  };
}

/** Delete a shape, its area and everything placed in that area. */
export function deleteShape(d: RoomDesign, shapeId: string): RoomDesign {
  const area = areaForShape(d, shapeId);
  let next: RoomDesign = {
    ...d,
    sketch: { ...d.sketch, shapes: d.sketch.shapes.filter((s) => s.id !== shapeId) },
    areas: d.areas.filter((a) => a.id !== area?.id),
  };
  if (area)
    for (const o of d.objects)
      if (o.placement.kind === "area" && o.placement.areaId === area.id) next = deleteObject(next, o.id);
  return next;
}

export function addFixture(d: RoomDesign, fixture: Fixture): RoomDesign {
  return { ...d, sketch: { ...d.sketch, fixtures: [...d.sketch.fixtures, fixture] } };
}

export function moveFixture(d: RoomDesign, id: string, position: Point): RoomDesign {
  return { ...d, sketch: { ...d.sketch, fixtures: d.sketch.fixtures.map((f) => (f.id === id ? { ...f, position } : f)) } };
}

/** Rotating an object snaps to steps of this many degrees. */
export const ROTATION_STEP_DEG = 22.5;
/** Angles that pull harder than the step, so right angles and diagonals stay easy to reach. */
export const ROTATION_SNAP_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315] as const;
/** How close (degrees) a free angle has to come to one of ROTATION_SNAP_ANGLES to land on it. */
export const ROTATION_SNAP_PULL_DEG = 5;

/** An angle in [0, 360), rounded to a tenth of a degree. */
export function normaliseDeg(deg: number): number {
  const n = ((deg % 360) + 360) % 360;
  return Math.round(n * 10) / 10 % 360;
}

/** A free rotation snapped: to the nearest right angle or diagonal when close, otherwise to the nearest step. */
export function snapRotation(deg: number, step = ROTATION_STEP_DEG): number {
  const n = normaliseDeg(deg);
  for (const a of [...ROTATION_SNAP_ANGLES, 360]) if (Math.abs(n - a) <= ROTATION_SNAP_PULL_DEG) return a % 360;
  // Steps are counted both ways from 0 (360 isn't a whole number of 12.5° steps), so -12.5° is 347.5°.
  const signed = n > 180 ? n - 360 : n;
  return normaliseDeg(Math.round(signed / step) * step);
}

/** "45°", "12.5°": how a rotation reads on screen. */
export function formatRotation(deg: number): string {
  const n = normaliseDeg(deg);
  return `${Number.isInteger(n) ? n : n.toFixed(1)}°`;
}

/**
 * Turn an object to face `deg` (clockwise from up). A speaker's or camera's
 * coverage turns with it, so the cone keeps pointing out of its front.
 */
export function setObjectRotation(d: RoomDesign, id: string, deg: number): RoomDesign {
  const to = normaliseDeg(deg);
  return {
    ...d,
    objects: d.objects.map((o) => {
      if (o.id !== id) return o;
      const delta = to - (o.rotationDeg ?? 0);
      const next: DeviceObject = { ...o, rotationDeg: to || undefined };
      const cov = coverageOf(o);
      if (cov && cov.shape === "cone" && delta) next.coverage = { ...o.coverage, directionDeg: normaliseDeg(cov.directionDeg + delta) };
      return next;
    }),
  };
}

/** Turn an object by a fixed amount, e.g. the 90° button. */
export function rotateObject(d: RoomDesign, id: string, deltaDeg = 90): RoomDesign {
  const o = d.objects.find((x) => x.id === id);
  return o ? setObjectRotation(d, id, (o.rotationDeg ?? 0) + deltaDeg) : d;
}

export function rotateFixture(d: RoomDesign, id: string, deltaDeg = 90): RoomDesign {
  return {
    ...d,
    sketch: {
      ...d.sketch,
      fixtures: d.sketch.fixtures.map((f) => (f.id === id ? { ...f, rotationDeg: (f.rotationDeg + deltaDeg) % 360 } : f)),
    },
  };
}

export function deleteFixture(d: RoomDesign, id: string): RoomDesign {
  return { ...d, sketch: { ...d.sketch, fixtures: d.sketch.fixtures.filter((f) => f.id !== id) } };
}

export function addAnnotation(d: RoomDesign, annotation: Annotation): RoomDesign {
  return { ...d, sketch: { ...d.sketch, annotations: [...d.sketch.annotations, annotation] } };
}

export function updateAnnotation(d: RoomDesign, id: string, patch: Partial<Omit<Annotation, "id">>): RoomDesign {
  return {
    ...d,
    sketch: { ...d.sketch, annotations: d.sketch.annotations.map((a) => (a.id === id ? { ...a, ...patch } : a)) },
  };
}

export function deleteAnnotation(d: RoomDesign, id: string): RoomDesign {
  return { ...d, sketch: { ...d.sketch, annotations: d.sketch.annotations.filter((a) => a.id !== id) } };
}

/** Undo / redo over whole-document snapshots. */
export interface History {
  past: RoomDesign[];
  present: RoomDesign;
  future: RoomDesign[];
}

const HISTORY_LIMIT = 100;

export const historyOf = (d: RoomDesign): History => ({ past: [], present: d, future: [] });

export function commit(h: History, next: RoomDesign): History {
  if (next === h.present) return h;
  return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: next, future: [] };
}

export function undo(h: History): History {
  const prev = h.past[h.past.length - 1];
  if (!prev) return h;
  return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] };
}

export function redo(h: History): History {
  const [next, ...rest] = h.future;
  if (!next) return h;
  return { past: [...h.past, h.present], present: next, future: rest };
}

// ---------------------------------------------------------------------------
// Imported floor plan (background)
// ---------------------------------------------------------------------------

/** Until someone sets the scale, a new plan is laid out this wide. */
export const UNSCALED_PLAN_WIDTH_MM = 20000;

/**
 * Put an imported plan under the sketch (replacing any earlier one). It keeps
 * the old plan's place and scale when there was one; otherwise it is laid out
 * UNSCALED_PLAN_WIDTH_MM wide, centred on what is drawn (or at the origin).
 */
export function setBackground(
  d: RoomDesign,
  file: { key: string; name: string; page?: number; widthPx: number; heightPx: number },
): RoomDesign {
  const prev = d.sketch.background;
  let origin: Point = { x: 0, y: 0 };
  let mmPerPx = UNSCALED_PLAN_WIDTH_MM / file.widthPx;
  if (prev) {
    origin = prev.origin;
    // Same real width as before, so a re-exported plan of the same drawing lines up.
    mmPerPx = (prev.widthPx * prev.mmPerPx) / file.widthPx;
  } else if (d.sketch.shapes.length) {
    const xs = d.sketch.shapes.flatMap((s) => [shapeBounds(s).minX, shapeBounds(s).maxX]);
    const ys = d.sketch.shapes.flatMap((s) => [shapeBounds(s).minY, shapeBounds(s).maxY]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    origin = { x: cx - (file.widthPx * mmPerPx) / 2, y: cy - (file.heightPx * mmPerPx) / 2 };
  }
  const background: SketchBackground = {
    key: file.key,
    name: file.name,
    ...(file.page ? { page: file.page } : {}),
    widthPx: file.widthPx,
    heightPx: file.heightPx,
    origin,
    mmPerPx,
    scaled: prev?.scaled ?? false,
    opacity: prev?.opacity ?? 0.6,
    locked: true,
  };
  return { ...d, sketch: { ...d.sketch, background } };
}

export function updateBackground(d: RoomDesign, patch: Partial<Omit<SketchBackground, "key">>): RoomDesign {
  const bg = d.sketch.background;
  if (!bg) return d;
  return { ...d, sketch: { ...d.sketch, background: { ...bg, ...patch } } };
}

export function removeBackground(d: RoomDesign): RoomDesign {
  if (!d.sketch.background) return d;
  return { ...d, sketch: { ...d.sketch, background: null } };
}

/** The plan's corners in plan millimetres. */
export function backgroundBounds(bg: SketchBackground): { minX: number; minY: number; maxX: number; maxY: number } {
  return { minX: bg.origin.x, minY: bg.origin.y, maxX: bg.origin.x + bg.widthPx * bg.mmPerPx, maxY: bg.origin.y + bg.heightPx * bg.mmPerPx };
}

const scaleAbout = (p: Point, about: Point, k: number): Point => ({ x: about.x + (p.x - about.x) * k, y: about.y + (p.y - about.y) * k });

/**
 * Set the plan's scale: `a` and `b` (picked on the plan, in plan mm) are
 * really `realMm` apart. The plan is resized about `a`, so that point stays
 * put. With `withSketch`, what is drawn on the plan (outlines, objects, doors,
 * windows, notes) is resized with it, so it stays on the same spots of the
 * drawing; typed measurements are kept as they are.
 */
export function calibrateBackground(d: RoomDesign, a: Point, b: Point, realMm: number, withSketch: boolean): RoomDesign {
  const bg = d.sketch.background;
  const now = Math.hypot(b.x - a.x, b.y - a.y);
  if (!bg || now <= 0 || !(realMm > 0)) return d;
  const k = realMm / now;
  const background: SketchBackground = { ...bg, origin: scaleAbout(bg.origin, a, k), mmPerPx: bg.mmPerPx * k, scaled: true };
  if (!withSketch) return { ...d, sketch: { ...d.sketch, background } };
  const s = (p: Point) => scaleAbout(p, a, k);
  return {
    ...d,
    sketch: {
      ...d.sketch,
      background,
      shapes: d.sketch.shapes.map((x) => ({ ...x, points: x.points.map(s) })),
      fixtures: d.sketch.fixtures.map((f) => ({ ...f, position: s(f.position) })),
      annotations: d.sketch.annotations.map((n) => ({ ...n, position: s(n.position) })),
    },
    objects: d.objects.map((o) =>
      (o.placement.kind === "area" || o.placement.kind === "room") && o.placement.position
        ? { ...o, placement: { ...o.placement, position: s(o.placement.position) } }
        : o,
    ),
  };
}

/** Whether anything is drawn that a new scale could move. */
export function sketchHasContent(d: RoomDesign): boolean {
  return d.sketch.shapes.length + d.sketch.fixtures.length + d.sketch.annotations.length > 0 || d.objects.some((o) => !!objectPosition(o));
}

/**
 * Older app builds drop fields they don't know when they save a sketch: the
 * floor plan and object coverage. Put back what the saved copy has where the
 * incoming one says nothing at all (a deliberate removal is an explicit null,
 * or coverage set to something).
 */
export function keepNewerSketchFields(saved: RoomDesign, incoming: RoomDesign): RoomDesign {
  let out = incoming;
  if (incoming.sketch.background === undefined && saved.sketch.background)
    out = { ...out, sketch: { ...out.sketch, background: saved.sketch.background } };
  // An older build doesn't know the sketch's unit either.
  if (incoming.sketch.unit === undefined && saved.sketch.unit) out = { ...out, sketch: { ...out.sketch, unit: saved.sketch.unit } };
  if (incoming.sketch.guides === undefined && saved.sketch.guides) out = { ...out, sketch: { ...out.sketch, guides: saved.sketch.guides } };
  // Nor pictures placed on the sketch or the flowmap.
  if (incoming.sketch.images === undefined && saved.sketch.images) out = { ...out, sketch: { ...out.sketch, images: saved.sketch.images } };
  if (incoming.mapImages === undefined && saved.mapImages) out = { ...out, mapImages: saved.mapImages };
  // Nor a door's or window's flips (a newer build always writes them once set, false included).
  const flips = new Map(saved.sketch.fixtures.filter((f) => f.flipX !== undefined || f.flipY !== undefined).map((f) => [f.id, f]));
  if (flips.size && out.sketch.fixtures.some((f) => f.flipX === undefined && f.flipY === undefined && flips.has(f.id)))
    out = {
      ...out,
      sketch: {
        ...out.sketch,
        fixtures: out.sketch.fixtures.map((f) => {
          const s = f.flipX === undefined && f.flipY === undefined ? flips.get(f.id) : undefined;
          return s ? { ...f, flipX: s.flipX, flipY: s.flipY } : f;
        }),
      },
    };
  const kept = new Map(saved.objects.filter((o) => o.coverage).map((o) => [o.id, o.coverage!]));
  if (kept.size && out.objects.some((o) => o.coverage === undefined && kept.has(o.id)))
    out = { ...out, objects: out.objects.map((o) => (o.coverage === undefined && kept.has(o.id) ? { ...o, coverage: kept.get(o.id) } : o)) };
  return out;
}

/** A project's initials for sketch names: the first letter of each word, "Frankfurt HQ Refit" → "FHR". */
export function projectInitials(name: string): string {
  const letters = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => w[0]!.toUpperCase());
  return letters.slice(0, 4).join("") || "P";
}

/** The next free default sketch name in a project: "FHR Sketch 01", "FHR Sketch 02", … */
export function nextSketchName(projectName: string, taken: string[]): string {
  const initials = projectInitials(projectName);
  const used = new Set(taken.map((n) => n.toLowerCase()));
  for (let n = taken.length + 1; ; n++) {
    const name = `${initials} Sketch ${String(n).padStart(2, "0")}`;
    if (!used.has(name.toLowerCase())) return name;
  }
}

/**
 * The default code for a new room: the first two letters or digits of its name, upper-cased, a hyphen,
 * then the next running number for that prefix in the project: "Boardroom" → "BO-01", then "BO-02".
 * Codes already taken (any case) are skipped, so the result is unique within the project.
 */
export function nextRoomCode(roomName: string, taken: string[]): string {
  const prefix = (roomName.match(/[\p{L}\p{N}]/gu) ?? []).slice(0, 2).join("").toUpperCase() || "RM";
  const used = new Set(taken.map((c) => c.trim().toUpperCase()).filter(Boolean));
  let n = 0;
  for (const c of used) {
    const m = c.startsWith(`${prefix}-`) ? /^\d+$/.exec(c.slice(prefix.length + 1)) : null;
    if (m) n = Math.max(n, Number(m[0]));
  }
  for (n += 1; ; n++) {
    const code = `${prefix}-${String(n).padStart(2, "0")}`;
    if (!used.has(code)) return code;
  }
}

/** How near an outline a door, window or note may sit (outside it) and still flip with it, in mm. */
const FLIP_EDGE_TOL_MM = 150;

/** Whether a point (a door's hinge, a window's middle, a note) belongs with a shape: inside it or on one of its walls. */
export function attachedToShape(shape: Shape): (p: Point) => boolean {
  const edges = shape.kind === "circle" ? [] : shapeEdges(shape);
  return (p) => pointInShape(p, shape) || edges.some(([a, b]) => distanceToSegment(p, a, b) <= FLIP_EDGE_TOL_MM);
}

/** Which way to flip: "x" mirrors left–right (Flip horizontal), "y" top–bottom (Flip vertical). */
export type FlipAxis = "x" | "y";

/** Flip a door or window in place: horizontally it hinges at its other end, vertically it swings to the other side. */
export function flipFixture(d: RoomDesign, id: string, axis: FlipAxis): RoomDesign {
  return {
    ...d,
    sketch: {
      ...d.sketch,
      fixtures: d.sketch.fixtures.map((f) => (f.id !== id ? f : axis === "x" ? { ...f, flipX: !f.flipX } : { ...f, flipY: !f.flipY })),
    },
  };
}

const mirrorPoint = (p: Point, c: Point, axis: FlipAxis): Point => (axis === "x" ? { x: 2 * c.x - p.x, y: p.y } : { x: p.x, y: 2 * c.y - p.y });
/** A heading in degrees clockwise from up, mirrored. */
const mirrorHeading = (deg: number, axis: FlipAxis) => normaliseDeg(axis === "x" ? -deg : 180 - deg);

/**
 * Mirror a drawn shape about its middle, horizontally or vertically. What is
 * in it (or on its edges) is mirrored with it: its objects (their facing and
 * coverage too), doors and windows (which then swing the mirrored way) and
 * notes. A rectangle stays a rectangle, keeping each side's measured length.
 */
export function flipShape(d: RoomDesign, shapeId: string, axis: FlipAxis): RoomDesign {
  const shape = d.sketch.shapes.find((s) => s.id === shapeId);
  if (!shape) return d;
  const c = shapePivot(shape);
  const area = areaForShape(d, shapeId);
  const near = attachedToShape(shape);
  const m = (p: Point) => mirrorPoint(p, c, axis);
  let flipped: Shape;
  if (shape.kind === "rectangle") {
    const [a, b] = shape.points as [Point, Point];
    // Sides are top, right, bottom, left: a left–right flip swaps right and left, a top–bottom one top and bottom.
    const swap: Record<number, number> = axis === "x" ? { 1: 3, 3: 1 } : { 0: 2, 2: 0 };
    const lengths = Object.fromEntries(Object.entries(shape.edgeLengthsMm).map(([k, v]) => [String(swap[Number(k)] ?? k), v]));
    flipped = { ...shape, points: normaliseRect(m(a), m(b)), edgeLengthsMm: lengths };
  } else flipped = { ...shape, points: shape.points.map(m) };
  const flipFix = (f: Fixture): Fixture => {
    const r = (f.rotationDeg * Math.PI) / 180;
    // A fixture's rotation turns its width off +x (clockwise); mirror its hinge and direction, and it swings the other way.
    const dir = axis === "x" ? { x: -Math.cos(r), y: Math.sin(r) } : { x: Math.cos(r), y: -Math.sin(r) };
    const deg = normaliseDeg((Math.atan2(dir.y, dir.x) * 180) / Math.PI);
    return { ...f, position: m(f.position), rotationDeg: Math.round(deg * 1000) / 1000, flipY: !f.flipY };
  };
  return {
    ...d,
    sketch: {
      ...d.sketch,
      shapes: d.sketch.shapes.map((s) => (s.id === shapeId ? flipped : s)),
      fixtures: d.sketch.fixtures.map((f) => (near(f.position) ? flipFix(f) : f)),
      annotations: d.sketch.annotations.map((a) => (near(a.position) ? { ...a, position: m(a.position) } : a)),
    },
    objects: d.objects.map((o) => {
      if (!(o.placement.kind === "area" && o.placement.areaId === area?.id && o.placement.position)) return o;
      const next: DeviceObject = { ...o, placement: { ...o.placement, position: m(o.placement.position) } };
      if (o.rotationDeg !== undefined) next.rotationDeg = mirrorHeading(o.rotationDeg, axis);
      if (o.coverage?.directionDeg !== undefined) next.coverage = { ...o.coverage, directionDeg: mirrorHeading(o.coverage.directionDeg, axis) };
      return next;
    }),
  };
}

/** The narrowest a door or window can be made, in mm. */
export const MIN_FIXTURE_WIDTH_MM = 300;

function withOpening(f: Fixture, a: Point, b: Point): Fixture {
  const widthMm = Math.round(Math.hypot(b.x - a.x, b.y - a.y));
  return { ...f, widthMm, position: f.kind === "door" ? a : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
}

/**
 * Drag one end of a door's or window's opening (0 = start, 1 = end) towards
 * `to`: the other end stays put and it stays on its line, so it stays on its wall.
 * Widths go in 10 mm steps. `fromCentre` (⌥/Alt): its middle stays put and
 * both ends move instead.
 */
export function resizeFixture(d: RoomDesign, id: string, end: 0 | 1, to: Point, fromCentre = false): RoomDesign {
  const f = d.sketch.fixtures.find((x) => x.id === id);
  if (!f) return d;
  const [a, b] = fixtureOpening(f);
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  if (fromCentre) {
    const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const half = ((to.x - c.x) * u.x + (to.y - c.y) * u.y) * (end === 1 ? 1 : -1);
    const w = Math.max(MIN_FIXTURE_WIDTH_MM, Math.round((2 * half) / 10) * 10);
    const next = withOpening(f, { x: c.x - (u.x * w) / 2, y: c.y - (u.y * w) / 2 }, { x: c.x + (u.x * w) / 2, y: c.y + (u.y * w) / 2 });
    return { ...d, sketch: { ...d.sketch, fixtures: d.sketch.fixtures.map((x) => (x.id === id ? next : x)) } };
  }
  const fixed = end === 1 ? a : b;
  const along = ((to.x - fixed.x) * u.x + (to.y - fixed.y) * u.y) * (end === 1 ? 1 : -1);
  const w = Math.max(MIN_FIXTURE_WIDTH_MM, Math.round(along / 10) * 10);
  const next = end === 1 ? withOpening(f, a, { x: a.x + u.x * w, y: a.y + u.y * w }) : withOpening(f, { x: b.x - u.x * w, y: b.y - u.y * w }, b);
  return { ...d, sketch: { ...d.sketch, fixtures: d.sketch.fixtures.map((x) => (x.id === id ? next : x)) } };
}

/** Set a door's or window's width: a door keeps its hinge, a window its middle. */
export function setFixtureWidth(d: RoomDesign, id: string, mm: number): RoomDesign {
  const widthMm = Math.max(MIN_FIXTURE_WIDTH_MM, Math.round(mm));
  return { ...d, sketch: { ...d.sketch, fixtures: d.sketch.fixtures.map((x) => (x.id === id ? { ...x, widthMm } : x)) } };
}

/**
 * Where a new door or window dropped at `p` goes: onto the nearest wall (an
 * outline's edge) within `tolMm`, centred on the drop point and turned to run
 * along it; otherwise just at `p`, square to the plan.
 */
export function fixtureOnEdge(d: RoomDesign, kind: Fixture["kind"], p: Point, widthMm: number, tolMm: number): { position: Point; rotationDeg: number } {
  let best: { dist: number; a: Point; b: Point } | null = null;
  for (const s of d.sketch.shapes) {
    if (s.kind === "circle") continue;
    for (const [a, b] of shapeEdges(s)) {
      const dist = distanceToSegment(p, a, b);
      if (dist <= tolMm && (!best || dist < best.dist)) best = { dist, a, b };
    }
  }
  if (!best) return { position: kind === "door" ? { x: p.x - widthMm / 2, y: p.y } : p, rotationDeg: 0 };
  const { a, b } = best;
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const t = Math.max(0, Math.min(len, (p.x - a.x) * u.x + (p.y - a.y) * u.y));
  const on = { x: a.x + u.x * t, y: a.y + u.y * t };
  const rotationDeg = Math.round(normaliseDeg((Math.atan2(u.y, u.x) * 180) / Math.PI) * 1000) / 1000;
  return { position: kind === "door" ? { x: on.x - (u.x * widthMm) / 2, y: on.y - (u.y * widthMm) / 2 } : on, rotationDeg };
}

/**
 * Move a door or window so its middle sits at `centre`, snapping onto the
 * nearest wall (an outline's edge) within `tolMm` and turning to run along it.
 * A fixture keeps the way it faces when the wall runs the other way, so a door
 * doesn't flip its swing as it slides. Away from every wall it just moves.
 * `wall` names the edge it snapped to ("shapeId:index"), or null.
 */
export function moveFixtureSnapped(d: RoomDesign, id: string, centre: Point, tolMm: number): { design: RoomDesign; wall: string | null } {
  const f = d.sketch.fixtures.find((x) => x.id === id);
  if (!f) return { design: d, wall: null };
  const w = f.widthMm ?? 900;
  let best: { dist: number; a: Point; b: Point; key: string } | null = null;
  for (const s of d.sketch.shapes) {
    if (s.kind === "circle") continue;
    shapeEdges(s).forEach(([a, b], i) => {
      const dist = distanceToSegment(centre, a, b);
      if (dist <= tolMm && (!best || dist < best.dist)) best = { dist, a, b, key: `${s.id}:${i}` };
    });
  }
  let mid = centre;
  let deg = f.rotationDeg;
  const found = best as { a: Point; b: Point; key: string } | null;
  if (found) {
    const { a, b } = found;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    // Keep the whole opening on the wall where it fits.
    const half = Math.min(w / 2, len / 2);
    const t = Math.max(half, Math.min(len - half, (centre.x - a.x) * u.x + (centre.y - a.y) * u.y));
    mid = { x: a.x + u.x * t, y: a.y + u.y * t };
    deg = Math.round(normaliseDeg((Math.atan2(u.y, u.x) * 180) / Math.PI) * 1000) / 1000;
    if (Math.abs(((deg - f.rotationDeg + 540) % 360) - 180) > 90) deg = normaliseDeg(deg + 180);
  }
  const r = (deg * Math.PI) / 180;
  const round = (n: number) => Math.round(n * 1000) / 1000 + 0;
  const at = f.kind === "door" ? { x: mid.x - (Math.cos(r) * w) / 2, y: mid.y - (Math.sin(r) * w) / 2 } : mid;
  const position = { x: round(at.x), y: round(at.y) };
  return {
    design: { ...d, sketch: { ...d.sketch, fixtures: d.sketch.fixtures.map((x) => (x.id === id ? { ...x, position, rotationDeg: deg } : x)) } },
    wall: found ? found.key : null,
  };
}

/**
 * Where an object that was never placed on the plan (added from a list, or on
 * mobile) starts when it is first moved: the middle of its area.
 */
export function defaultObjectPosition(d: RoomDesign, o: DeviceObject): Point | undefined {
  if (o.placement.kind !== "area") return undefined;
  const areaId = o.placement.areaId;
  const shape = d.sketch.shapes.find((s) => s.id === d.areas.find((a) => a.id === areaId)?.shapeId);
  return shape ? shapePivot(shape) : undefined;
}

/**
 * Move one selected item by (dx, dy) mm, for the arrow keys. An area takes
 * what is in it; a door or window slides along its wall (the part of the move
 * along its opening), so a nudge across the wall does nothing.
 */
export function nudgeItem(d: RoomDesign, item: { kind: "object" | "shape" | "fixture" | "annotation"; id: string }, dx: number, dy: number): RoomDesign {
  if (item.kind === "shape") return moveShape(d, item.id, dx, dy);
  if (item.kind === "object") {
    const o = d.objects.find((x) => x.id === item.id);
    const p = o && (objectPosition(o) ?? defaultObjectPosition(d, o));
    return p ? moveObject(d, item.id, { x: p.x + dx, y: p.y + dy }) : d;
  }
  if (item.kind === "fixture") {
    const f = d.sketch.fixtures.find((x) => x.id === item.id);
    if (!f) return d;
    const r = (f.rotationDeg * Math.PI) / 180;
    const along = dx * Math.cos(r) + dy * Math.sin(r);
    if (Math.abs(along) < 1e-6) return d;
    return moveFixture(d, f.id, { x: f.position.x + along * Math.cos(r), y: f.position.y + along * Math.sin(r) });
  }
  const a = d.sketch.annotations.find((x) => x.id === item.id);
  return a ? updateAnnotation(d, a.id, { position: { x: a.position.x + dx, y: a.position.y + dy } }) : d;
}

/**
 * Stretch a shape by (sx, sy) about `origin` (the opposite edge or corner of
 * its box), Figma's scale handles. Doors and windows on its walls, notes and
 * the objects in its area keep their place in it. A circle stays a circle.
 * Measured lengths no longer hold, so they are cleared.
 */
export function scaleShape(d: RoomDesign, shapeId: string, origin: Point, sx: number, sy: number): RoomDesign {
  const shape = d.sketch.shapes.find((s) => s.id === shapeId);
  if (!shape || (sx === 1 && sy === 1)) return d;
  const area = areaForShape(d, shapeId);
  const near = attachedToShape(shape);
  const sc = (p: Point): Point => ({ x: origin.x + (p.x - origin.x) * sx, y: origin.y + (p.y - origin.y) * sy });
  let points: Point[];
  if (shape.kind === "circle") {
    const [c, e] = shape.points as [Point, Point];
    const k = Math.abs(Math.abs(sx) - 1) >= Math.abs(Math.abs(sy) - 1) ? Math.abs(sx) : Math.abs(sy);
    const nc = sc(c);
    points = [nc, { x: nc.x + (e.x - c.x) * k, y: nc.y + (e.y - c.y) * k }];
  } else if (shape.kind === "rectangle") points = normaliseRect(sc(shape.points[0]!), sc(shape.points[1]!));
  else points = shape.points.map(sc);
  return {
    ...d,
    sketch: {
      ...d.sketch,
      shapes: d.sketch.shapes.map((s) => (s.id === shapeId ? { ...s, points, edgeLengthsMm: {} } : s)),
      fixtures: d.sketch.fixtures.map((f) => (near(f.position) ? { ...f, position: sc(f.position) } : f)),
      annotations: d.sketch.annotations.map((a) => (near(a.position) ? { ...a, position: sc(a.position) } : a)),
    },
    objects: d.objects.map((o) =>
      o.placement.kind === "area" && o.placement.areaId === area?.id && o.placement.position
        ? { ...o, placement: { ...o.placement, position: sc(o.placement.position) } }
        : o,
    ),
  };
}
