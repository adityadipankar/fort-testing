import type { TeamDeviceTypes } from "./deviceSpecs";
import type { FloorPlan } from "./drawingPackage";
import { ASSUMED_CEILING_MM, elevationDevice, wallElevations, type ElevationDevice, type ElevationOpening, type Elevations, type WallElevation } from "./elevations";
import type { DeviceObject, Point, RoomDesign, WallSide } from "./model";
import type { ProductLookup } from "./ops";
import { isGap, noWall, openingsOnWalls } from "./planOpenings";
import { against, HELD_MM, moveOnWall, planDevices, planRoom, sideAt, takeOffPlan, unitKey, unitOf, wallLength, withSpot, withUnitPlace, type PlanEdge, type Placing, type WallMove } from "./planPlaces";
import { areaWalls, objectSurface, setObjectSurface, WALL_SIDES } from "./roomPlaces";
import { deviceSize } from "./sizes";

/**
 * Every wall of a room for itself, read from the outline on its floor plan
 * (Aditya, 2026-12-26). A flowmap knows four sides and how far along one a
 * device is. In a room with more corners than four, several walls face the
 * same way: each is a stretch of that side, and has an elevation of its own.
 * What is kept stays the side and the distance, so nothing has to be converted
 * when a room is outlined, or outlined again.
 *
 * The other rooms on the same drawing have walls too. The flowmap has no sides
 * for those, so a device on one is where it was put on the plan.
 */
export interface PlanWall {
  /** "left", "left:2" for the next one on that side, "r2:left" in the second room. */
  key: string;
  side: WallSide;
  /** "Left wall 2". */
  label: string;
  /** Which room on the drawing: 0 is the one the flowmap's sides are of. */
  room: number;
  lengthMm: number;
  /** Where on its side it starts, as the flowmap measures along it. */
  fromMm: number;
  /** Millimetres of wall to one along its side: more than 1 when it is at an angle. */
  per: number;
  /** The one wall on its side, so the length typed for the side is its own. */
  whole: boolean;
  /** From left to right as you face it, with the stretch of the side each covers, in the plan's units. */
  edges: (PlanEdge & { index: number; from: number; to: number })[];
  along: Point;
}

/** A step in a wall no deeper than this, or a column's side, doesn't make it two walls. */
const STEP_MM = 300;
/** Walls that turn less than this at a corner (about 14 degrees) are one, as when a curve was traced. */
const STRAIGHT = 0.97;

const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const gap = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

type Outline = Pick<FloorPlan, "room" | "mmPerUnit" | "front"> & Partial<Pick<FloorPlan, "walls" | "moreRooms" | "unscaled" | "openings">>;
type Shape = Pick<FloorPlan, "room"> & Partial<Pick<FloorPlan, "walls" | "openings">>;
const roomsOf = (plan: Outline): Shape[] => [plan, ...(plan.moreRooms ?? [])];

/** The corners' walls, by the first corner, put together where they are one wall. */
function stretches(shape: Shape, edges: readonly PlanEdge[], mmPerUnit: number): number[][] {
  const n = shape.room.length;
  const at = shape.room.map((a, i) => edges.find((e) => e.a === a && e.b === shape.room[(i + 1) % n]));
  const group = at.map((_, i) => i);
  const top = (i: number): number => (group[i] === i ? i : top(group[i]!));
  const way = (e: PlanEdge) => ({ x: (e.b.x - e.a.x) / gap(e.a, e.b), y: (e.b.y - e.a.y) / gap(e.a, e.b) });
  at.forEach((e, i) => {
    if (!e) return;
    // The next wall that goes on in the same way, past a gap or a shallow step.
    for (let k = 1; k <= Math.min(4, n - 1); k++) {
      const j = (i + k) % n;
      const next = at[j];
      if (next && next.way === e.way && dot(way(e), way(next)) > STRAIGHT) return void (group[top(j)] = top(i));
      if (next ? gap(next.a, next.b) * mmPerUnit > STEP_MM : !(noWall(shape, j) && isGap(shape, j))) return;
    }
  });
  const by = new Map<number, number[]>();
  at.forEach((e, i) => e && by.set(top(i), [...(by.get(top(i)) ?? []), i]));
  return [...by.values()];
}

