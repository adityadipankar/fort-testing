import { deviceIcon, type DeviceIconKind } from "./deviceIcon";
import { z } from "zod";
import type { TeamDeviceTypes } from "./deviceSpecs";
import { Mount, WallSide, type DeviceObject, type Point, type Product, type Rack, type RoomDesign } from "./model";
import { getObjectType, isBlankPanel } from "./objectTypes";
import type { ProductLookup } from "./ops";
import { areaWalls, isDisplay, objectSurface, setObjectSurface, usualHeight } from "./roomPlaces";
import { deviceSize, rackSize, type DeviceSize } from "./sizes";
import { isFurniture } from "./standing";
import type { FloorPlan } from "./drawingPackage";
import type { ElevationOpening } from "./elevations";
import { carryFills } from "./planFills";
import { hasWalls, isGap, noWall, openingsOnWalls, windingOf } from "./planOpenings";

/**
 * Devices on a room's floor plan (Aditya, 2026-12-24): dragged onto it, drawn
 * as their real outline from above.
 *
 * A device on a wall has one position, shared with the wall elevations: its
 * wall and how far along it is, kept on the flowmap. The plan works out where
 * that is on the drawing, from the room's outline and which of its sides is
 * the front wall. Everything else (a floor box, a table mic, a rack) has its
 * place on the plan itself, in the plan's own units.
 *
 * What is on the ceiling has its place there too, and is drawn on the ceiling
 * plan instead.
 */

/** Which of a room's two plans: what stands on the floor or is on the walls, or what is on the ceiling. */
export type PlanLayer = "floor" | "ceiling";

/** Which way of the drawing something is: up, right, down or left, as far as a turned room allows. */
export type PlanWay = 0 | 1 | 2 | 3;
export const PLAN_WAYS: readonly { id: PlanWay; label: string }[] = [
  { id: 0, label: "Top" },
  { id: 1, label: "Right" },
  { id: 2, label: "Bottom" },
  { id: 3, label: "Left" },
];
/** Clockwise from the front, seen from above. */
const CLOCKWISE: readonly WallSide[] = ["front", "right", "back", "left"];
export const sideAt = (way: PlanWay, front: PlanWay): WallSide => CLOCKWISE[(way - front + 4) % 4]!;
const wayOf = (side: WallSide, front: PlanWay) => ((CLOCKWISE.indexOf(side) + front) % 4) as PlanWay;
/** The front wall, when `side` is on this way of the drawing. */
const frontFrom = (way: PlanWay, side: WallSide) => ((way - CLOCKWISE.indexOf(side) + 4) % 4) as PlanWay;

/** One edge of the room's outline. */
export interface PlanEdge {
  a: Point;
  b: Point;
  /** Out of the room, one unit long. */
  out: Point;
  way: PlanWay;
}
interface Way {
  /** Left to right as you face the wall, one unit long. */
  along: Point;
  out: Point;
  /** Where the room starts and ends along it. */
  from: number;
  to: number;
}
export interface PlanRoom {
  edges: PlanEdge[];
  ways: Record<PlanWay, Way>;
}

const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const deg = (rad: number) => (rad * 180) / Math.PI;
const turnOf = (out: Point) => (deg(Math.atan2(out.y, out.x)) + 90 + 360) % 360;

/** The room's walls. Undefined until it is outlined. */
export function planRoom(plan: Pick<FloorPlan, "room"> & Partial<Pick<FloorPlan, "walls">>): PlanRoom | undefined {
  const { room } = plan;
  if (!hasWalls(plan)) return undefined;
  const pairs = room.map((a, i) => ({ a, b: room[(i + 1) % room.length]! })).filter(({ a, b }, i) => plan.walls?.[i] !== 0 && Math.hypot(b.x - a.x, b.y - a.y) > 1e-6);
  // Which way round it was drawn.
  const clockwise = windingOf(room) > 0;
  const unit = ({ a, b }: { a: Point; b: Point }) => {
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  };
  // The room's own upright, up to 45 degrees off the page's: that of its longest wall.
  const longest = pairs.reduce((p, q) => (Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y) > Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) ? q : p));
  const u = unit(longest);
  const quarter = Math.PI / 2;
  const angle = Math.atan2(u.y, u.x);
  const tilt = angle - Math.round(angle / quarter) * quarter;
  const outs = [0, 1, 2, 3].map((k) => ({ x: Math.cos(tilt + (k - 1) * quarter), y: Math.sin(tilt + (k - 1) * quarter) }));
  const edges = pairs.map((p): PlanEdge => {
    const d = unit(p);
    const out = clockwise ? { x: d.y, y: -d.x } : { x: -d.y, y: d.x };
    const way = outs.reduce<number>((best, o, k) => (dot(o, out) > dot(outs[best]!, out) + 1e-9 ? k : best), 0) as PlanWay;
    return { ...p, out, way };
  });
  const way = (k: number): Way => {
    const out = outs[k]!;
    const along = { x: -out.y, y: out.x };
    const at = room.map((p) => dot(p, along));
    return { out, along, from: Math.min(...at), to: Math.max(...at) };
  };
  return { edges, ways: { 0: way(0), 1: way(1), 2: way(2), 3: way(3) } };
}

