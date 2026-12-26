import { useCallback, useEffect, useRef, useState } from "react";
import { alongWall, hasWalls, nearestWall, onWall, openingsOnWalls, splitWall, wallLine, withinWall, type FloorPlan, type OpeningOnWall, type PlanOpening, type Point } from "@signal/core";
import { openingShape, paperToPlan, planToPaper, wallThick, type PlanFrame } from "@signal/report";
import { palette } from "@signal/tokens";
import { CORNER_HANDLE_R } from "../ui/selectionStyle";
import { caughtAlong, caughtMove } from "./openingCatch";
import type { usePlanPlacing } from "./usePlanPlacing";

/*
 * The doors and windows of a room picked from a plan, changed right on its
 * sheet (Aditya, 2026-12-25): click the room, then one of the openings Rigg
 * marked in its walls, and it gets a handle at each end to drag along the
 * wall, moves from its middle, takes a typed width in the panel, and goes
 * with Delete. Door, Window and Gap are tools of the sheet's toolbar (Aditya,
 * 2026-12-25): with one in hand, two clicks on a wall of any room add one, it
 * stays picked, and the tool stays in hand for the next. An end snaps to the
 * wall's ends and to the other openings on it, and lines up with the corners and
 * openings straight above, below, left or right of it. Every change is one the undo
 * takes back. Tracing isn't needed, and the room's other rooms are changed
 * alike.
 */

export type OpeningKind = PlanOpening["kind"];
/** Which of a plan's rooms: 0 is the plan's own, then its other rooms in order, as the sheet marks them. */
type RoomAt = number;
/** A place on a wall of one of the rooms, in the plan's units. */
interface Spot {
  room: RoomAt;
  wall: number;
  along: number;
  /** How far out from the wall's inner edge its point shows: none, or the wall's thickness on the outer edge (Aditya, 2026-12-26). */
  off: number;
  /** The point it lined up with, for the dashed guide. */
  to?: Point | null;
}

export interface PickedOpening {
  part: string;
  room: RoomAt;
  index: number;
}
/** A place on a wall of one of the rooms of a part. */
type SpotOn = Spot & { part: string };
type Keys = Pick<PointerEvent, "metaKey" | "ctrlKey">;
interface Adding {
  /** The part being worked on: where the first click was, else where the pointer is. */
  part: string | null;
  kind: OpeningKind;
  first: SpotOn | null;
  hover: SpotOn | null;
}
interface Drag {
  picked: PickedOpening;
  /** Which end is pulled, or the whole opening from its middle. */
  end: "from" | "to" | "move";
  /** How far along the wall it was taken hold of. */
  grab: number;
  was: PlanOpening;
  on: OpeningOnWall;
  /** Where it is now, once it has moved. */
  now?: PlanOpening;
  /** The end that lined up with a point, and that point. */
  guide?: { at: Point; to: Point } | null;
}

/** Narrower than this is a slip of the hand. */
const LEAST_MM = 100;
/** How far from a wall a click still lands on it. */
const REACH_MM = 400;
/** An end this close to the wall's end, or to another opening, lands on it. */
const SNAP_PX = 8;
const AZURE = palette.azure[600];

