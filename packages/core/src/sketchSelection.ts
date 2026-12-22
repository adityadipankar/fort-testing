import { shapeBounds, translatePoint, fixtureOpening } from "./geometry";
import type { Point, RoomDesign } from "./model";
import { boxesTouch, boxInside, sketchItemBox, unionBox, SKETCH_OBJECT_RADIUS_MM, type SnapBox } from "./snap";
import { areaForShape, attachedToShape, deleteAnnotation, deleteFixture, deleteObject, deleteShape, duplicateSketchItem, moveObject, moveShape, objectPosition, type SketchItem } from "./survey";

/** Several things selected on the sketch: picking them with a box, and moving, copying and deleting them together. */

/** What goes along with the picked shapes: the objects in their areas, and the doors, windows and notes on them. */
function carriedBy(d: RoomDesign, items: SketchItem[]): (it: SketchItem) => boolean {
  const ids = new Set(items.filter((i) => i.kind === "shape").map((i) => i.id));
  const areas = new Set([...ids].map((id) => areaForShape(d, id)?.id).filter(Boolean));
  const on = d.sketch.shapes.filter((s) => ids.has(s.id)).map(attachedToShape);
  const attached = (p: Point | undefined) => !!p && on.some((f) => f(p));
  return (it) => {
    if (it.kind === "shape") return false;
    if (it.kind === "object") {
      const o = d.objects.find((x) => x.id === it.id);
      return o?.placement.kind === "area" && areas.has(o.placement.areaId);
    }
    const list = it.kind === "fixture" ? d.sketch.fixtures : d.sketch.annotations;
    return attached(list.find((x) => x.id === it.id)?.position);
  };
}

/** The items without those that a picked shape already takes along. */
export function withoutCarried(d: RoomDesign, items: SketchItem[]): SketchItem[] {
  const carried = carriedBy(d, items);
  return items.filter((i) => !carried(i));
}

/** Everything on the sketch, for Select all (what's in an area comes along with it). */
export function allSketchItems(d: RoomDesign): SketchItem[] {
  return withoutCarried(d, [
    ...d.sketch.shapes.map((s): SketchItem => ({ kind: "shape", id: s.id })),
    ...d.objects.filter((o) => objectPosition(o) && !o.locked).map((o): SketchItem => ({ kind: "object", id: o.id })),
    ...d.sketch.fixtures.map((f): SketchItem => ({ kind: "fixture", id: f.id })),
    ...d.sketch.annotations.map((a): SketchItem => ({ kind: "annotation", id: a.id })),
  ]);
}

/**
 * What a selection box (mm) picks, by the flowmap's rules: areas and outlines
 * wholly inside it, objects, doors, windows and notes it touches (not those of
 * a picked area), and nothing that is locked.
 */
export function sketchItemsInBox(d: RoomDesign, box: SnapBox): SketchItem[] {
  const out: SketchItem[] = [];
  for (const s of d.sketch.shapes) {
    const b = shapeBounds(s);
    if (boxInside({ x: b.minX, y: b.minY, w: b.maxX - b.minX, h: b.maxY - b.minY }, box)) out.push({ kind: "shape", id: s.id });
  }
  const r = SKETCH_OBJECT_RADIUS_MM;
  for (const o of d.objects) {
    const at = objectPosition(o);
    if (at && !o.locked && boxesTouch({ x: at.x - r, y: at.y - r, w: 2 * r, h: 2 * r }, box)) out.push({ kind: "object", id: o.id });
  }
  for (const f of d.sketch.fixtures) {
    const [a, b] = fixtureOpening(f);
    if (boxesTouch({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }, box)) out.push({ kind: "fixture", id: f.id });
  }
  for (const a of d.sketch.annotations) if (boxesTouch({ ...a.position, w: 0, h: 0 }, box)) out.push({ kind: "annotation", id: a.id });
  return withoutCarried(d, out);
}

/** The box around several items (mm), or null if none is drawn. */
export function sketchItemsBox(d: RoomDesign, items: SketchItem[]): SnapBox | null {
  return unionBox(items.map((i) => sketchItemBox(d, i)).filter((b): b is SnapBox => !!b));
}

/** Move several items by (dx, dy) mm. Areas take along what is in them, everything moves once, and locked objects stay. */
export function moveSketchItems(d: RoomDesign, items: SketchItem[], dx: number, dy: number): RoomDesign {
  const own = withoutCarried(d, items);
  const has = (kind: SketchItem["kind"], id: string) => own.some((i) => i.kind === kind && i.id === id);
  const carried = carriedBy(d, items);
  let next = d;
  for (const i of own) if (i.kind === "shape") next = moveShape(next, i.id, dx, dy);
  // From where they were: something on a wall two moved areas share must not move twice.
  const shift = <T extends { id: string; position: Point }>(kind: "fixture" | "annotation", list: T[]): T[] =>
    list.map((x) => (has(kind, x.id) || carried({ kind, id: x.id }) ? { ...x, position: translatePoint(x.position, dx, dy) } : x));
  next = { ...next, sketch: { ...next.sketch, fixtures: shift("fixture", d.sketch.fixtures), annotations: shift("annotation", d.sketch.annotations) } };
  for (const o of d.objects) {
    const at = objectPosition(o);
    if (at && !o.locked && has("object", o.id)) next = moveObject(next, o.id, translatePoint(at, dx, dy));
  }
  return next;
}

/** Copy several items, each (dx, dy) mm from its original. */
export function duplicateSketchItems(d: RoomDesign, items: SketchItem[], newId: (prefix: string) => string, dx: number, dy: number): { design: RoomDesign; items: SketchItem[] } | null {
  let design = d;
  const made: SketchItem[] = [];
  for (const i of withoutCarried(d, items)) {
    const r = duplicateSketchItem(design, i, newId, dx, dy);
    if (r) (design = r.design), made.push(r.item);
  }
  return made.length ? { design, items: made } : null;
}

/** Delete several items; an area goes with everything placed in it. */
export function deleteSketchItems(d: RoomDesign, items: SketchItem[]): RoomDesign {
  const remove = { object: deleteObject, shape: deleteShape, fixture: deleteFixture, annotation: deleteAnnotation };
  return items.reduce((next, i) => remove[i.kind](next, i.id), d);
}