export interface PlanSpot {
  /** Its center, in the plan's units. */
  x: number;
  y: number;
  /** Degrees clockwise. At 0 its back is to the top of the page. */
  angle: number;
}

/** One unit of a device, or a rack, on the plan. */
export interface PlanDevice extends PlanSpot {
  icon: DeviceIconKind;
  /** Unlike `id`, its own for every unit. */
  key: string;
  id: string;
  ref: string;
  name: string;
  size: DeviceSize;
  /** On a wall whose side is known. */
  side?: WallSide;
  /** From that wall's left corner to its center. */
  alongMm?: number;
}

/** A device or rack that belongs on the plan. */
export interface PlanItem {
  icon: DeviceIconKind;
  id: string;
  ref: string;
  name: string;
  size: DeviceSize;
  quantity: number;
  /** Units not on the plan yet, by key. */
  left: string[];
}

export interface PlanDevices {
  placed: PlanDevice[];
  /** Everything that belongs on the plan, by tag. */
  items: PlanItem[];
  /** On a floor plan: how many of the room's devices are on the ceiling. They go on the ceiling plan. */
  ceiling: number;
}

/** "ob_1" for a device's first unit, "ob_1#3" for its third. */
export const unitKey = (id: string, unit: number) => (unit > 1 ? `${id}#${unit}` : id);
export function unitOf(key: string): { id: string; unit: number } {
  const at = key.lastIndexOf("#");
  return at < 0 ? { id: key, unit: 1 } : { id: key.slice(0, at), unit: Number(key.slice(at + 1)) || 1 };
}
const UNITS_MOST = 200;

type Drawn = Pick<FloorPlan, "room" | "mmPerUnit" | "front" | "placed"> & Partial<Pick<FloorPlan, "unscaled" | "walls">>;
type Place = { wall?: WallSide; alongWallMm?: number };

const placeOf = (o: DeviceObject, unit: number): Place => (unit === 1 ? { wall: o.wall, alongWallMm: o.alongWallMm } : (o.moreUnits?.[unit - 2] ?? {}));

/** A device with one of its units put somewhere on a wall, or taken off. */
export function withUnitPlace(o: DeviceObject, unit: number, place: Place): DeviceObject {
  if (unit <= 1) {
    const { wall: _wall, alongWallMm: _along, ...rest } = o;
    return { ...rest, ...(place.wall ? { wall: place.wall } : {}), ...(place.alongWallMm === undefined ? {} : { alongWallMm: place.alongWallMm }) };
  }
  const more = Array.from({ length: Math.max(o.moreUnits?.length ?? 0, unit - 1) }, (_, i): Place => (i === unit - 2 ? place : (o.moreUnits?.[i] ?? {})));
  while (more.length && more[more.length - 1]!.alongWallMm === undefined) more.pop();
  const { moreUnits: _was, ...rest } = o;
  return more.length ? { ...rest, moreUnits: more } : rest;
}

/** Where a device was moved to on its wall. A key that is there but undefined clears that measurement; one that isn't leaves it. */
export interface WallMove {
  alongWallMm?: number;
  heightAffMm?: number;
}
/** A design with one unit of a device moved on its wall. Its units share a height, and each has its own distance along the wall. */
export function moveOnWall(design: RoomDesign, key: string, to: WallMove): RoomDesign {
  const { id, unit } = unitOf(key);
  return {
    ...design,
    objects: design.objects.map((o) => {
      if (o.id !== id) return o;
      const next = "alongWallMm" in to ? withUnitPlace(o, unit, { wall: placeOf(o, unit).wall, alongWallMm: to.alongWallMm }) : o;
      return "heightAffMm" in to ? { ...next, heightAffMm: to.heightAffMm } : next;
    }),
  };
}