/** Every wall of the plan's rooms. None until it has a scale and a front. */
export function planWalls(plan: Outline, design: RoomDesign): PlanWall[] {
  const { front, mmPerUnit } = plan;
  if (front === undefined || plan.unscaled) return [];
  return roomsOf(plan).flatMap((shape, room) => {
    const outline = planRoom(shape);
    if (!outline) return [];
    const found = stretches(shape, outline.edges, mmPerUnit).map((list) => {
      const first = shape.room[list[0]!]!;
      const { way } = outline.edges.find((e) => e.a === first)!;
      const w = outline.ways[way];
      const side = sideAt(way, front);
      const edges = list
        .map((index) => {
          const e = outline.edges.find((x) => x.a === shape.room[index] && x.b === shape.room[(index + 1) % shape.room.length])!;
          const [p, q] = [dot(e.a, w.along), dot(e.b, w.along)];
          return { ...e, index, from: Math.min(p, q), to: Math.max(p, q) };
        })
        .sort((p, q) => p.from - q.from);
      const [from, to] = [Math.min(...edges.map((e) => e.from)), Math.max(...edges.map((e) => e.to))];
      const across = edges.reduce((sum, e) => sum + e.to - e.from, 0);
      const slant = edges.reduce((sum, e) => sum + gap(e.a, e.b), 0) / across;
      // Hardly at an angle: the side's length, as it was typed or measured, is the wall's.
      const per = slant < 1.005 ? 1 : slant;
      // A wall the flowmap has another length for is drawn at that one.
      const mm = room ? mmPerUnit : wallLength(design, side, w, mmPerUnit) / (w.to - w.from);
      return { side, room, edges, along: w.along, per, from, fromMm: Math.round((from - w.from) * mm), lengthMm: Math.max(1, Math.round((to - from) * mm * per)), deep: dot(edges[0]!.a, w.out) };
    });
    return WALL_SIDES.flatMap(({ id: side, label }) => {
      const on = found.filter((x) => x.side === side).sort((a, b) => a.from - b.from || b.deep - a.deep);
      // A column's sides only count after the real walls, so those keep their names.
      const walls = on.filter((x) => x.lengthMm > STEP_MM);
      const small = on.filter((x) => x.lengthMm <= STEP_MM);
      return [...walls, ...small].map(({ from: _from, deep: _deep, ...x }, i): PlanWall => {
        const name = `${label}${walls.length > 1 || i ? ` ${i + 1}` : ""}`;
        return { ...x, key: `${room ? `r${room + 1}:` : ""}${side}${i ? `:${i + 1}` : ""}`, label: room ? `${name}, room ${room + 1}` : name, whole: !room && on.length === 1 };
      });
    });
  });
}

/** The wall a spot on the plan has its back to, among these. */
function nearest(walls: readonly PlanWall[], back: Point): { wall: PlanWall; off: number; at: number } | undefined {
  let best: { wall: PlanWall; off: number; at: number } | undefined;
  for (const wall of walls)
    for (const { a, b } of wall.edges) {
      const l = { x: b.x - a.x, y: b.y - a.y };
      const t = Math.min(1, Math.max(0, dot({ x: back.x - a.x, y: back.y - a.y }, l) / dot(l, l)));
      const p = { x: a.x + t * l.x, y: a.y + t * l.y };
      const off = gap(p, back);
      if (!best || off < best.off - 1e-9) best = { wall, off, at: dot(p, wall.along) };
    }
  return best;
}

const startOf = (wall: PlanWall) => wall.edges[0]!.from;
const endOf = (wall: PlanWall) => Math.max(...wall.edges.map((e) => e.to));
/** How far along its elevation a place on the plan is. */
const xOf = (wall: PlanWall, u: number) => Math.round(((u - startOf(wall)) / (endOf(wall) - startOf(wall))) * wall.lengthMm);