export const OPENINGS_CSS =
  `.fp-found-one{cursor:pointer;}.fp-found-one.on path,.fp-found-one.hover path{stroke-width:0.8;}.fp-found-one.ghost{cursor:grabbing;}` +
  // Hovered, an opening shows in its own colour, clearly (Aditya, 2026-12-25): a window violet, a door amber.
  `.fp-found .fp-found-one.hover{color:${AZURE};}.fp-found .fp-found-one.hover[data-kind=door]{color:${palette.warning[600]};}.fp-found .fp-found-one.hover[data-kind=window]{color:${palette.violet[700]};}` +
  `.fp-found .fp-found-one.hover .fp-found-band{fill-opacity:0.5;}.fp-found .fp-found-one.hover .fp-found-in{fill-opacity:0.3;}` +
  `.fp-op-knob{fill:${palette.print.paper};stroke:${AZURE};stroke-width:2;cursor:grab;}.fp-op-knob:active{cursor:grabbing;}.fp-op-hit{fill:transparent;cursor:grab;}.fp-op-first{fill:${AZURE};}.fp-op-guide{stroke:${AZURE};opacity:0.7;pointer-events:none;}` +
  // An end lights up under the pointer, to say it can be dragged (Aditya, 2026-12-25).
  `.fp-op-tools [data-end]:hover .fp-op-knob{fill:${AZURE};}` +
  `.adding .fig>svg,.adding .fig>svg *{cursor:crosshair !important;}`;

/** The plan's rooms as the sheet marks them. */
const roomsOf = (plan: FloorPlan) => [{ room: plan.room, walls: plan.walls, openings: plan.openings }, ...(plan.moreRooms ?? [])];
/** The plan with one room's openings changed. */
function withOpenings(plan: FloorPlan, at: RoomAt, openings: PlanOpening[]): FloorPlan {
  const kept = openings.length ? openings : undefined;
  if (at === 0) return { ...plan, openings: kept };
  return { ...plan, moreRooms: plan.moreRooms?.map((r, i) => (i === at - 1 ? { ...r, openings: kept } : r)) };
}

/** The plan with one room's corners and walls changed. */
function withShape(plan: FloorPlan, at: RoomAt, shape: { room: Point[]; walls: (number | null)[] }): FloorPlan {
  if (at === 0) return { ...plan, ...shape };
  return { ...plan, moreRooms: plan.moreRooms?.map((r, i) => (i === at - 1 ? { ...r, ...shape } : r)) };
}