/** What goes on a room's plans by itself: not in a rack, not a blank panel, and not something that is behind or part of another device. */
function onPlan(design: RoomDesign, lookup: ProductLookup, team?: TeamDeviceTypes) {
  const walls = areaWalls(design, lookup);
  const all = design.objects.flatMap((o) => {
    if (o.placement.kind === "rack" || isBlankPanel(o)) return [];
    const product = o.productId ? lookup(o.productId) : undefined;
    if (product?.category === "mount" || product?.category === "cable") return [];
    const surface = objectSurface(design, o, lookup, walls);
    return [{ o, icon: deviceIcon(product, o.objectType), product, surface, size: deviceSize(product, o.objectType, team) }];
  });
  const racks = design.racks.map((r) => ({ r, size: rackSize(r, r.productId ? lookup(r.productId) : undefined, team) }));
  const above = all.filter((d) => d.surface?.kind === "ceiling");
  return { devices: all.filter((d) => !above.includes(d)), racks, above };
}

/** The room's extent along a wall, and what the flowmap says its length is. */
export const wallLength = (design: RoomDesign, side: WallSide, way: Way, mmPerUnit: number) => design.sketch.wallLengthsMm?.[side] ?? (way.to - way.from) * mmPerUnit;

/** Where a place on a wall is on the drawing: the middle of the device's back. In a room with corners, the piece of wall nearest `hint`. */
function wallSpot(room: PlanRoom, way: PlanWay, share: number, hint?: Point): { at: Point; edge: PlanEdge } | undefined {
  const w = room.ways[way];
  const u = w.from + Math.min(1, Math.max(0, share)) * (w.to - w.from);
  const found = room.edges
    .filter((e) => e.way === way)
    .map((edge) => {
      const [ua, ub] = [dot(edge.a, w.along), dot(edge.b, w.along)];
      const t = Math.min(1, Math.max(0, (u - ua) / (ub - ua || 1)));
      const at = { x: edge.a.x + t * (edge.b.x - edge.a.x), y: edge.a.y + t * (edge.b.y - edge.a.y) };
      return { at, edge, off: Math.abs(dot(at, w.along) - u) };
    });
  if (!found.length) return undefined;
  const least = Math.min(...found.map((f) => f.off));
  const here = found.filter((f) => f.off <= least + 1e-6);
  const far = (f: (typeof found)[number]) => (hint ? Math.hypot(f.at.x - hint.x, f.at.y - hint.y) : -dot(f.at, w.out));
  return here.reduce((a, b) => (far(b) < far(a) ? b : a));
}

/** Flush against an edge, given the middle of its back. */
export const against = (at: Point, edge: PlanEdge, depthMm: number, mmPerUnit: number): PlanSpot => {
  const d = depthMm / 2 / mmPerUnit;
  return { x: at.x - edge.out.x * d, y: at.y - edge.out.y * d, angle: Math.round(turnOf(edge.out) * 100) / 100 };
};

const byTag = (a: { ref: string }, b: { ref: string }) => a.ref.localeCompare(b.ref, undefined, { numeric: true, sensitivity: "base" });

/** What is on a floor plan, or on the room's ceiling plan, and where, and what isn't yet. */
export function planDevices(plan: Drawn, design: RoomDesign, lookup: ProductLookup, team?: TeamDeviceTypes, layer: PlanLayer = "floor"): PlanDevices {
  const room = planRoom(plan);
  const spots = new Map((plan.placed ?? []).map((p) => [p.key, p]));
  const { devices, racks, above } = onPlan(design, lookup, team);
  const placed: PlanDevice[] = [];
  const items: PlanItem[] = [];
  for (const { o, icon, surface, size } of layer === "ceiling" ? above : devices) {
    const what = { icon, id: o.id, ref: o.ref, name: o.name, size };
    const left: string[] = [];
    for (let unit = 1; unit <= Math.min(o.bomQuantity, UNITS_MOST); unit++) {
      const key = unitKey(o.id, unit);
      const place = placeOf(o, unit);
      const side = surface?.kind === "wall" ? (place.wall ?? surface.side) : undefined;
      const spot = spots.get(key);
      if (room && plan.front !== undefined && side && place.alongWallMm !== undefined) {
        const way = wayOf(side, plan.front);
        const at = wallSpot(room, way, place.alongWallMm / wallLength(design, side, room.ways[way], plan.mmPerUnit), spot);
        if (at) {
          placed.push({ ...what, key, ...against(at.at, at.edge, size.depthMm, plan.mmPerUnit), side, alongMm: place.alongWallMm });
          continue;
        }
      }
      if (spot) placed.push({ ...what, key, x: spot.x, y: spot.y, angle: spot.angle });
      else left.push(key);
    }
    items.push({ ...what, quantity: o.bomQuantity, left });
  }
  for (const { r, size } of layer === "ceiling" ? [] : racks) {
    const what = { icon: "rack" as const, id: r.id, ref: r.ref, name: r.name, size };
    const spot = spots.get(r.id);
    if (spot) placed.push({ ...what, key: r.id, x: spot.x, y: spot.y, angle: spot.angle });
    items.push({ ...what, quantity: 1, left: spot ? [] : [r.id] });
  }
  return { placed, items: items.sort(byTag), ceiling: layer === "ceiling" ? 0 : above.reduce((n, { o }) => n + o.bomQuantity, 0) };
}

