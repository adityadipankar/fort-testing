import { useEffect, useMemo, useRef, useState } from "react";
import { alongWall, doorSwing, nearestWall, onWall, openingsOnWalls, wallEdges, wallLine, withinWall, type PlanOpening, type PlanPicture, type Point } from "@signal/core";
import type { Crop } from "./crop";
import { wallsPicture, type PlanPage } from "./planFile";

export type OpeningKind = PlanOpening["kind"];
export const OPENING_KINDS: { id: OpeningKind; label: string }[] = [
  { id: "window", label: "Window" },
  { id: "door", label: "Door" },
  { id: "gap", label: "Gap" },
];

/** A place on a wall: which one, and how far along it, in units of the page. */
export interface WallSpot {
  wall: number;
  along: number;
}
/** How near a press has to be, in units of the page: `wall` to be on a wall at all, `edge` to land on an edge the drawing shows. */
export interface Reach {
  wall: number;
  edge: number;
}

/** Narrower than this is a slip of the hand. */
const LEAST_MM = 100;

/**
 * The doors, windows and gaps of a room, marked by their two edges (Aditya,
 * 2026-12-24). An edge lands on what the drawing shows across the wall, and a
 * door takes its hinge and swing from the one drawn there.
 */
export function useOpenings({ active, page, crop, mmPerUnit, room, open, thick, stored }: { active: boolean; page: PlanPage | null; crop: Crop | null; mmPerUnit: number | null; room: Point[]; /** How thick each wall is, in millimeters, for a press anywhere across it to count. */ thick?: readonly (number | null | undefined)[]; /** Nothing goes in the way back from its last corner to its first. */ open?: boolean; stored: PlanOpening[] }) {
  const sides = useMemo(() => (open ? room.map((_, i) => (i === room.length - 1 ? 0 : null)) : undefined), [open, room]);
  const [list, setList] = useState(stored);
  const [kind, setKind] = useState<OpeningKind>("window");
  const [picked, setPicked] = useState<number | null>(null);
  /** The first edge of the one being marked. */
  const [first, setFirst] = useState<WallSpot | null>(null);
  const [hover, setHover] = useState<WallSpot | null>(null);

  // ── What the drawing shows ──────────────────────────────────────────────
  const drawn = useRef<{ picture: PlanPicture; k: number } | null>(null);
  const [edges, setEdges] = useState<number[][]>([]);
  useEffect(() => {
    if (!active || !page || !crop || !mmPerUnit || room.length < 2) return;
    let on = true;
    drawn.current = null;
    setEdges([]);
    void wallsPicture(page, crop, mmPerUnit, 2).then((d) => {
      if (!on || !d) return;
      drawn.current = d;
      setEdges(wallEdges(d.picture, mmPerUnit / d.k, room.map((p) => toPicture(p, crop, d.k))).map((all) => all.map((s) => s / d.k)));
    }, () => undefined);
    return () => void (on = false);
  }, [active, page, crop, mmPerUnit, room]);

  const placed = useMemo(() => (mmPerUnit ? openingsOnWalls({ room, walls: sides, openings: list, mmPerUnit }) : []), [room, sides, list, mmPerUnit]);
  const least = LEAST_MM / (mmPerUnit ?? 1);
  const spotOn = (wall: number, at: Point, reach: Reach, free: boolean, but?: PlanOpening): WallSpot => {
    const line = wallLine(room, wall)!;
    const along = alongWall(line, at);
    if (free) return { wall, along };
    const others = placed.filter((o) => o.wall === wall && o.opening !== but).flatMap((o) => [alongWall(line, o.from), alongWall(line, o.to)]);
    let best = along;
    let far = reach.edge;
    for (const s of [0, line.long, ...others, ...(edges[wall] ?? [])]) if (Math.abs(s - along) < far) [best, far] = [s, Math.abs(s - along)];
    return { wall, along: best };
  };
  /** Where a press at `at` lands: the second edge stays on the first one's wall. */
  const spotAt = (at: Point, reach: Reach, free: boolean): WallSpot | null => {
    if (first) return spotOn(first.wall, at, reach, free);
    const near = nearestWall(room, at, sides);
    return near && withinWall(near, mmPerUnit && thick?.[near.wall] ? thick[near.wall]! / mmPerUnit : null, reach.wall) ? spotOn(near.wall, at, reach, free) : null;
  };
  /** Between two places on a wall, in the order the wall runs. */
  const between = (kind: OpeningKind, s: WallSpot, t: number): PlanOpening => {
    const line = wallLine(room, s.wall)!;
    return { kind, a: onWall(line, Math.min(s.along, t)), b: onWall(line, Math.max(s.along, t)) };
  };

  /** Everything marked, on a page that was turned. */
  const turn = (to: (p: Point) => Point) => (setFirst(null), setHover(null), setList(list.map((o) => ({ ...o, a: to(o.a), b: to(o.b) }))));
  const press = (at: Point, reach: Reach, free: boolean) => {
    const spot = spotAt(at, reach, free);
    setPicked(null);
    if (!spot) return;
    if (!first) return (setFirst(spot), setHover(spot));
    if (Math.abs(spot.along - first.along) < least) return;
    const [from, to] = [Math.min(first.along, spot.along), Math.max(first.along, spot.along)];
    const d = drawn.current;
    const swing = kind === "door" && d && crop && mmPerUnit ? doorSwing(d.picture, mmPerUnit / d.k, room.map((p) => toPicture(p, crop, d.k)), first.wall, from * d.k, to * d.k) : null;
    const added: PlanOpening[] = swing ? swing.map((s) => ({ ...s, kind, a: fromPicture(s.a, crop!, d!.k), b: fromPicture(s.b, crop!, d!.k) })) : [between(kind, first, spot.along)];
    setList([...list, ...added]);
    // A door is picked, to turn it if it opens the other way.
    setPicked(kind === "door" && added.length === 1 ? list.length : null);
    setFirst(null);
    setHover(null);
  };

  const at = picked === null ? undefined : placed.find((o) => o.opening === list[picked]);
  const change = (i: number, to: Partial<PlanOpening>) => setList((all) => all.map((o, k) => (k === i ? { ...o, ...to } : o)));
  /** Pull one edge of the picked opening along its wall. */
  const pull = (end: "from" | "to", p: Point, reach: Reach, free: boolean) => {
    if (picked === null || !at) return;
    const line = wallLine(room, at.wall)!;
    const other = alongWall(line, end === "from" ? at.to : at.from);
    const { along } = spotOn(at.wall, p, reach, free, at.opening);
    const s = end === "from" ? Math.min(along, other - least) : Math.max(along, other + least);
    // `a` is the later edge when the opening was marked the other way round.
    change(picked, { [(end === "from") !== at.turned ? "a" : "b"]: onWall(line, Math.min(line.long, Math.max(0, s))) });
  };
  const widthMm = at && mmPerUnit ? Math.hypot(at.to.x - at.from.x, at.to.y - at.from.y) * mmPerUnit : 0;
  /** Keeps the middle where it is, as far as the wall goes. */
  const setWidth = (mm: number) => {
    if (picked === null || !at || !mmPerUnit || !(mm >= LEAST_MM)) return;
    const line = wallLine(room, at.wall)!;
    const wide = Math.min(line.long, mm / mmPerUnit);
    const mid = (alongWall(line, at.from) + alongWall(line, at.to)) / 2;
    const s = Math.min(line.long - wide, Math.max(0, mid - wide / 2));
    const [from, to] = [onWall(line, s), onWall(line, s + wide)];
    change(picked, at.turned ? { a: to, b: from } : { a: from, b: to });
  };
  const flip = (which: "flipX" | "flipY") => picked !== null && change(picked, { [which]: !list[picked]![which] || undefined });
  const remove = () => {
    if (picked === null) return;
    setList(list.filter((_, k) => k !== picked));
    setPicked(null);
  };
  /** Let go of what is being done, one thing at a time. False when there was nothing. */
  const letGo = () => {
    if (first) return (setFirst(null), setHover(null), true);
    if (picked !== null) return (setPicked(null), true);
    return false;
  };

  return {
    placed,
    /** Also the ones no wall is near now. */
    all: list,
    kind,
    /** Mark these from now on. */
    setKind: (k: OpeningKind) => (setKind(k), setPicked(null)),
    picked: at,
    pick: (o: PlanOpening) => (setPicked(list.indexOf(o)), setFirst(null), setHover(null)),
    first,
    hover,
    /** The one being marked, as it would be. */
    drawing: first && hover && hover.wall === first.wall && Math.abs(hover.along - first.along) >= least && mmPerUnit ? openingsOnWalls({ room, walls: sides, mmPerUnit, openings: [between(kind, first, hover.along)] })[0] : undefined,
    pointAt: (s: WallSpot) => onWall(wallLine(room, s.wall)!, s.along),
    move: (p: Point | null, reach: Reach, free: boolean) => setHover(p && spotAt(p, reach, free)),
    press,
    turn,
    put: (all: PlanOpening[]) => (setList(all), setPicked(null), setFirst(null), setHover(null)),
    pull,
    widthMm,
    setWidth,
    become: (k: OpeningKind) => picked !== null && change(picked, { kind: k }),
    flip,
    remove,
    letGo,
    reset: () => (setList([]), setPicked(null), setFirst(null)),
    /** To store: only what is still on a wall. */
    kept: placed.length ? placed.map((o) => o.opening) : undefined,
  };
}
export type Openings = ReturnType<typeof useOpenings>;

const toPicture = (p: Point, crop: Crop, k: number): Point => ({ x: (p.x - crop.x) * k, y: (p.y - crop.y) * k });
const fromPicture = (p: Point, crop: Crop, k: number): Point => ({ x: crop.x + p.x / k, y: crop.y + p.y / k });

