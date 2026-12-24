import type { TeamDeviceTypes } from "./deviceSpecs";
import { deviceTypeOf } from "./deviceTypes";
import type { Area, DeviceObject, Mount, Product, RoomDesign, WallSide } from "./model";
import { getObjectType } from "./objectTypes";
import type { ProductLookup } from "./ops";

/**
 * Where devices sit in the room: which wall, how high and how far along it
 * (Aditya, 2026-12-24). It is what wall elevations are drawn from.
 *
 * The wall with the display is the front one, and left and right are as seen
 * when facing it. A wall area's side is worked out where it can be and picked
 * where it can't, and a device in it follows its area. All of it can change at
 * any time: a second survey may measure what was only planned.
 */

export const WALL_SIDES: readonly { id: WallSide; label: string }[] = [
  { id: "front", label: "Front wall" },
  { id: "back", label: "Back wall" },
  { id: "left", label: "Left wall" },
  { id: "right", label: "Right wall" },
];

const SIDE_WORDS: readonly [RegExp, WallSide][] = [
  [/\bfront\b/i, "front"],
  [/\b(back|rear)\b/i, "back"],
  [/\bleft\b/i, "left"],
  [/\bright\b/i, "right"],
];
const COMPASS = ["north", "east", "south", "west"];
/** Clockwise from the front, seen from above. */
const CLOCKWISE: readonly WallSide[] = ["front", "right", "back", "left"];

/** The one a name says, when it says exactly one. */
function only<T>(found: T[]): T | undefined {
  return found.length === 1 ? found[0] : undefined;
}
const sideNamed = (name: string) => only(SIDE_WORDS.filter(([word]) => word.test(name)).map(([, side]) => side));
const compassOf = (name: string) => only(COMPASS.flatMap((c, i) => (new RegExp(`\\b${c}\\b`, "i").test(name) ? [i] : [])));

const areaIdOf = (o: DeviceObject) => (o.placement.kind === "area" ? o.placement.areaId : undefined);

/** Something people face: a display, or a screen to project on. */
export function isDisplay(o: DeviceObject, lookup: ProductLookup): boolean {
  const p = o.productId ? lookup(o.productId) : undefined;
  if (p) return p.category === "screen" || deviceTypeOf(p)?.id === "display";
  return o.objectType === "flat_panel_display" || o.objectType === "projection_screen";
}

/**
 * The side of the room each wall area is on: the one picked, else the one its
 * name says ("Rear wall"), else front for the wall with the most displays, and
 * then the rest from their compass names ("North Wall" across from "South
 * Wall"). A side is only worked out for one area; walls that can't be told are
 * left out.
 */
export function areaWalls(design: RoomDesign, lookup: ProductLookup): Map<string, WallSide> {
  const walls = design.areas.filter((a) => a.kind === "wall");
  const out = new Map<string, WallSide>();
  for (const a of walls) if (a.wall) out.set(a.id, a.wall);
  const taken = () => new Set(out.values());
  const settle = (found: [Area, WallSide | undefined][]) => {
    const had = taken();
    for (const [a, side] of found) if (side && !had.has(side) && found.filter(([, s]) => s === side).length === 1) out.set(a.id, side);
  };
  const left = () => walls.filter((a) => !out.has(a.id));
  settle(left().map((a) => [a, sideNamed(a.name)]));
  if (!taken().has("front")) {
    const counts = left().map((a) => ({ a, n: design.objects.filter((o) => areaIdOf(o) === a.id && isDisplay(o, lookup)).length }));
    const most = Math.max(0, ...counts.map((x) => x.n));
    // Displays on two walls alike: nobody can say which one is the front.
    const front = most ? only(counts.filter((x) => x.n === most)) : undefined;
    if (front) out.set(front.a.id, "front");
  }
  const known = walls.flatMap((a) => {
    const [side, compass] = [out.get(a.id), compassOf(a.name)];
    return side && compass !== undefined ? [(compass - CLOCKWISE.indexOf(side) + 4) % 4] : [];
  });
  // Which way the front faces, when every wall that says so agrees.
  const front = only([...new Set(known)]);
  if (front !== undefined)
    settle(
      left().map((a) => {
        const c = compassOf(a.name);
        return [a, c === undefined ? undefined : CLOCKWISE[(c - front + 4) % 4]];
      }),
    );
  return out;
}