/** A plan and its room's flowmap, which change together. */
export interface Placing {
  plan: FloorPlan;
  design: RoomDesign;
}

export const withSpot = (plan: FloorPlan, key: string, spot: PlanSpot | undefined): FloorPlan => {
  const placed = (plan.placed ?? []).filter((p) => p.key !== key);
  const round = (v: number) => Math.round(v * 1000) / 1000;
  if (spot) placed.push({ key, x: round(spot.x), y: round(spot.y), angle: round(spot.angle) });
  return { ...plan, placed };
};

const setUnit = (design: RoomDesign, id: string, unit: number, place: Place): RoomDesign => ({ ...design, objects: design.objects.map((o) => (o.id === id ? withUnitPlace(o, unit, place) : o)) });

/** Where a device dragged to a spot lands: against the wall it is near, else right there. `reach` is how near, in the plan's units. */
export function landing(plan: Pick<FloorPlan, "room" | "mmPerUnit"> & Partial<Pick<FloorPlan, "moreRooms" | "walls">>, size: DeviceSize, to: PlanSpot, reach: number): PlanSpot & { edge?: PlanEdge; beside?: boolean } {
  const room = planRoom(plan);
  // Another room on the same drawing holds a device too, but the flowmap has no side for its walls: `beside` says it is on one.
  const others = (plan.moreRooms ?? []).flatMap((r) => planRoom(r)?.edges ?? []);
  const near = [...(room?.edges ?? []), ...others]
    .map((edge) => {
      const l = { x: edge.b.x - edge.a.x, y: edge.b.y - edge.a.y };
      const t = Math.min(1, Math.max(0, dot({ x: to.x - edge.a.x, y: to.y - edge.a.y }, l) / dot(l, l)));
      const at = { x: edge.a.x + t * l.x, y: edge.a.y + t * l.y };
      return { edge, at, off: Math.hypot(to.x - at.x, to.y - at.y) };
    })
    .reduce<{ edge: PlanEdge; at: Point; off: number } | null>((a, b) => (a && a.off <= b.off ? a : b), null);
  if (!near || near.off > size.depthMm / 2 / plan.mmPerUnit + reach) return to;
  // Kept clear of the corners, so its outline stays in the room.
  const long = Math.hypot(near.edge.b.x - near.edge.a.x, near.edge.b.y - near.edge.a.y);
  const half = Math.min(size.widthMm / 2 / plan.mmPerUnit, long / 2);
  const d = { x: (near.edge.b.x - near.edge.a.x) / long, y: (near.edge.b.y - near.edge.a.y) / long };
  const s = Math.min(long - half, Math.max(half, dot({ x: near.at.x - near.edge.a.x, y: near.at.y - near.edge.a.y }, d)));
  return { ...against({ x: near.edge.a.x + s * d.x, y: near.edge.a.y + s * d.y }, near.edge, size.depthMm, plan.mmPerUnit), ...(others.includes(near.edge) ? { beside: true } : { edge: near.edge }) };
}

/** Whether a device belongs on a wall when it is put against one, rather than on the floor next to it. */
function hangs(design: RoomDesign, o: DeviceObject, product: Product | undefined, kind: string | undefined): boolean {
  if (isFurniture(o, product)) return false;
  const usual = getObjectType(o.objectType)?.defaultMount;
  if (kind === "wall" || (kind === "other" && usual !== "rack")) return true;
  return kind === "floor" && (usual === "wall" || usualHeight(design, o, product, { kind: "wall" }) !== undefined);
}

/** The wall lengths the plan gives, by side. */
function planLengths(plan: Drawn): Partial<Record<WallSide, number>> {
  const room = planRoom(plan);
  if (!room || plan.front === undefined || plan.unscaled) return {};
  // An outline with a side missing (open, or with a gap) tells only of the sides it has walls on.
  const cut = plan.room.some((_, i) => noWall(plan, i));
  const told = PLAN_WAYS.filter(({ id }) => !cut || room.edges.some((e) => e.way === id));
  return Object.fromEntries(told.map(({ id }) => [sideAt(id, plan.front!), Math.round((room.ways[id].to - room.ways[id].from) * plan.mmPerUnit)]));
}

