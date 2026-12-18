import {
  getObjectType,
  nextRef,
  type Annotation,
  type Area,
  type AreaKind,
  type DeviceObject,
  type Fixture,
  type MediaRef,
  type Point,
  type RoomDesign,
  type Shape,
} from "@signal/core";
import { pointInShape, shapeBounds, translatePoint } from "@signal/core";

/** Pure edits to a room survey. Each returns a new design (for undo/redo). */

export type NewId = () => string;

const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "Wall 1", "Wall 2"…: the first numbered name not already taken (case-insensitive). */
export function nextName(base: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((t) => t.trim().toLowerCase()));
  for (let i = 1; ; i++) if (!used.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
}

/** True for a name the app made up from `base` ("Wall" or "Wall 3"), so it can be replaced freely. */
export function isDefaultName(name: string, base: string): boolean {
  return new RegExp(`^${escape(base)}( \\d+)?$`, "i").test(name.trim());
}

export const AREA_NAME: Record<AreaKind, string> = { wall: "Wall", floor: "Floor", ceiling: "Ceiling", table: "Table", other: "Area" };

export function defaultAreaName(d: RoomDesign, kind: AreaKind, exceptId?: string): string {
  return nextName(AREA_NAME[kind], d.areas.filter((a) => a.id !== exceptId).map((a) => a.name));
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

export function updateArea(d: RoomDesign, areaId: string, patch: Partial<Omit<Area, "id">>): RoomDesign {
  return { ...d, areas: d.areas.map((a) => (a.id === areaId ? { ...a, ...patch } : a)) };
}

export function areaForShape(d: RoomDesign, shapeId: string): Area | undefined {
  return d.areas.find((a) => a.shapeId === shapeId);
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

export function placeObject(
  d: RoomDesign,
  objectType: string,
  position: Point,
  newId: NewId,
): { design: RoomDesign; object: DeviceObject } | { error: string } {
  const area = areaAt(d, position);
  if (!area) return { error: "Tap inside an area to place the object" };
  const type = getObjectType(objectType);
  const object: DeviceObject = {
    id: newId(),
    ref: nextRef(d, type?.refPrefix ?? "OB"),
    name: defaultObjectName(d, objectType),
    objectType,
    placement: { kind: "area", areaId: area.id, position },
    mount: type?.defaultMount,
    notes: "",
    media: [],
    bomQuantity: 1,
    ports: [],
  };
  return { design: { ...d, objects: [...d.objects, object] }, object };
}

export function updateObject(d: RoomDesign, objectId: string, patch: Partial<Omit<DeviceObject, "id">>): RoomDesign {
  return { ...d, objects: d.objects.map((o) => (o.id === objectId ? { ...o, ...patch } : o)) };
}

/** Move an object; it joins whichever area it is dropped in (or stays put if none). */
export function moveObject(d: RoomDesign, objectId: string, position: Point): RoomDesign {
  const area = areaAt(d, position);
  return {
    ...d,
    objects: d.objects.map((o) => {
      if (o.id !== objectId || o.placement.kind !== "area") return o;
      return { ...o, placement: { kind: "area", areaId: area?.id ?? o.placement.areaId, position } };
    }),
  };
}

export function duplicateObject(d: RoomDesign, objectId: string, newId: NewId, offset = 400): RoomDesign {
  const src = d.objects.find((o) => o.id === objectId);
  if (!src || src.placement.kind !== "area") return d;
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
  const inside = (p: Point) => pointInShape(p, shape);
  return {
    ...d,
    sketch: {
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
