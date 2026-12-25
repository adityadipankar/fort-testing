import { useCallback, useEffect, useRef, useState } from "react";
import { alongWall, hasWalls, nearestWall, onWall, openingsOnWalls, wallLine, withinWall, type FloorPlan, type OpeningOnWall, type PlanOpening, type Point } from "@signal/core";
import { openingShape, paperToPlan, planToPaper, wallThick, type PlanFrame } from "@signal/report";
import { palette } from "@signal/tokens";
import { CORNER_HANDLE_R } from "../ui/selectionStyle";
import type { usePlanPlacing } from "./usePlanPlacing";

/*
 * The doors and windows of a room picked from a plan, changed right on its
 * sheet (Aditya, 2026-12-25): click the room, then one of the openings Rigg
 * marked in its walls, and it gets a handle at each end to drag along the
 * wall, moves from its middle, takes a typed width in the panel, and goes
 * with Delete. Door and Window in the toolbar above the room add one with two
 * clicks on a wall, and it stays picked. Every change is one the undo takes
 * back. Tracing isn't needed, and the room's other rooms are changed alike.
 */

export type OpeningKind = PlanOpening["kind"];
/** Which of a plan's rooms: 0 is the plan's own, then its other rooms in order, as the sheet marks them. */
type RoomAt = number;
/** A place on a wall of one of the rooms, in the plan's units. */
interface Spot {
  room: RoomAt;
  wall: number;
  along: number;
}

export interface PickedOpening {
  part: string;
  room: RoomAt;
  index: number;
}
interface Adding {
  part: string;
  kind: OpeningKind;
  first: Spot | null;
  hover: Spot | null;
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
}

/** Narrower than this is a slip of the hand. */
const LEAST_MM = 100;
/** How far from a wall a click still lands on it. */
const REACH_MM = 400;
const AZURE = palette.azure[600];

export const OPENINGS_CSS =
  `.fp-found-one{cursor:pointer;}.fp-found-one.on path{stroke-width:0.8;}.fp-found-one.ghost{cursor:grabbing;}` +
  `.fp-op-knob{fill:${palette.print.paper};stroke:${AZURE};stroke-width:2;cursor:grab;}.fp-op-knob:active{cursor:grabbing;}.fp-op-hit{fill:transparent;}.fp-op-first{fill:${AZURE};}` +
  `.adding .fig>svg,.adding .fig>svg *{cursor:crosshair !important;}`;

/** The plan's rooms as the sheet marks them. */
const roomsOf = (plan: FloorPlan) => [{ room: plan.room, walls: plan.walls, openings: plan.openings }, ...(plan.moreRooms ?? [])];
/** The plan with one room's openings changed. */
function withOpenings(plan: FloorPlan, at: RoomAt, openings: PlanOpening[]): FloorPlan {
  const kept = openings.length ? openings : undefined;
  if (at === 0) return { ...plan, openings: kept };
  return { ...plan, moreRooms: plan.moreRooms?.map((r, i) => (i === at - 1 ? { ...r, openings: kept } : r)) };
}