/** The flowmap with the plan's wall lengths, where nobody has given another: not set, or as an earlier plan had them. */
function takeLengths(design: RoomDesign, plan: Drawn, before?: Drawn): RoomDesign {
  const [now, was] = [planLengths(plan), before ? planLengths(before) : {}];
  const lengths = { ...design.sketch.wallLengthsMm };
  for (const [side, mm] of Object.entries(now) as [WallSide, number][]) if (lengths[side] === undefined || lengths[side] === was[side]) lengths[side] = mm;
  return Object.keys(lengths).length ? { ...design, sketch: { ...design.sketch, wallLengthsMm: lengths } } : design;
}

/**
 * The doors and windows in the plan's walls, by the side of the room each is
 * in and where it is along that wall as you face it, as the elevations draw
 * them (Aditya, 2026-12-25). Nothing until the plan has a scale and a front.
 */
export function planWallOpenings(plan: Drawn, design: RoomDesign): Partial<Record<WallSide, ElevationOpening[]>> {
  const room = planRoom(plan);
  if (!room || plan.front === undefined || plan.unscaled) return {};
  const out: Partial<Record<WallSide, ElevationOpening[]>> = {};
  for (const o of openingsOnWalls(plan)) {
    const [a, b] = [plan.room[o.wall]!, plan.room[(o.wall + 1) % plan.room.length]!];
    const edge = room.edges.find((e) => e.a === a && e.b === b);
    if (!edge) continue;
    const side = sideAt(edge.way, plan.front);
    const w = room.ways[edge.way];
    const by = wallLength(design, side, w, plan.mmPerUnit) / (w.to - w.from || 1);
    const at = (p: Point) => Math.round((dot(p, w.along) - w.from) * by);
    const [from, to] = [at(o.from), at(o.to)];
    (out[side] ??= []).push({ kind: o.opening.kind, fromMm: Math.min(from, to), toMm: Math.max(from, to) });
  }
  // A gap cut out of a wall is a stretch with no wall between two corners (Aditya, 2026-12-25): on the elevation of the wall it is cut from.
  plan.room.forEach((a, i) => {
    if (!isGap(plan, i)) return;
    const n = plan.room.length;
    const b = plan.room[(i + 1) % n]!;
    const beside = room.edges.find((e) => e.b === a) ?? room.edges.find((e) => e.a === b);
    if (!beside) return;
    const side = sideAt(beside.way, plan.front!);
    const w = room.ways[beside.way];
    const by = wallLength(design, side, w, plan.mmPerUnit) / (w.to - w.from || 1);
    const [from, to] = [a, b].map((p) => Math.round((dot(p, w.along) - w.from) * by));
    (out[side] ??= []).push({ kind: "gap", fromMm: Math.min(from!, to!), toMm: Math.max(from!, to!) });
  });
  for (const list of Object.values(out)) list.sort((p, q) => p.fromMm - q.fromMm);
  return out;
}

/** Walls the flowmap has another length for than the plan does, by more than a tape measure would. */
export function wallClashes(plan: Drawn, design: RoomDesign): { side: WallSide; planMm: number; flowmapMm: number }[] {
  return (Object.entries(planLengths(plan)) as [WallSide, number][]).flatMap(([side, planMm]) => {
    const flowmapMm = design.sketch.wallLengthsMm?.[side];
    return flowmapMm === undefined || Math.abs(flowmapMm - planMm) <= Math.max(50, planMm * 0.02) ? [] : [{ side, planMm, flowmapMm }];
  });
}

/** Take the plan's lengths for the walls that clash. Devices stay where they are on the plan, so their distances change. */
export function takePlanLengths({ plan, design }: Placing, lookup: ProductLookup): Placing {
  const by = new Map(wallClashes(plan, design).map((c) => [c.side, c]));
  if (!by.size) return { plan, design };
  const walls = areaWalls(design, lookup);
  const scale = <T extends Place>(p: T, side: WallSide | undefined): T => {
    const c = side && by.get(side);
    return c && p.alongWallMm !== undefined ? { ...p, alongWallMm: Math.round((p.alongWallMm * c.planMm) / c.flowmapMm) } : p;
  };
  const objects = design.objects.map((o) => {
    const surface = objectSurface(design, o, lookup, walls);
    const side = surface?.kind === "wall" ? surface.side : undefined;
    const next = scale(o, side);
    return o.moreUnits ? { ...next, moreUnits: o.moreUnits.map((u) => scale(u, u.wall ?? side)) } : next;
  });
  const lengths = { ...design.sketch.wallLengthsMm, ...Object.fromEntries([...by.values()].map((c) => [c.side, c.planMm])) };
  return { plan, design: { ...design, objects, sketch: { ...design.sketch, wallLengthsMm: lengths } } };
}