export function useSheetOpenings({ placing, tracing: held, canEdit, tool, onChange, onPickSheet, onEditTrace }: { placing: ReturnType<typeof usePlanPlacing>; /** The part whose picture is being traced (Aditya, 2026-12-25): the one whose doors and windows are added and changed. */ tracing: string | null; canEdit: boolean; /** The kind of opening the sheet tool in hand adds, if one is. */ tool: OpeningKind | null; onChange: (part: string, plan: FloorPlan) => void; onPickSheet: (id: string) => void; /** Opens Edit trace on a drawing (Aditya, 2026-12-25: a click on a door with the trace closed opens it with the door picked). */ onEditTrace?: (id: string) => void }) {
  const { sheetOf, svgOf, drawingBox } = placing;
  type Sheet = NonNullable<ReturnType<typeof sheetOf>>;
  const [picked, setPicked] = useState<PickedOpening | null>(null);
  const [first, setFirst] = useState<SpotOn | null>(null);
  const [hover, setHover] = useState<SpotOn | null>(null);
  const adding: Adding | null = tool && canEdit ? { part: first?.part ?? hover?.part ?? null, kind: tool, first, hover } : null;
  /** Where the pointer is on a wall while an opening is added, with the wall and the opening so far, for the zoomed-in view (Aditya, 2026-12-25). */
  const peek = ((): { part: string; at: Point; lines: Point[][] } | null => {
    const spot = adding?.hover ?? adding?.first;
    const s = spot && sheetOf(spot.part);
    const r = s && roomsOf(s.plan)[spot.room];
    const l = r && wallLine(r.room, spot.wall);
    if (!s || !l) return null;
    // Along the edge the pointer is nearer to.
    const { off } = spot;
    const lines = [[onWall(l, 0, off), onWall(l, l.long, off)]];
    if (adding?.first && adding.hover && adding.first.wall === adding.hover.wall && adding.first.room === adding.hover.room) lines.push([onWall(l, adding.first.along, off), onWall(l, adding.hover.along, off)]);
    return { part: s.part.id, at: onWall(l, spot.along, off), lines };
  })();
  const drag = useRef<Drag | null>(null);
  /** The opening being dragged, where it is now, so the wall is cut there meanwhile (Aditya, 2026-12-25). */
  const [dragged, setDragged] = useState<{ part: string; room: RoomAt; wall: number; from: Point; to: Point } | null>(null);
  /** Where the wall is being cut for an opening that is not saved yet: the one being placed, or the one being dragged (Aditya, 2026-12-25). */
  const cut = ((): { part: string; room: RoomAt; wall: number; from: Point; to: Point } | null => {
    if (dragged) return dragged;
    const f = adding?.first;
    const h = adding?.hover;
    if (!f || !h || h.part !== f.part || h.room !== f.room || h.wall !== f.wall) return null;
    const s = sheetOf(f.part);
    const r = s && roomsOf(s.plan)[f.room];
    const l = r && wallLine(r.room, f.wall);
    if (!s || !l || Math.abs(h.along - f.along) * s.plan.mmPerUnit < LEAST_MM) return null;
    return { part: f.part, room: f.room, wall: f.wall, from: onWall(l, Math.min(f.along, h.along)), to: onWall(l, Math.max(f.along, h.along)) };
  })();
  const frame = useRef<HTMLIFrameElement | null>(null);
  const heard = useRef<Document | null>(null);

  // ── What is picked, on the sheet as it is now ───────────────────────────
  const roomOf = (s: Sheet, at: RoomAt) => roomsOf(s.plan)[at];
  const onWallOf = (s: Sheet, at: RoomAt, o: PlanOpening): OpeningOnWall | undefined => {
    const r = roomOf(s, at);
    return r && openingsOnWalls({ room: r.room, walls: r.walls, openings: [o], mmPerUnit: s.plan.mmPerUnit })[0];
  };
  const pickedOn = (p: PickedOpening | null) => {
    if (!p || !canEdit) return null;
    const s = sheetOf(p.part);
    const o = s && roomOf(s, p.room)?.openings?.[p.index];
    const on = s && o && onWallOf(s, p.room, o);
    return s && o && on ? { s, o, on } : null;
  };
  const now = pickedOn(picked);
  /** The picked opening's width, in millimetres. */
  const widthMm = now ? Math.hypot(now.on.to.x - now.on.from.x, now.on.to.y - now.on.from.y) * now.s.plan.mmPerUnit : 0;

  // Let go of it when its room is, and of a first click when the tool is.
  useEffect(() => {
    if (picked && picked.part !== held) setPicked(null);
    if (!tool && (first || hover)) (setFirst(null), setHover(null));
  });

  const change = (p: PickedOpening, to: PlanOpening) => {
    const s = sheetOf(p.part);
    const r = s && roomOf(s, p.room);
    if (!s || !r?.openings) return;
    onChange(p.part, withOpenings(s.plan, p.room, r.openings.map((o, i) => (i === p.index ? to : o))));
  };
  /** Keeps the middle where it is, as far as the wall goes. */
  const setWidth = (mm: number) => {
    if (!now || !picked || !(mm >= LEAST_MM)) return;
    const { s, o, on } = now;
    const line = wallLine(roomOf(s, picked.room)!.room, on.wall)!;
    const wide = Math.min(line.long, mm / s.plan.mmPerUnit);
    const mid = (alongWall(line, on.from) + alongWall(line, on.to)) / 2;
    const at = Math.min(line.long - wide, Math.max(0, mid - wide / 2));
    const [from, to] = [onWall(line, at), onWall(line, at + wide)];
    change(picked, on.turned ? { ...o, a: to, b: from } : { ...o, a: from, b: to });
  };
  const become = (kind: OpeningKind) => now && picked && change(picked, { ...now.o, kind });
  const flip = (which: "flipX" | "flipY") => now && picked && change(picked, { ...now.o, [which]: !now.o[which] || undefined });
  const remove = () => {
    if (!now || !picked) return;
    const r = roomOf(now.s, picked.room)!;
    onChange(picked.part, withOpenings(now.s.plan, picked.room, (r.openings ?? []).filter((_, i) => i !== picked.index)));
    setPicked(null);
  };
  const hint = adding ? (adding.first ? `Now click where the ${adding.kind} ends` : `Click where the ${adding.kind} starts, on a wall`) : undefined;

  // ── Drawn over the sheet ────────────────────────────────────────────────
  /** The pointer's place on the plan. */
  const spotAt = (s: Sheet, e: Pick<PointerEvent, "clientX" | "clientY">): Point | null => {
    const b = drawingBox(s);
    return b ? paperToPlan(s.plan, s.frame, { x: (e.clientX - b.left) / b.px, y: (e.clientY - b.top) / b.px }) : null;
  };
  /** The nearest wall of any room to a point, within reach. */
  const wallAt = (s: Sheet, p: Point, room?: RoomAt): Spot | null => {
    let best: (Omit<Spot, "off"> & { far: number; outward: number }) | null = null;
    // A room that is only outlined shows no walls to put them in.
    if (s.plan.traced === false) return null;
    roomsOf(s.plan).forEach((r, at) => {
      if (room !== undefined && at !== room) return;
      const near = hasWalls(r) ? nearestWall(r.room, p, r.walls) : null;
      if (near && (!best || near.far < best.far)) best = { room: at, ...near };
    });
    const reach = REACH_MM / s.plan.mmPerUnit;
    const found = best as (Omit<Spot, "off"> & { far: number; outward: number }) | null;
    // Anywhere across the wall's thickness counts (Aditya, 2026-12-25).
    const walls = found ? roomsOf(s.plan)[found.room]?.walls : undefined;
    if (!found || (room === undefined && !withinWall(found, (walls?.[found.wall] ?? 0) / s.plan.mmPerUnit, reach))) return null;
    const thick = wallThick({ walls, mmPerUnit: s.plan.mmPerUnit }, found.wall);
    return { room: found.room, wall: found.wall, along: found.along, off: found.outward > thick / 2 ? thick : 0 };
  };
  /** What an end on a wall can catch on, besides the opening being dragged: the wall's ends and the other openings along it, and the corners and openings everywhere else to line up with (Aditya, 2026-12-26). */
  const catchesOf = (s: Sheet, room: RoomAt, wall: number, but?: number): { marks: number[]; others: Point[] } => {
    const marks: number[] = [];
    const others: Point[] = [];
    roomsOf(s.plan).forEach((r, at) => {
      const own = at === room;
      const line = own ? wallLine(r.room, wall) : null;
      if (line) marks.push(0, line.long);
      r.room.forEach((q, i) => !(own && (i === wall || i === (wall + 1) % r.room.length)) && others.push(q));
      const openings = (r.openings ?? []).filter((_, i) => !(own && i === but));
      for (const o of openingsOnWalls({ room: r.room, walls: r.walls, openings, mmPerUnit: s.plan.mmPerUnit })) {
        if (line && o.wall === wall) marks.push(alongWall(line, o.from), alongWall(line, o.to));
        else others.push(o.from, o.to);
      }
    });
    return { marks, others };
  };
  /** How far an end may slide to what it catches on, in the plan's units. Cmd or Ctrl leaves it free. */
  const reachOf = (s: Sheet, e: Keys): number => {
    const b = drawingBox(s);
    return b && !e.metaKey && !e.ctrlKey ? SNAP_PX / (b.px * s.frame.perUnit) : 0;
  };
  /** A place on a wall, caught on what is close to it along the wall or in line with it. */
  const snapped = (s: Sheet, spot: Spot, e: Keys): Spot => {
    const r = roomOf(s, spot.room);
    const line = r && wallLine(r.room, spot.wall);
    if (!line) return spot;
    const { marks, others } = catchesOf(s, spot.room, spot.wall);
    return { ...spot, ...caughtAlong(line, spot.along, spot.off, reachOf(s, e), marks, others) };
  };
  /** The dashed line from an end to the point it lined up with. */
  const guideOf = (s: Sheet, at: Point, to: Point | null | undefined): string => {
    const b = drawingBox(s);
    if (!b || !to) return "";
    const [p, q] = [planToPaper(s.plan, s.frame, at), planToPaper(s.plan, s.frame, to)];
    return `<line class="fp-op-guide" x1="${p.x.toFixed(2)}" y1="${p.y.toFixed(2)}" x2="${q.x.toFixed(2)}" y2="${q.y.toFixed(2)}" stroke-width="${(1.5 / b.px).toFixed(3)}" stroke-dasharray="${(4 / b.px).toFixed(2)} ${(3 / b.px).toFixed(2)}"/>`;
  };
  const markOf = (s: Sheet, at: RoomAt, o: PlanOpening, cls: string) => {
    const r = roomOf(s, at)!;
    const on = onWallOf(s, at, o);
    if (!on) return "";
    const thick = wallThick({ walls: r.walls, mmPerUnit: s.plan.mmPerUnit }, on.wall) * s.frame.perUnit;
    const { kind, wide, spot, jambs, thin } = openingShape(on, r.room, (p) => planToPaper(s.plan, s.frame, p), thick);
    const band = [spot(0, 0), spot(wide, 0), spot(wide, thick), spot(0, thick)].map((p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`);
    return `<g class="fp-found"><g class="fp-found-one ${cls}" data-kind="${kind}"><path class="fp-found-band" d="M${band.join("L")}z"/><path d="${jambs}" fill="none" stroke-width="0.5" stroke-linecap="square"/>${thin && `<path class="fp-found-in" d="${thin}" stroke-width="0.35"/>`}</g></g>`;
  };
  const knob = (s: Sheet, p: Point, cls: string, data = "") => {
    const b = drawingBox(s);
    if (!b) return "";
    const at = planToPaper(s.plan, s.frame, p);
    return `<g transform="translate(${at.x.toFixed(2)} ${at.y.toFixed(2)}) scale(${1 / b.px})"${data}><circle class="fp-op-hit" r="${CORNER_HANDLE_R + 6}"/><circle class="${cls}" r="${CORNER_HANDLE_R}"/></g>`;
  };
  const paint = useRef(() => {});
  paint.current = () => {
    const d = frame.current?.contentDocument;
    d?.querySelectorAll(".fp-op-tools").forEach((g) => g.remove());
    d?.querySelectorAll(".fp-found-one.on").forEach((g) => g.classList.remove("on"));
    d?.querySelectorAll(".page.adding").forEach((p) => p.classList.remove("adding"));
    const part = adding?.part ?? picked?.part;
    const s = part && canEdit ? sheetOf(part) : null;
    const svg = s && svgOf(s.part.id);
    if (!s || !svg) return;
    let html = "";
    if (adding) {
      svg.closest(".page")?.classList.add("adding");
      const r = adding.first && roomOf(s, adding.first.room);
      const line = r && wallLine(r.room, adding.first!.wall);
      if (adding.first && line) {
        const { first: f, hover: h } = adding;
        const both = h?.part === s.part.id && h.wall === f.wall && h.room === f.room;
        if (both && Math.abs(h.along - f.along) * s.plan.mmPerUnit >= LEAST_MM) {
          const [p, q] = [Math.min(f.along, h.along), Math.max(f.along, h.along)];
          html += markOf(s, f.room, { kind: adding.kind, a: onWall(line, p), b: onWall(line, q) }, "on ghost");
          html += guideOf(s, onWall(line, h.along, h.off), h.to) + knob(s, onWall(line, h.along, h.off), "fp-op-knob");
        }
        html += knob(s, onWall(line, f.along, f.off), "fp-op-knob fp-op-first");
      } else if (adding.hover) {
        const hr = roomOf(s, adding.hover.room);
        const hl = hr && wallLine(hr.room, adding.hover.wall);
        if (hl) html += guideOf(s, onWall(hl, adding.hover.along, adding.hover.off), adding.hover.to) + knob(s, onWall(hl, adding.hover.along, adding.hover.off), "fp-op-knob");
      }
    } else if (picked && now) {
      const t = drag.current;
      const o = t?.now ?? now.o;
      const on = onWallOf(s, picked.room, o);
      const mark = svg.querySelector(`.fp-found-one[data-room="${picked.room}"][data-opening="${picked.index}"]`);
      // While it moves, a copy goes along and the mark itself waits where it was.
      if (t?.now) {
        mark?.setAttribute("visibility", "hidden");
        html += markOf(s, picked.room, o, "on ghost");
      } else {
        mark?.removeAttribute("visibility");
        mark?.classList.add("on");
      }
      if (t?.guide) html += guideOf(s, t.guide.at, t.guide.to);
      if (on) html += knob(s, on.from, "fp-op-knob", ' data-end="from"') + knob(s, on.to, "fp-op-knob", ' data-end="to"');
    }
    if (!html) return;
    const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "fp-op-tools");
    g.innerHTML = html;
    svg.append(g);
  };
  useEffect(() => paint.current());

  // ── Presses on the sheet ────────────────────────────────────────────────
  const partOf = (e: Event) => (e.target as Element).closest<HTMLElement>(".page")?.dataset.block;
  const onKey = (e: KeyboardEvent): boolean => {
    // A toolbar button keeps the focus after it is clicked; the keys are still for the sheet.
    if ((e.target as Element | null)?.closest?.("input, textarea, select, [role='dialog']")) return false;
    if (e.key === "Escape") {
      // Without a first click, the tool itself is let go of (useSheetTools).
      if (adding?.first) setFirst(null);
      else if (picked) setPicked(null);
      else return false;
    } else if ((e.key === "Delete" || e.key === "Backspace") && picked && canEdit) remove();
    else return false;
    e.preventDefault();
    return true;
  };
  const act = useRef({ down: (_: PointerEvent) => {}, move: (_: PointerEvent) => {}, up: () => {}, onKey });
  /** The opening under the pointer: its own mark, or, under the wall's own handles (useSheetRooms), the one at the point (Aditya, 2026-12-25). */
  const openingAt = (s: Sheet, t: Element, e: PointerEvent): { room: RoomAt; index: number } | null => {
    const one = t.closest<SVGGElement>(".fp-found-one");
    if (one) return { room: Number(one.dataset.room), index: Number(one.dataset.opening) };
    const wall = t.closest<SVGElement>(".fp-room-tools [data-wall]");
    const p = wall && spotAt(s, e);
    const spot = p && wallAt(s, p);
    if (!spot) return null;
    const r = roomOf(s, spot.room);
    const l = r && wallLine(r.room, spot.wall);
    if (!r || !l) return null;
    const tol = 2 / ((drawingBox(s)?.px ?? 1) * s.frame.perUnit);
    const index = (r.openings ?? []).findIndex((o) => {
      const on = onWallOf(s, spot.room, o);
      if (!on || on.wall !== spot.wall) return false;
      const [f, g] = [alongWall(l, on.from), alongWall(l, on.to)];
      return spot.along >= Math.min(f, g) - tol && spot.along <= Math.max(f, g) + tol;
    });
    return index >= 0 ? { room: spot.room, index } : null;
  };
  /** The opening the pointer is over shows in its colour (Aditya, 2026-12-25). */
  const hovered = (s: Sheet | null, at: { room: RoomAt; index: number } | null) => {
    const d = frame.current?.contentDocument;
    const mark = s && at && svgOf(s.part.id)?.querySelector(`.fp-found-one[data-room="${at.room}"][data-opening="${at.index}"]`);
    d?.querySelectorAll(".fp-found-one.hover").forEach((g) => g !== mark && g.classList.remove("hover"));
    mark?.classList.add("hover");
  };
  act.current = {
    down: (e) => {
      if (e.button !== 0 || !canEdit) return;
      const t = e.target as Element;
      const part = partOf(e);
      const s = part ? sheetOf(part) : null;
      const svg = s && svgOf(s.part.id);
      if (!s || !svg || !svg.contains(t)) {
        if (!t.closest(".fp-bar-layer")) setPicked(null);
        return;
      }
      // With the trace closed, a click on a door, window or gap of an unlocked drawing opens Edit trace with it picked (Aditya, 2026-12-25). Any other press elsewhere picks that sheet as usual.
      if (part !== held) {
        const one = t.closest<SVGGElement>(".fp-found-one");
        if (!one || !s.plan.unlocked || !onEditTrace) return setPicked(null);
        e.preventDefault();
        setPicked({ part: part!, room: Number(one.dataset.room), index: Number(one.dataset.opening) });
        onEditTrace(part!);
        return;
      }
      if (adding) {
        const was = adding.first?.part === part ? adding.first : null;
        const p = spotAt(s, e);
        const found = p && (was ? wallAt(s, p, was.room) : wallAt(s, p));
        e.preventDefault();
        if (!found) return;
        const spot = snapped(s, found, e);
        onPickSheet(part!);
        if (!was || spot.wall !== was.wall) return setFirst({ ...spot, part: part! });
        if (Math.abs(spot.along - was.along) * s.plan.mmPerUnit < LEAST_MM) return;
        const r = roomOf(s, spot.room)!;
        const line = wallLine(r.room, spot.wall)!;
        const [p0, p1] = [Math.min(spot.along, was.along), Math.max(spot.along, was.along)];
        setFirst(null);
        // A gap splits the wall (Aditya, 2026-12-25): its ends become corners, with no wall between them, and each part has a thickness of its own.
        if (adding.kind === "gap") {
          onChange(part!, withShape(s.plan, spot.room, splitWall(r, spot.wall, p0, p1)));
          return;
        }
        const made: PlanOpening = { kind: adding.kind, a: onWall(line, p0), b: onWall(line, p1) };
        onChange(part!, withOpenings(s.plan, spot.room, [...(r.openings ?? []), made]));
        setPicked({ part: part!, room: spot.room, index: r.openings?.length ?? 0 });
        return;
      }
      // A handle of the picked one, or the picked one itself from its middle.
      const end = t.closest<SVGGElement>("[data-end]")?.dataset.end as "from" | "to" | undefined;
      const at = openingAt(s, t, e);
      if (picked && picked.part === part && now && (end || (at && at.room === picked.room && at.index === picked.index))) {
        const p = spotAt(s, e);
        const line = wallLine(roomOf(s, picked.room)!.room, now.on.wall);
        if (!p || !line) return;
        e.preventDefault();
        t.ownerDocument.defaultView?.focus();
        svg.setPointerCapture(e.pointerId);
        drag.current = { picked, end: end ?? "move", grab: alongWall(line, p), was: now.o, on: now.on };
        return;
      }
      // A click on an opening picks it (Aditya, 2026-12-25).
      if (at) {
        e.preventDefault();
        t.ownerDocument.defaultView?.focus();
        setPicked({ part: part!, ...at });
        return;
      }
      if (!t.closest(".fp-op-tools")) setPicked(null);
    },
    move: (e) => {
      const t = drag.current;
      if (adding && !t) {
        const part = adding.first?.part ?? partOf(e);
        const s = part ? sheetOf(part) : null;
        const p = s && spotAt(s, e);
        const found = p && (adding.first ? wallAt(s, p, adding.first.room) : wallAt(s, p));
        const spot = found && part ? { ...snapped(s, found, e), part } : null;
        if (spot?.part !== hover?.part || spot?.room !== hover?.room || spot?.wall !== hover?.wall || spot?.along !== hover?.along || spot?.off !== hover?.off || spot?.to !== hover?.to) setHover(spot);
        return;
      }
      if (!t) {
        // On the drawing being traced, or on any unlocked one with the trace closed, where a click would open it.
        const part = canEdit ? partOf(e) : null;
        const s = part ? sheetOf(part) : null;
        const shown = s && (part === held || (s.plan.unlocked && !!(e.target as Element).closest?.(".fp-found-one")));
        return hovered(shown ? s : null, shown ? openingAt(s, e.target as Element, e) : null);
      }
      const s = sheetOf(t.picked.part);
      const r = s && roomOf(s, t.picked.room);
      const line = r && wallLine(r.room, t.on.wall);
      const p = s && spotAt(s, e);
      if (!s || !r || !line || !p) return;
      const least = LEAST_MM / s.plan.mmPerUnit;
      const [from, to] = [alongWall(line, t.on.from), alongWall(line, t.on.to)];
      const along = alongWall(line, p);
      const { marks, others } = catchesOf(s, t.picked.room, t.on.wall, t.picked.index);
      const reach = reachOf(s, e);
      let next: [number, number];
      let lined: { along: number; to: Point | null } | null = null;
      if (t.end === "move") {
        const wide = to - from;
        const start = Math.min(line.long - wide, Math.max(0, from + along - t.grab));
        const caught = caughtMove(line, start, wide, reach, marks, others);
        const at = caught?.from ?? start;
        next = [at, at + wide];
        lined = caught && { along: caught.end === "from" ? next[0] : next[1], to: caught.to };
      } else {
        const caught = caughtAlong(line, along, 0, reach, marks, others);
        const at = caught?.along ?? along;
        next = t.end === "from" ? [Math.min(at, to - least), to] : [from, Math.max(at, from + least)];
        // Held at its least width, it isn't in line any more.
        lined = caught && next.includes(caught.along) ? caught : null;
      }
      const [a, b] = [onWall(line, next[0]), onWall(line, next[1])];
      t.now = t.on.turned ? { ...t.was, a: b, b: a } : { ...t.was, a, b };
      t.guide = lined?.to ? { at: onWall(line, lined.along), to: lined.to } : null;
      setDragged({ part: t.picked.part, room: t.picked.room, wall: t.on.wall, from: a, to: b });
      paint.current();
    },
    up: () => {
      const t = drag.current;
      drag.current = null;
      setDragged(null);
      if (!t) return;
      if (t.now) change(t.picked, t.now);
      else paint.current();
    },
    onKey,
  };
  const onDraw = useCallback((el: HTMLIFrameElement) => {
    const d = el.contentDocument;
    if (d && heard.current !== d) {
      frame.current = el;
      heard.current = d;
      d.addEventListener("pointerdown", (e) => act.current.down(e));
      d.addEventListener("pointermove", (e) => act.current.move(e));
      d.addEventListener("pointerup", () => act.current.up());
      d.addEventListener("pointercancel", () => act.current.up());
      // Ahead of the sheet tools' own keys, so Esc leaves a picked opening before it puts the tool down.
      d.addEventListener("keydown", (e) => act.current.onKey(e) && e.stopImmediatePropagation(), true);
      d.defaultView?.addEventListener("resize", () => setTimeout(() => paint.current(), 60));
    }
    paint.current();
  }, []);

  return {
    /** The opening that is picked, where it is, and the sheet it is on. */
    picked: now && picked ? { ...picked, opening: now.o, on: now.on, unit: now.s.unit } : null,
    adding,
    peek,
    cut,
    hint,
    widthMm,
    setWidth,
    become,
    flip,
    remove,
    onKey,
    onDraw,
  };
}
