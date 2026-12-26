import type { FloorPlan, PlanOpening } from "./drawingPackage";

type Pt = { x: number; y: number };

export interface OpeningOnWall {
  opening: PlanOpening;
  /** The wall it is in: from this corner to the next. */
  wall: number;
  /** Its edges on that wall, in the corners' order. */
  from: Pt;
  to: Pt;
  /** Whether `a` is the later of the two along the wall. */
  turned: boolean;
}

/** An opening further from every wall than this belongs to an outline that has since moved away. */
const FAR_MM = 600;

/** One wall of an outline: its first corner, the way along it, the way out of the room, and its length. */
export interface WallLine {
  p: Pt;
  u: Pt;
  out: Pt;
  long: number;
}

/**
 * Whether an outline is open (Aditya, 2026-12-25): a room needn't be a closed
 * box, and can be a single wall. The side from its last corner back to its
 * first then has no wall, which is told by a thickness of 0.
 */
export const isOpen = ({ room, walls }: { room: readonly Pt[]; walls?: readonly (number | null | undefined)[] }) => room.length >= 2 && walls?.[room.length - 1] === 0;
/** Whether there is no wall from corner `wall` to the next: a thickness of 0, the open side of an outline or a gap cut out of a wall (Aditya, 2026-12-25: a gap splits the wall into two, each with its own thickness). */
export const noWall = ({ walls }: { walls?: readonly (number | null | undefined)[] }, wall: number) => walls?.[wall] === 0;

type Shape = { room: readonly Pt[]; walls?: readonly (number | null | undefined)[] };
/** The sides a room's corners stand on, from corner `i` to the next, without the ones that have no wall. */
export const wallSpans = <P extends Pt>(room: readonly P[], shape: Shape): [P, P][] => room.flatMap((p, i) => (noWall(shape, i) ? [] : [[p, room[(i + 1) % room.length]!] as [P, P]]));
/** The sides with no wall, from corner `i` to the next. */
export const noWallSpans = <P extends Pt>(room: readonly P[], shape: Shape): [P, P][] => room.flatMap((p, i) => (noWall(shape, i) ? [[p, room[(i + 1) % room.length]!] as [P, P]] : []));

/**
 * The wall cut through between `from` and `to` along it, in the room's units
 * (Aditya, 2026-12-25): the gap's ends become corners, and the stretch between
 * them has no wall, so the two parts are walls of their own, each with its own
 * thickness. An end at a corner adds no corner there.
 */
export function splitWall({ room, walls }: Shape, wall: number, from: number, to: number): { room: Pt[]; walls: (number | null)[] } {
  const line = wallLine(room, wall);
  const thick = walls?.[wall] ?? null;
  const [s, t] = [Math.max(0, Math.min(from, to)), Math.min(line?.long ?? 0, Math.max(from, to))];
  const keep = (i: number) => ({ p: room[i]!, t: walls?.[i] ?? null });
  if (!line || t - s < 1e-6) return { room: [...room], walls: room.map((_, i) => keep(i).t) };
  // The corners of the gap, and the wall each one starts: the part before, no wall, the part after.
  const ends: { p: Pt; t: number | null }[] = [];
  if (s > 1e-6) ends.push({ p: room[wall]!, t: thick });
  ends.push({ p: s > 1e-6 ? onWall(line, s) : room[wall]!, t: 0 });
  if (line.long - t > 1e-6) ends.push({ p: onWall(line, t), t: thick });
  const made = [...room.slice(0, wall).map((_, i) => keep(i)), ...ends, ...room.slice(wall + 1).map((_, i) => keep(wall + 1 + i))];
  return { room: made.map((e) => ({ x: e.p.x, y: e.p.y })), walls: made.map((e) => e.t) };
}

/** Whether a side with no wall is a gap cut out of a wall: it runs on between two walls that lie along it. */
export function isGap(shape: Shape, wall: number): boolean {
  const n = shape.room.length;
  if (n < 4 || !noWall(shape, wall)) return false;
  const [before, after] = [(wall + n - 1) % n, (wall + 1) % n];
  const [l, m, o] = [wallLine(shape.room, before), wallLine(shape.room, wall), wallLine(shape.room, after)];
  if (!l || !m || !o || noWall(shape, before) || noWall(shape, after)) return false;
  const along = (a: WallLine) => a.u.x * m.u.x + a.u.y * m.u.y;
  return along(l) > 0.98 && along(o) > 0.98;
}