export interface Surface {
  kind: Exclude<Mount, "rack">;
  /** On a wall: which one, when that is known. */
  side?: WallSide;
}

/** What a device is mounted on, or undefined for one in a rack. */
export function objectSurface(design: RoomDesign, o: DeviceObject, lookup: ProductLookup, walls = areaWalls(design, lookup)): Surface | undefined {
  if (o.placement.kind === "rack") return undefined;
  const areaId = areaIdOf(o);
  const area = areaId ? design.areas.find((a) => a.id === areaId) : undefined;
  const mount = o.mount ?? area?.kind ?? getObjectType(o.objectType)?.defaultMount ?? "other";
  // Rack gear nobody has put in a rack yet.
  if (mount === "rack") return { kind: "other" };
  if (mount !== "wall") return { kind: mount };
  return { kind: "wall", side: o.wall ?? (area?.kind === "wall" ? walls.get(area.id) : undefined) };
}

/** Mount a device on a wall, the ceiling and so on. How far along a wall it is starts over on another one. */
export function setObjectSurface(design: RoomDesign, objectId: string, to: WallSide | Surface["kind"], lookup: ProductLookup): RoomDesign {
  const o = design.objects.find((x) => x.id === objectId);
  if (!o || o.placement.kind === "rack") return design;
  const side = WALL_SIDES.find((w) => w.id === to)?.id;
  const was = objectSurface(design, o, lookup);
  const areaId = areaIdOf(o);
  const follows = !!side && !!areaId && areaWalls(design, lookup).get(areaId) === side;
  const { wall: _wall, alongWallMm, ...rest } = o;
  const next: DeviceObject = {
    ...rest,
    mount: side ? "wall" : (to as Surface["kind"]),
    // Its area's own wall isn't written down, so it follows when that changes.
    ...(side && !follows ? { wall: side } : {}),
    ...(side && was?.side === side && alongWallMm !== undefined ? { alongWallMm } : {}),
  };
  return { ...design, objects: design.objects.map((x) => (x.id === o.id ? next : x)) };
}

const IN = 25.4;
/** Usual heights to a device's center, by device type: the display's is Aditya's, the rest are common practice in the sample drawings. */
const USUAL_BY_TYPE: Readonly<Record<string, number>> = {
  display: 60 * IN,
  touch_panel: 48 * IN,
  ptz_camera: 72 * IN,
  type_room_scheduler: 48 * IN,
  type_conferencing_touch_controller: 48 * IN,
  type_keypad: 48 * IN,
  type_wall_plate_hdbaset: 18 * IN,
  type_wall_plate_lan: 18 * IN,
  type_wall_plate_xlr: 18 * IN,
  type_wall_plate_hdmi_usbc: 18 * IN,
  type_wall_plate_hdmi: 18 * IN,
  type_power_outlet_duplex: 18 * IN,
  type_power_outlet_quad: 18 * IN,
};
/** For a survey object nobody has given a device type. */
const USUAL_BY_OBJECT: Readonly<Record<string, number>> = {
  flat_panel_display: 60 * IN,
  ptz_camera: 72 * IN,
  control_panel: 48 * IN,
  wall_plate: 18 * IN,
  power_duplex: 18 * IN,
  power_quad: 18 * IN,
};

/** The usual height of a device type on a wall: the team's own, else the one Rigg ships. */
export function usualTypeHeight(typeId: string, team?: TeamDeviceTypes): number | undefined {
  const mm = team?.[typeId]?.heightMm ?? USUAL_BY_TYPE[typeId];
  return mm === undefined ? undefined : Math.round(mm);
}

/** How high a device goes when nobody has said: its type's usual height on a wall, the room's own height on the ceiling. */
export function usualHeight(design: RoomDesign, o: DeviceObject, product: Product | undefined, surface: Surface | undefined, team?: TeamDeviceTypes): number | undefined {
  if (surface?.kind === "ceiling") return design.sketch.ceilingHeightMm ?? undefined;
  if (surface?.kind !== "wall") return undefined;
  const type = product && deviceTypeOf(product);
  if (type) return usualTypeHeight(type.id, team);
  const mm = USUAL_BY_OBJECT[o.objectType];
  return mm === undefined ? undefined : Math.round(mm);
}

