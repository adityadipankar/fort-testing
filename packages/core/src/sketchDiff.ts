import type { Area, DeviceObject, RoomDesign } from "./model";
import { formatLength } from "./units";

/** One difference between two sketch versions, in words an engineer can act on. */
export interface SketchChange {
  kind: "added" | "removed" | "changed";
  /** What it is about: an area, an object, or the drawing itself. */
  subject: "area" | "object" | "drawing";
  /** The area or object id, so the change can be found in the sketch. */
  id?: string;
  text: string;
}

const where = (d: RoomDesign, o: DeviceObject) =>
  o.placement.kind === "area" ? d.areas.find((a) => a.id === (o.placement as { areaId: string }).areaId)?.name ?? "an area" : "the room";
const label = (o: DeviceObject) => `${o.ref} ${o.name}`;

/**
 * What changed in a room's sketch between two submitted versions: areas and
 * objects added, removed or edited, and whether the drawing itself changed.
 * Only what the surveyor records is compared, never engineering detail.
 */
export function diffSketch(from: RoomDesign, to: RoomDesign): SketchChange[] {
  const out: SketchChange[] = [];
  const length = (v: number | undefined) => (v === undefined ? "not set" : formatLength(v, to.sketch.unit ?? "mm"));
  const oldAreas = new Map(from.areas.map((a) => [a.id, a] as [string, Area]));
  const newAreas = new Map(to.areas.map((a) => [a.id, a] as [string, Area]));
  for (const a of to.areas) {
    const was = oldAreas.get(a.id);
    if (!was) out.push({ kind: "added", subject: "area", id: a.id, text: `Area "${a.name}" added` });
    else {
      if (was.name !== a.name) out.push({ kind: "changed", subject: "area", id: a.id, text: `Area "${was.name}" renamed to "${a.name}"` });
      if (was.notes !== a.notes) out.push({ kind: "changed", subject: "area", id: a.id, text: `Notes on "${a.name}" changed` });
    }
  }
  for (const a of from.areas)
    if (!newAreas.has(a.id)) out.push({ kind: "removed", subject: "area", id: a.id, text: `Area "${a.name}" removed` });

  const surveyed = (d: RoomDesign) => d.objects.filter((o) => o.placement.kind !== "rack");
  const oldObjects = new Map(surveyed(from).map((o) => [o.id, o]));
  const newIds = new Set(surveyed(to).map((o) => o.id));
  for (const o of surveyed(to)) {
    const was = oldObjects.get(o.id);
    if (!was) {
      out.push({ kind: "added", subject: "object", id: o.id, text: `${label(o)} added to ${where(to, o)}` });
      continue;
    }
    const edits: string[] = [];
    if (was.name !== o.name || was.ref !== o.ref) edits.push(`renamed from ${label(was)}`);
    const spot = (x: DeviceObject) => (x.placement.kind === "area" ? x.placement.areaId : "room");
    if (spot(was) !== spot(o)) edits.push(`moved from ${where(from, was)} to ${where(to, o)}`);
    if (was.mount !== o.mount) edits.push(`mount ${was.mount ?? "not set"} → ${o.mount ?? "not set"}`);
    if (was.heightAffMm !== o.heightAffMm) edits.push(`height ${length(was.heightAffMm)} → ${length(o.heightAffMm)}`);
    if (was.notes !== o.notes) edits.push("notes changed");
    const added = o.media.length - was.media.length;
    if (added > 0) edits.push(`${added} photo${added === 1 ? "" : "s"} or recording${added === 1 ? "" : "s"} added`);
    else if (o.media.map((m) => m.id).join() !== was.media.map((m) => m.id).join()) edits.push("photos changed");
    if (edits.length) out.push({ kind: "changed", subject: "object", id: o.id, text: `${label(o)}: ${edits.join(", ")}` });
  }
  for (const o of surveyed(from))
    if (!newIds.has(o.id)) out.push({ kind: "removed", subject: "object", id: o.id, text: `${label(o)} removed from ${where(from, o)}` });

  const ceiling = (d: RoomDesign) => d.sketch.ceilingHeightMm ?? undefined;
  if (ceiling(from) !== ceiling(to)) out.push({ kind: "changed", subject: "drawing", text: `Ceiling height ${length(ceiling(from))} → ${length(ceiling(to))}` });
  const drawing = (d: RoomDesign) => JSON.stringify([d.sketch.shapes, d.sketch.fixtures]);
  if (drawing(from) !== drawing(to)) out.push({ kind: "changed", subject: "drawing", text: "The drawing changed (walls, doors, windows or furniture)" });
  return out;
}