/** Its doors, windows and gaps. */
function openingsOf(plan: Outline, wall: PlanWall): ElevationOpening[] {
  const shape = roomsOf(plan)[wall.room]!;
  const span = (kind: ElevationOpening["kind"], a: Point, b: Point): ElevationOpening => {
    const [p, q] = [xOf(wall, dot(a, wall.along)), xOf(wall, dot(b, wall.along))];
    return { kind, fromMm: Math.min(p, q), toMm: Math.max(p, q) };
  };
  const has = new Set(wall.edges.map((e) => e.index));
  const n = shape.room.length;
  return [
    ...openingsOnWalls({ room: shape.room, walls: shape.walls, openings: shape.openings, mmPerUnit: plan.mmPerUnit }).flatMap((o) => (has.has(o.wall) ? [span(o.opening.kind, o.from, o.to)] : [])),
    ...shape.room.flatMap((a, i) => (isGap(shape, i) && has.has((i + n - 1) % n) && has.has((i + 1) % n) ? [span("gap", a, shape.room[(i + 1) % n]!)] : [])),
  ].sort((p, q) => p.fromMm - q.fromMm);
}

export interface PlanElevations extends Elevations {
  walls: (WallElevation & { on?: PlanWall })[];
}

/**
 * The room's elevations by its floor plan: every wall with a device on it, in
 * the order you go round, each with its own devices, doors and windows. A
 * device nobody has put along its side yet is shown on the longest wall there,
 * as not set. Without an outline to go by, they are the flowmap's four sides.
 */
export function planElevations(plan: FloorPlan, design: RoomDesign, lookup: ProductLookup, team?: TeamDeviceTypes): PlanElevations {
  const base = wallElevations(design, lookup, team);
  const all = planWalls(plan, design);
  if (!all.length) return base;
  const sides = areaWalls(design, lookup);
  const spots = new Map(planDevices(plan, design, lookup, team).placed.map((p) => [p.key, p]));
  const on = new Map<string, ElevationDevice[]>();
  const waiting = new Map<string, { o: DeviceObject; quantity: number }[]>();
  const unplaced: DeviceObject[] = [];
  const kept: WallElevation[] = [];
  for (const o of design.objects) {
    const surface = objectSurface(design, o, lookup, sides);
    if (surface?.kind !== "wall") continue;
    const found = Array.from({ length: Math.min(o.bomQuantity, 1 + Math.max(o.moreUnits?.length ?? 0, ...[...spots.values()].filter((p) => p.id === o.id).map((p) => unitOf(p.key).unit - 1))) }, (_, i) => i + 1).flatMap((unit) => {
      const p = spots.get(unitKey(o.id, unit));
      if (!p) return [];
      const [turn, deep] = [(p.angle * Math.PI) / 180, p.size.depthMm / 2 / plan.mmPerUnit];
      const back = { x: p.x + Math.sin(turn) * deep, y: p.y - Math.cos(turn) * deep };
      const near = nearest(all.filter((w) => (p.side ? !w.room && w.side === p.side : w.room > 0)), back);
      if (!near || (!p.side && near.off * plan.mmPerUnit > HELD_MM)) return [];
      const { wall } = near;
      const x = p.side ? Math.round((p.alongMm! - wall.fromMm) * wall.per) : xOf(wall, near.at);
      return [{ unit, wall, xMm: Math.min(wall.lengthMm, Math.max(0, x)) }];
    });
    const apart = found.filter((f) => f.unit > 1);
    const first = found.find((f) => f.unit === 1);
    const quantity = o.bomQuantity - apart.length;
    for (const f of [...(first && quantity > 0 ? [first] : []), ...apart]) {
      const d = elevationDevice(design, o, { unit: f.unit, quantity: f.unit === 1 ? quantity : 1, side: f.wall.side, xMm: f.xMm, xSet: true }, lookup, team, true);
      on.set(f.wall.key, [...(on.get(f.wall.key) ?? []), d]);
    }
    if (first || quantity <= 0) continue;
    const here = all.filter((w) => !w.room && w.side === surface.side);
    if (!surface.side) unplaced.push(o);
    else if (!here.length) {
      // The outline is open on that side, so the flowmap's own wall stands in.
      const was = base.walls.find((w) => w.side === surface.side);
      if (was && !kept.includes(was)) kept.push(was);
    } else {
      const { key } = here.reduce((a, b) => (b.lengthMm > a.lengthMm ? b : a));
      waiting.set(key, [...(waiting.get(key) ?? []), { o, quantity }]);
    }
  }
  const typed = design.sketch.wallLengthsMm;
  const walls = all.flatMap((wall): PlanElevations["walls"] => {
    const late = waiting.get(wall.key) ?? [];
    const was = base.walls.find((w) => w.side === wall.side);
    const devices = [
      ...(on.get(wall.key) ?? []),
      ...late.map(({ o, quantity }, i) => {
        // Alone on its side, the wall has it where the sketch does.
        const sketched = wall.whole && wall.per === 1 ? was?.devices.find((d) => d.id === o.id && d.unit === 1)?.xMm : undefined;
        return elevationDevice(design, o, { unit: 1, quantity, side: wall.side, xMm: Math.min(wall.lengthMm, sketched ?? Math.round((wall.lengthMm * (i + 1)) / (late.length + 1))), xSet: false }, lookup, team, true);
      }),
    ];
    if (!devices.length) return [];
    const openings = openingsOf(plan, wall);
    const ceiling = design.sketch.ceilingHeightMm ?? undefined;
    return [
      {
        key: wall.key,
        side: wall.side,
        label: wall.label,
        ...(wall.whole && was?.areaName ? { areaName: was.areaName } : {}),
        lengthMm: wall.lengthMm,
        length: !wall.room && typed?.[wall.side] ? "set" : "sketch",
        heightMm: ceiling ?? ASSUMED_CEILING_MM,
        heightKnown: ceiling !== undefined,
        devices: devices.sort((a, b) => a.xMm - b.xMm || a.heightMm - b.heightMm),
        ...(openings.length ? { openings } : {}),
        on: wall,
      },
    ];
  });
  return { walls: [...walls, ...kept], unplaced };
}