/** Put on the wall what is against one on the plan, now that it can be told which wall that is. */
function hangAll({ plan, design }: Placing, lookup: ProductLookup, spots: readonly (PlanSpot & { key: string; id: string; size: DeviceSize })[]): RoomDesign {
  let next = design;
  for (const s of spots) {
    const o = next.objects.find((x) => x.id === s.id);
    const to = o && landing(plan, s.size, s, HELD_MM / plan.mmPerUnit);
    if (!o || !to?.edge) continue;
    next = hang({ plan, design: next }, o, unitOf(s.key).unit, to, to.edge, lookup);
  }
  return next;
}
/** Nearer to a wall than this, a device counts as standing against it. */
export const HELD_MM = 60;

function hang({ plan, design }: Placing, o: DeviceObject, unit: number, spot: PlanSpot, edge: PlanEdge, lookup: ProductLookup): RoomDesign {
  const w = planRoom(plan)!.ways[edge.way];
  const side = sideAt(edge.way, plan.front!);
  const share = (dot(spot, w.along) - w.from) / (w.to - w.from);
  const alongWallMm = Math.max(0, Math.round(share * wallLength(design, side, w, plan.mmPerUnit)));
  if (unit > 1) {
    const on = objectSurface(design, o, lookup)?.kind === "wall" ? design : setObjectSurface(design, o.id, side, lookup);
    return setUnit(on, o.id, unit, { wall: side, alongWallMm });
  }
  const on = setObjectSurface(design, o.id, side, lookup);
  return { ...on, objects: on.objects.map((x) => (x.id === o.id ? { ...x, alongWallMm } : x)) };
}

/**
 * Put one unit of a device, or a rack, on the plan or move it there. Near a
 * wall it goes against it. A device that hangs there is then on that wall on
 * the flowmap too, so its elevation moves with it. The first one also tells
 * which wall is the front: the display's, or the one that agrees with the side
 * the flowmap already has for the device. One on the ceiling stays right where
 * it is put.
 */
export function placeOnPlan(now: Placing, key: string, to: PlanSpot, reach: number, lookup: ProductLookup, team?: TeamDeviceTypes): Placing {
  const { id, unit } = unitOf(key);
  const { devices, racks, above } = onPlan(now.design, lookup, team);
  if (above.some((x) => x.o.id === id)) return { ...now, plan: withSpot(now.plan, key, to) };
  const rack = racks.find((x) => x.r.id === id);
  if (rack) {
    const { edge: _edge, beside: _beside, ...spot } = landing(now.plan, rack.size, to, reach);
    return { ...now, plan: withSpot(now.plan, key, spot) };
  }
  const it = devices.find((x) => x.o.id === id);
  if (!it) return now;
  const { edge, beside, ...spot } = landing(now.plan, it.size, to, reach);
  const plan = withSpot(now.plan, key, spot);
  const on = hangs(now.design, it.o, it.product, it.surface?.kind);
  // Off the wall: how far along it was no longer holds.
  if (!edge || !on) {
    const off = placeOf(it.o, unit).alongWallMm === undefined ? now.design : setUnit(now.design, id, unit, { ...(unit === 1 && it.o.wall ? { wall: it.o.wall } : {}) });
    return { plan, design: beside && on && it.surface?.kind !== "wall" ? setObjectSurface(off, id, "wall", lookup) : off };
  }
  if (plan.front !== undefined) return { plan, design: hang({ plan, design: now.design }, it.o, unit, spot, edge, lookup) };
  const side = it.surface?.side ?? (isDisplay(it.o, lookup) ? "front" : undefined);
  if (!side) return { plan, design: now.design };
  return setPlanFront({ plan, design: now.design }, frontFrom(edge.way, side), lookup, team);
}

/** Take one off the plan again. On a wall, its elevation no longer says how far along it is. */
export function takeOffPlan({ plan, design }: Placing, key: string): Placing {
  const { id, unit } = unitOf(key);
  const o = design.objects.find((x) => x.id === id);
  const next = withSpot(plan, key, undefined);
  if (!o || placeOf(o, unit).alongWallMm === undefined) return { plan: next, design };
  return { plan: next, design: setUnit(design, id, unit, unit === 1 && o.wall ? { wall: o.wall } : {}) };
}