/** The team's changes with a type's usual height set, or back to the one Rigg ships. */
export function setTypeHeight(team: TeamDeviceTypes | undefined, typeId: string, mm: number | undefined): TeamDeviceTypes {
  const { [typeId]: mine, ...others } = team ?? {};
  const { heightMm: _was, ...rest } = mine ?? {};
  const kept = mm === undefined || mm === usualTypeHeight(typeId) ? rest : { ...rest, heightMm: mm };
  return Object.keys(kept).length ? { ...others, [typeId]: kept } : others;
}

export function setCeilingHeight(design: RoomDesign, mm: number | undefined): RoomDesign {
  return { ...design, sketch: { ...design.sketch, ceilingHeightMm: mm ?? null } };
}

/** Heights measured on the sketch since a flowmap was made from it. */
export interface SketchHeights {
  /** By object id. */
  objects: Record<string, number>;
  ceilingHeightMm?: number;
  count: number;
}

/**
 * The heights a later survey measured that this flowmap doesn't have yet.
 * `base` is the sketch the flowmap was made from: a height that is the same
 * there wasn't measured again, so one changed on the flowmap since is kept.
 */
export function sketchHeights(design: RoomDesign, base: RoomDesign | undefined, sketch: RoomDesign): SketchHeights {
  const before = new Map(base?.objects.map((o) => [o.id, o.heightAffMm]));
  const now = new Map(sketch.objects.map((o) => [o.id, o.heightAffMm]));
  const objects: Record<string, number> = {};
  for (const o of design.objects) {
    const mm = now.get(o.id);
    if (o.placement.kind !== "rack" && mm !== undefined && mm !== o.heightAffMm && mm !== before.get(o.id)) objects[o.id] = mm;
  }
  const ceiling = sketch.sketch.ceilingHeightMm ?? undefined;
  const taller = ceiling !== undefined && ceiling !== design.sketch.ceilingHeightMm && ceiling !== base?.sketch.ceilingHeightMm;
  return { objects, ...(taller ? { ceilingHeightMm: ceiling } : {}), count: Object.keys(objects).length + (taller ? 1 : 0) };
}

export function applySketchHeights(design: RoomDesign, heights: SketchHeights): RoomDesign {
  const next = { ...design, objects: design.objects.map((o) => (heights.objects[o.id] === undefined ? o : { ...o, heightAffMm: heights.objects[o.id] })) };
  return heights.ceilingHeightMm === undefined ? next : setCeilingHeight(next, heights.ceilingHeightMm);
}

/** Put back what an app from before walls and ceiling heights drops when it saves. */
export function keepPlaces(saved: RoomDesign, incoming: RoomDesign): RoomDesign {
  const objects = new Map(saved.objects.filter((o) => o.wall || o.alongWallMm !== undefined).map((o) => [o.id, o]));
  const areas = new Map(saved.areas.filter((a) => a.wall).map((a) => [a.id, a]));
  const { ceilingHeightMm: ceiling, wallLengthsMm: lengths } = saved.sketch;
  return {
    ...incoming,
    sketch: {
      ...incoming.sketch,
      ...(ceiling && incoming.sketch.ceilingHeightMm === undefined ? { ceilingHeightMm: ceiling } : {}),
      ...(lengths && !incoming.sketch.wallLengthsMm ? { wallLengthsMm: lengths } : {}),
    },
    areas: areas.size ? incoming.areas.map((a) => (areas.has(a.id) && a.kind === "wall" ? { ...a, wall: areas.get(a.id)!.wall } : a)) : incoming.areas,
    objects: objects.size
      ? incoming.objects.map((o) => {
          const s = objects.get(o.id);
          // Moved to another area or mount there: where it was no longer holds.
          return s && s.mount === o.mount && areaIdOf(s) === areaIdOf(o) ? { ...o, wall: s.wall, alongWallMm: s.alongWallMm } : o;
        })
      : incoming.objects,
  };
}