/**
 * Put one unit of a device somewhere on a wall of the plan, or move it there:
 * on its elevation, and on the plan with it. Distances are the elevation's. A
 * measurement that isn't given stays, and one that is there but undefined is
 * cleared.
 */
export function placeOnWall(now: Placing, wall: PlanWall, key: string, to: WallMove, lookup: ProductLookup, team?: TeamDeviceTypes): Placing {
  const { id, unit } = unitOf(key);
  const o = now.design.objects.find((x) => x.id === id);
  if (!o) return now;
  const high = "heightAffMm" in to ? { ...now, design: moveOnWall(now.design, key, { heightAffMm: to.heightAffMm }) } : now;
  if (!("alongWallMm" in to)) return high;
  if (to.alongWallMm === undefined) return takeOffPlan(high, key);
  const x = Math.min(wall.lengthMm, Math.max(0, to.alongWallMm));
  const u = startOf(wall) + (x / wall.lengthMm) * (endOf(wall) - startOf(wall));
  // In a gap or on a step, the nearest bit of wall holds it.
  const off = (e: PlanWall["edges"][number]) => Math.max(0, e.from - u, u - e.to);
  const edge = wall.edges.reduce((a, b) => (off(b) < off(a) ? b : a));
  const [ua, ub] = [dot(edge.a, wall.along), dot(edge.b, wall.along)];
  const t = Math.min(1, Math.max(0, (u - ua) / (ub - ua)));
  const at = { x: edge.a.x + t * (edge.b.x - edge.a.x), y: edge.a.y + t * (edge.b.y - edge.a.y) };
  const size = deviceSize(o.productId ? lookup(o.productId) : undefined, o.objectType, team);
  const plan = withSpot(high.plan, key, against(at, edge, size.depthMm, high.plan.mmPerUnit));
  const put = (design: RoomDesign, place: { wall?: WallSide; alongWallMm?: number }): RoomDesign => ({ ...design, objects: design.objects.map((d) => (d.id === id ? withUnitPlace(d, unit, place) : d)) });
  const mounted = objectSurface(high.design, o, lookup)?.kind === "wall";
  // In another room, only the plan can say where it is.
  if (wall.room) return { plan, design: put(mounted ? high.design : setObjectSurface(high.design, id, "wall", lookup), {}) };
  const design = unit === 1 || !mounted ? setObjectSurface(high.design, id, wall.side, lookup) : high.design;
  const side = unit === 1 ? design.objects.find((d) => d.id === id)!.wall : wall.side;
  return { plan, design: put(design, { ...(side ? { wall: side } : {}), alongWallMm: Math.max(0, Math.round(wall.fromMm + x / wall.per)) }) };
}