/** Turn one that isn't against a wall: to an angle, or a quarter further. */
export function turnOnPlan({ plan, design }: Placing, key: string, to?: number): Placing {
  const spot = plan.placed?.find((p) => p.key === key);
  return { design, plan: spot ? withSpot(plan, key, { ...spot, angle: (to ?? spot.angle + 90) % 360 }) : plan };
}

/** Say which way of the drawing the front wall is. Devices stay where they are on the plan, so the walls they are on follow. */
export function setPlanFront(now: Placing, front: PlanWay, lookup: ProductLookup, team?: TeamDeviceTypes): Placing {
  if (now.plan.front === front) return now;
  const { placed } = planDevices(now.plan, now.design, lookup, team);
  const { devices } = onPlan(now.design, lookup, team);
  const hung = placed.filter((p) => {
    const it = devices.find((x) => x.o.id === p.id);
    return !!it && hangs(now.design, it.o, it.product, it.surface?.kind) && !!landing(now.plan, p.size, p, HELD_MM / now.plan.mmPerUnit).edge;
  });
  const plan = hung.reduce<FloorPlan>((acc, p) => withSpot(acc, p.key, p), { ...now.plan, front });
  const design = takeLengths(now.design, plan, now.plan);
  return { plan, design: hangAll({ plan, design }, lookup, hung) };
}

/**
 * A plan whose file, crop, scale or outline was changed takes the devices
 * over. On the same drawing they stay where they are on it, and one that was
 * turned or lined up with the old one says where they are. On another one they
 * keep their distances from the room's corner.
 */
export function carryPlan(before: FloorPlan, after: FloorPlan, design: RoomDesign, lookup: ProductLookup, team?: TeamDeviceTypes): Placing {
  const plan: FloorPlan = { ...after, ...(before.front === undefined ? {} : { front: before.front }) };
  const same = before.key === after.key;
  const corner = (p: FloorPlan) => (p.room.length ? { x: Math.min(...p.room.map((q) => q.x)), y: Math.min(...p.room.map((q) => q.y)) } : { x: p.crop.x, y: p.crop.y });
  const [from, to] = [corner(before), corner(after)];
  const k = before.mmPerUnit / after.mmPerUnit;
  const move = <T extends PlanSpot>(p: T): T => (same ? p : { ...p, x: to.x + (p.x - from.x) * k, y: to.y + (p.y - from.y) * k });
  const placed = !same && after.placed ? after.placed : (before.placed ?? []).map(move);
  const dims = same ? before.dims : after.dims;
  // Colors are of the drawing they were put on.
  const fills = same ? carryFills(before, plan) : after.fills;
  const next = { ...plan, ...(placed.length ? { placed } : {}), dims, fills };
  const sized = takeLengths(design, next, before);
  if (!same || next.front === undefined || !planRoom(next)) return { plan: next, design: sized };
  const on = planDevices(before, design, lookup, team).placed.filter((p) => p.side);
  return { plan: next, design: hangAll({ plan: next, design: sized }, lookup, on) };
}

/** A plan that took another one's place, for as long as nobody moved the devices on it. */
export interface Replaced {
  /** The plan that was there. */
  from: FloorPlan;
  /** Where its devices went on the new one. */
  placed: FloorPlan["placed"];
}

/**
 * As `carryPlan`, for a file that took another one's place (Aditya,
 * 2026-12-26). It lands whole, at a guessed scale perhaps, and is cropped to
 * its room and given its scale afterwards. The devices nobody has moved since
 * go by the plan that was there each time, so they end up as far from the
 * corner of the room as they were on that one.
 */
export function carryReplaced(old: Replaced | undefined, before: FloorPlan, after: FloorPlan, design: RoomDesign, lookup: ProductLookup, team?: TeamDeviceTypes): Placing {
  const usual = carryPlan(before, after, design, lookup, team);
  if (!old || old.from.key === before.key || JSON.stringify(before.placed) !== JSON.stringify(old.placed)) return usual;
  const { placed } = carryPlan(old.from, { ...after, placed: undefined }, design, lookup, team).plan;
  const plan: FloorPlan = { ...usual.plan, placed };
  return { plan, design: takeLengths(design, plan, before) };
}

/** A room's plan with what is on the ceiling where another plan of it has that, going by the corner of the room on both. */
export function takeCeiling(plan: FloorPlan, from: FloorPlan, design: RoomDesign, lookup: ProductLookup): FloorPlan {
  const above = new Set(onPlan(design, lookup).above.map((x) => x.o.id));
  const there = (from.placed ?? []).filter((p) => above.has(unitOf(p.key).id));
  const moved = carryPlan({ ...from, placed: there }, { ...plan, placed: undefined }, design, lookup).plan.placed ?? [];
  return { ...plan, placed: [...(plan.placed ?? []).filter((p) => !above.has(unitOf(p.key).id)), ...moved] };
}