/** The gap `wall` closed up again: the walls on either side become one, with the thickness of the one before. */
export function joinWalls(shape: Shape, wall: number): { room: Pt[]; walls: (number | null)[] } | null {
  if (!isGap(shape, wall)) return null;
  const n = shape.room.length;
  const gone = new Set([wall, (wall + 1) % n]);
  const kept = shape.room.map((p, i) => ({ p, t: shape.walls?.[i] ?? null })).filter((_, i) => !gone.has(i));
  return { room: kept.map((e) => ({ x: e.p.x, y: e.p.y })), walls: kept.map((e) => e.t) };
}
/** Whether there are walls to draw: a closed room's, or an open outline's from one wall up. */
export const hasWalls = (plan: { room: readonly Pt[]; walls?: readonly (number | null | undefined)[] }) => plan.room.length >= 3 || isOpen(plan);

/** Which side of its walls an outline's room is on, as the sign of its area: 1 when it runs clockwise on the page. Along a straight line there is no telling, and it is always the same one. */
export function windingOf(room: readonly Pt[]): 1 | -1 {
  let [area, long] = [0, 0];
  room.forEach((a, i) => {
    const b = room[(i + 1) % room.length]!;
    // From the first corner, so a small room far out on a large page is told as well.
    area += (a.x - room[0]!.x) * (b.y - room[0]!.y) - (b.x - room[0]!.x) * (a.y - room[0]!.y);
    long += (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  });
  return area > long * 1e-6 ? 1 : -1;
}

/** Null for a wall with no length. */
export function wallLine(room: readonly Pt[], wall: number): WallLine | null {
  const [p, q] = [room[wall]!, room[(wall + 1) % room.length]!];
  const long = Math.hypot(q.x - p.x, q.y - p.y);
  if (long < 1e-6) return null;
  const u = { x: (q.x - p.x) / long, y: (q.y - p.y) / long };
  const turn = windingOf(room);
  return { p, u, out: { x: u.y * turn, y: -u.x * turn }, long };
}

/** The point so far along a wall, and so far out of the room from it. */
export const onWall = ({ p, u, out }: WallLine, along: number, off = 0): Pt => ({ x: p.x + u.x * along + out.x * off, y: p.y + u.y * along + out.y * off });

/** How far along a wall the nearest point to `at` is, never past its corners. */
export const alongWall = ({ p, u, long }: WallLine, at: Pt) => Math.min(long, Math.max(0, (at.x - p.x) * u.x + (at.y - p.y) * u.y));

/** The wall nearest to a point, how far along it that is, how far away, and how far out from the room (`outward`, less than zero inside it). With the `walls` of an open outline, never its open side. */
export function nearestWall(room: readonly Pt[], at: Pt, walls?: readonly (number | null | undefined)[]): { wall: number; along: number; far: number; outward: number } | null {
  let best: { wall: number; along: number; far: number; outward: number } | null = null;
  room.forEach((_, wall) => {
    const line = walls?.[wall] === 0 ? null : wallLine(room, wall);
    if (!line) return;
    const along = alongWall(line, at);
    const p = onWall(line, along);
    const far = Math.hypot(p.x - at.x, p.y - at.y);
    if (!best || far < best.far) best = { wall, along, far, outward: (at.x - p.x) * line.out.x + (at.y - p.y) * line.out.y };
  });
  return best;
}

/**
 * Whether a point is on a wall: within `slack` of its inside line, or
 * anywhere across its thickness and `slack` beyond (Aditya, 2026-12-25: a
 * door or a window is marked by clicking anywhere in the thickness of the
 * wall). `thick` is the wall's thickness in the room's units.
 */
export const withinWall = (near: { far: number; outward: number }, thick: number | null | undefined, slack: number): boolean => near.far <= slack || (near.outward >= 0 && near.outward <= (thick ?? 0) + slack);

/** Where each opening is in the room's walls. One that is no longer near a wall is left out, and comes back if a wall does. */
export function openingsOnWalls(plan: Pick<FloorPlan, "room" | "openings" | "mmPerUnit"> & Partial<Pick<FloorPlan, "walls">>): OpeningOnWall[] {
  if (!hasWalls(plan)) return [];
  return (plan.openings ?? []).flatMap((opening) => {
    const [a, b] = [opening.a, opening.b];
    let best: (OpeningOnWall & { far: number }) | undefined;
    plan.room.forEach((_, wall) => {
      const line = plan.walls?.[wall] === 0 ? null : wallLine(plan.room, wall);
      if (!line) return;
      const [s, t] = [alongWall(line, a), alongWall(line, b)];
      if (Math.abs(t - s) < 1e-6) return;
      const [sa, tb] = [onWall(line, s), onWall(line, t)];
      // Both edges count, so an opening near a corner stays in its own wall.
      const far = Math.max(Math.hypot(sa.x - a.x, sa.y - a.y), Math.hypot(tb.x - b.x, tb.y - b.y));
      if (!best || far < best.far) best = { opening, wall, from: s < t ? sa : tb, to: s < t ? tb : sa, turned: s > t, far };
    });
    if (!best || best.far * plan.mmPerUnit > FAR_MM) return [];
    const { far: _far, ...found } = best;
    return [found];
  });
}