export function useSheetOpenings({ placing, held, canEdit, onChange, onPickSheet }: { placing: ReturnType<typeof usePlanPlacing>; /** The part whose drawing is picked, not only its sheet. */ held: string | null; canEdit: boolean; onChange: (part: string, plan: FloorPlan) => void; onPickSheet: (id: string) => void }) {
  const { sheetOf, svgOf, drawingBox } = placing;
  type Sheet = NonNullable<ReturnType<typeof sheetOf>>;
  const [picked, setPicked] = useState<PickedOpening | null>(null);
  const [adding, setAdding] = useState<Adding | null>(null);
  const drag = useRef<Drag | null>(null);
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

  // Let go of it when its room is.
  useEffect(() => {
    if (picked && picked.part !== held) setPicked(null);
    if (adding && adding.part !== held) setAdding(null);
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
  /** Start adding one: the next two clicks on a wall are its edges. */
  const add = (part: string, kind: OpeningKind) => {
    setPicked(null);
    setAdding({ part, kind, first: null, hover: null });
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
    let best: (Spot & { far: number }) | null = null;
    roomsOf(s.plan).forEach((r, at) => {
      if (room !== undefined && at !== room) return;
      const near = hasWalls(r) ? nearestWall(r.room, p, r.walls) : null;
      if (near && (!best || near.far < best.far)) best = { room: at, ...near };
    });
    const reach = REACH_MM / s.plan.mmPerUnit;
    const found = best as (Spot & { far: number; outward: number }) | null;
    // Anywhere across the wall's thickness counts (Aditya, 2026-12-25).
    return found && (room !== undefined || withinWall(found, (roomsOf(s.plan)[found.room]?.walls?.[found.wall] ?? 0) / s.plan.mmPerUnit, reach)) ? found : null;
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
        html += knob(s, onWall(line, adding.first.along), "fp-op-knob fp-op-first");
        if (adding.hover && Math.abs(adding.hover.along - adding.first.along) * s.plan.mmPerUnit >= LEAST_MM) {
          const [p, q] = [Math.min(adding.first.along, adding.hover.along), Math.max(adding.first.along, adding.hover.along)];
          html += markOf(s, adding.first.room, { kind: adding.kind, a: onWall(line, p), b: onWall(line, q) }, "on ghost");
        }
      } else if (adding.hover) {
        const hr = roomOf(s, adding.hover.room);
        const hl = hr && wallLine(hr.room, adding.hover.wall);
        if (hl) html += knob(s, onWall(hl, adding.hover.along), "fp-op-knob");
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
    if ((e.target as Element | null)?.closest?.("input, textarea, select, button, [role='dialog']")) return false;
    if (e.key === "Escape") {
      if (adding) {
        if (adding.first) setAdding({ ...adding, first: null });
        else setAdding(null);
      } else if (picked) setPicked(null);
      else return false;
    } else if ((e.key === "Delete" || e.key === "Backspace") && picked && canEdit) remove();
    else return false;
    e.preventDefault();
    return true;
  };
  const act = useRef({ down: (_: PointerEvent) => {}, move: (_: PointerEvent) => {}, up: () => {}, onKey });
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
      if (adding && adding.part === part) {
        const was = adding;
        const p = spotAt(s, e);
        const spot = p && (was.first ? wallAt(s, p, was.first.room) : wallAt(s, p));
        e.preventDefault();
        if (!spot) return;
        if (!was.first || spot.wall !== was.first.wall) return setAdding({ ...was, first: spot, hover: spot });
        if (Math.abs(spot.along - was.first.along) * s.plan.mmPerUnit < LEAST_MM) return;
        const r = roomOf(s, spot.room)!;
        const line = wallLine(r.room, spot.wall)!;
        const [p0, p1] = [Math.min(spot.along, was.first.along), Math.max(spot.along, was.first.along)];
        const made: PlanOpening = { kind: was.kind, a: onWall(line, p0), b: onWall(line, p1) };
        onChange(part!, withOpenings(s.plan, spot.room, [...(r.openings ?? []), made]));
        setAdding(null);
        setPicked({ part: part!, room: spot.room, index: r.openings?.length ?? 0 });
        return;
      }
      // A handle of the picked one, or the picked one itself from its middle.
      const end = t.closest<SVGGElement>("[data-end]")?.dataset.end as "from" | "to" | undefined;
      const one = t.closest<SVGGElement>(".fp-found-one");
      const at = one ? { room: Number(one.dataset.room), index: Number(one.dataset.opening) } : null;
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
      // Click the room, then one of its openings.
      if (at && part === held) {
        e.preventDefault();
        if (part !== picked?.part) onPickSheet(part!);
        setPicked({ part: part!, ...at });
        return;
      }
      if (!t.closest(".fp-op-tools")) setPicked(null);
    },
    move: (e) => {
      const t = drag.current;
      if (adding?.part && !t) {
        const s = sheetOf(adding.part);
        const p = s && spotAt(s, e);
        const spot = p && (adding.first ? wallAt(s, p, adding.first.room) : wallAt(s, p));
        if (spot?.room !== adding.hover?.room || spot?.wall !== adding.hover?.wall || spot?.along !== adding.hover?.along) setAdding({ ...adding, hover: spot });
        return;
      }
      if (!t) return;
      const s = sheetOf(t.picked.part);
      const r = s && roomOf(s, t.picked.room);
      const line = r && wallLine(r.room, t.on.wall);
      const p = s && spotAt(s, e);
      if (!s || !r || !line || !p) return;
      const least = LEAST_MM / s.plan.mmPerUnit;
      const [from, to] = [alongWall(line, t.on.from), alongWall(line, t.on.to)];
      const along = alongWall(line, p);
      let next: [number, number];
      if (t.end === "move") {
        const wide = to - from;
        const start = Math.min(line.long - wide, Math.max(0, from + along - t.grab));
        next = [start, start + wide];
      } else if (t.end === "from") next = [Math.min(along, to - least), to];
      else next = [from, Math.max(along, from + least)];
      const [a, b] = [onWall(line, next[0]), onWall(line, next[1])];
      t.now = t.on.turned ? { ...t.was, a: b, b: a } : { ...t.was, a, b };
      paint.current();
    },
    up: () => {
      const t = drag.current;
      drag.current = null;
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
      d.addEventListener("keydown", (e) => void act.current.onKey(e));
      d.defaultView?.addEventListener("resize", () => setTimeout(() => paint.current(), 60));
    }
    paint.current();
  }, []);

  return {
    /** The opening that is picked, where it is, and the sheet it is on. */
    picked: now && picked ? { ...picked, opening: now.o, on: now.on, unit: now.s.unit } : null,
    adding,
    hint,
    widthMm,
    setWidth,
    become,
    flip,
    remove,
    add,
    cancel: () => setAdding(null),
    onKey,
    onDraw,
  };
}