/** Leave out what the room no longer has. */
export function prunePlan(plan: FloorPlan, design: RoomDesign): FloorPlan {
  if (!plan.placed?.length) return plan;
  const units = new Map<string, number>([...design.objects.map((o) => [o.id, o.bomQuantity] as const), ...design.racks.map((r: Rack) => [r.id, 1] as const)]);
  const placed = plan.placed.filter((p) => unitOf(p.key).unit <= (units.get(unitOf(p.key).id) ?? 0));
  return placed.length === plan.placed.length ? plan : { ...plan, placed };
}

// ---------------------------------------------------------------------------
// Only the positions, to save apart from the rest of a flowmap
// ---------------------------------------------------------------------------

const WallLengths = z.object({ front: z.number().positive().optional(), back: z.number().positive().optional(), left: z.number().positive().optional(), right: z.number().positive().optional() });
const distance = z.number().nonnegative().max(1_000_000);
/** What says where a device is. Null: cleared. */
const DevicePlace = z.object({
  mount: Mount.nullable().optional(),
  wall: WallSide.nullable().optional(),
  alongWallMm: distance.nullable().optional(),
  heightAffMm: distance.nullable().optional(),
  moreUnits: z.array(z.object({ wall: WallSide.optional(), alongWallMm: distance.optional() })).max(500).nullable().optional(),
});
const PLACE_FIELDS = Object.keys(DevicePlace.shape) as (keyof typeof DevicePlace.shape)[];
export const PlacesPatch = z.object({
  /** By device id: only what changed. */
  objects: z.record(z.string().min(1).max(100), DevicePlace).optional(),
  wallLengthsMm: WallLengths.nullable().optional(),
  ceilingHeightMm: z.number().positive().max(1_000_000).nullable().optional(),
});
export type PlacesPatch = z.infer<typeof PlacesPatch>;

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** What moved between two states of a flowmap. */
export function placesPatch(before: RoomDesign, after: RoomDesign): PlacesPatch {
  const was = new Map(before.objects.map((o) => [o.id, o]));
  const objects: NonNullable<PlacesPatch["objects"]> = {};
  for (const o of after.objects) {
    const w = was.get(o.id);
    if (!w || w === o) continue;
    const changed = PLACE_FIELDS.filter((f) => !same(w[f], o[f]));
    if (changed.length) objects[o.id] = Object.fromEntries(changed.map((f) => [f, o[f] ?? null]));
  }
  return {
    ...(Object.keys(objects).length ? { objects } : {}),
    ...(same(before.sketch.wallLengthsMm, after.sketch.wallLengthsMm) ? {} : { wallLengthsMm: after.sketch.wallLengthsMm ?? null }),
    ...(same(before.sketch.ceilingHeightMm, after.sketch.ceilingHeightMm) ? {} : { ceilingHeightMm: after.sketch.ceilingHeightMm ?? null }),
  };
}

export const isEmptyPatch = (p: PlacesPatch) => !Object.keys(p).length;

/** Two patches as one, the second made after the first. */
export function mergePlaces(a: PlacesPatch | undefined, b: PlacesPatch): PlacesPatch {
  if (!a) return b;
  const objects = { ...a.objects };
  for (const [id, x] of Object.entries(b.objects ?? {})) objects[id] = { ...objects[id], ...x };
  return { ...a, ...b, ...(Object.keys(objects).length ? { objects } : {}) };
}

/** A flowmap with these positions. Devices it no longer has are passed over. */
export function applyPlaces(design: RoomDesign, patch: PlacesPatch): RoomDesign {
  return {
    ...design,
    sketch: {
      ...design.sketch,
      ...(patch.wallLengthsMm === undefined ? {} : { wallLengthsMm: patch.wallLengthsMm ?? undefined }),
      ...(patch.ceilingHeightMm === undefined ? {} : { ceilingHeightMm: patch.ceilingHeightMm }),
    },
    objects: patch.objects
      ? design.objects.map((o) => {
          const x = patch.objects![o.id];
          if (!x) return o;
          const next: Record<string, unknown> = { ...o };
          for (const f of PLACE_FIELDS) if (x[f] === null) delete next[f];
          else if (x[f] !== undefined) next[f] = x[f];
          return next as DeviceObject;
        })
      : design.objects,
  };
}
