import { useCallback, useEffect, useRef, useState } from "react";
import { hasWalls, isOpen, keepWalls, type FloorPlan, type Point, type SnapGuide } from "@signal/core";
import { paperToPlan, planInPlace, planToPaper, swing } from "@signal/report";
import { palette } from "@signal/tokens";
import { CORNER_HANDLE_R } from "../ui/selectionStyle";
import { toast } from "../ui/Toast";
import { lookAtRoom, measureWalls, openStoredPlan, readRoom, type PlanPage } from "./planFile";
import { movedCorner, nextCorner } from "./roomSnap";
import type { usePlanPlacing } from "./usePlanPlacing";
import type { SheetTool } from "./useSheetTools";

/*
 * A room is drawn right on its sheet, over the picture, with the sheet's own
 * tools (Aditya, 2026-12-25): Room boundary puts a corner at each click, the
 * first one again closes the room, Enter leaves it open. Auto draw has Rigg
 * draw the whole room, walls, doors and windows, to adjust after. The picture
 * stays under the room as a layer of its own. With the drawing selected, its
 * corners are dragged on the sheet, picked with Shift, nudged with the arrow
 * keys and removed with Delete, as they were in the large view.
 */

interface Draft {
  part: string;
  /** The corners so far, in the plan's units. */
  points: Point[];
  /** Where the next one would land. */
  hover: Point | null;
  guides: SnapGuide[];
  closes: boolean;
}
interface Picked {
  part: string;
  corners: number[];
}
interface Drag {
  part: string;
  /** The corner that is dragged, and the picked ones that go along. */
  i: number;
  group: number[];
  from: Point;
  was: Point[];
  now?: Point[];
  guides: SnapGuide[];
}

/** A click this close to a corner, in pixels, is on it. */
const NEAR_PX = 12;
const SNAP_PX = 6;
/** A press that moves less than this is a click. */
const HOLD_PX = 3;
const AZURE = palette.azure[600];

export const ROOMS_CSS =
  `.fp-rm-line{fill:none;stroke:${AZURE};}.fp-rm-guide{fill:none;stroke:${AZURE};stroke-dasharray:4 3;opacity:0.7;}` +
  `.fp-rm-knob{fill:${palette.print.paper};stroke:${AZURE};stroke-width:2;cursor:move;}.fp-rm-knob.on{fill:${AZURE};}.fp-rm-hit{fill:transparent;}`;

const ARROWS: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };

export function useSheetRooms({ placing, held, canEdit, tool, linkOf, onChange, onPickSheet, onDone }: { placing: ReturnType<typeof usePlanPlacing>; /** The part whose drawing is picked, not only its sheet. */ held: string | null; canEdit: boolean; /** The sheet tool in hand. */ tool: SheetTool; /** Where a stored drawing can be read from, by its key. */ linkOf: (key: string) => string | undefined; onChange: (part: string, plan: FloorPlan) => void; onPickSheet: (id: string) => void; /** Auto draw is done: back to Select. */ onDone: () => void }) {
  const { sheetOf, svgOf, drawingBox } = placing;
  type Sheet = NonNullable<ReturnType<typeof sheetOf>>;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  /** The part Rigg is drawing the room of. */
  const [busy, setBusy] = useState<string | null>(null);
  const drag = useRef<Drag | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const heard = useRef<Document | null>(null);
  const pages = useRef(new Map<string, Promise<PlanPage>>());

  // A drawing whose corners can be worked on: one room of its own, not several picked from a plan.
  const ownRoom = (s: Sheet) => hasWalls(s.plan) && !s.plan.moreRooms?.length && !s.plan.drawingHidden;
  const corners = picked && picked.part === held && canEdit && tool === "select" ? picked : null;
  useEffect(() => {
    if (picked && picked.part !== held) setPicked(null);
    if (draft && tool !== "room") setDraft(null);
  });

  // ── Where things are ────────────────────────────────────────────────────
  const spotAt = (s: Sheet, e: Pick<PointerEvent, "clientX" | "clientY">): Point | null => {
    const b = drawingBox(s);
    return b ? paperToPlan(s.plan, s.frame, { x: (e.clientX - b.left) / b.px, y: (e.clientY - b.top) / b.px }) : null;
  };
  /** The window's pixels to one of the plan's units. */
  const pxOf = (s: Sheet) => (drawingBox(s)?.px ?? 1) * s.frame.perUnit;
  const partOf = (e: Event) => (e.target as Element).closest<HTMLElement>(".page")?.dataset.block;
  const sheetUnder = (e: PointerEvent): Sheet | null => {
    const part = partOf(e);
    const s = part ? sheetOf(part) : null;
    const svg = s && svgOf(s.part.id);
    return s && svg && svg.contains(e.target as Element) ? s : null;
  };
  /** Shift keeps the wall level, upright or at 45°. */
  const straight = (p: Point, from: Point | undefined, on: boolean): Point => {
    if (!on || !from) return p;
    const len = Math.hypot(p.x - from.x, p.y - from.y);
    const angle = (Math.round(Math.atan2(p.y - from.y, p.x - from.x) / (Math.PI / 4)) * Math.PI) / 4;
    return { x: from.x + len * Math.cos(angle), y: from.y + len * Math.sin(angle) };
  };
  const nextAt = (s: Sheet, points: Point[], at: Point, shift: boolean) => {
    const px = pxOf(s);
    const prev = points[points.length - 1];
    if (prev && shift) return { point: straight(at, prev, true), guides: [], closes: false };
    return nextCorner(points, at, SNAP_PX / px, NEAR_PX / px, null);
  };

  // ── Keeping the plan ────────────────────────────────────────────────────
  const pageOf = (s: Sheet) => {
    const link = linkOf(s.plan.key);
    if (!link) return null;
    let p = pages.current.get(s.plan.key);
    if (!p) pages.current.set(s.plan.key, (p = openStoredPlan(s.plan, link)));
    return p;
  };
  const scaleOf = (s: Sheet) => (s.plan.unscaled && s.plan.picture ? null : s.plan.mmPerUnit);
  /** The plan with this room, staying where it is on the sheet. */
  const withRoom = (s: Sheet, room: Point[], more: Partial<FloorPlan> = {}): FloorPlan => ({ ...s.plan, room, moreRooms: undefined, sheet: s.plan.sheet ?? planInPlace(s.plan, s), ...more });
  /** The walls' thickness, read from the drawing once the room holds still. */
  const measure = async (part: string, room: Point[], open: boolean) => {
    const s = sheetOf(part);
    const page = s && (await pageOf(s)?.catch(() => null));
    if (!s || !page) return;
    const walls = await measureWalls(page, scaleOf(s), room).catch(() => null);
    const now = sheetOf(part);
    if (!walls || !now || JSON.stringify(now.plan.room) !== JSON.stringify(room)) return;
    onChange(part, { ...now.plan, walls: walls.map((w, i) => (open && i === room.length - 1 ? 0 : w)) });
  };
  const finish = (closed: boolean) => {
    if (!draft || draft.points.length < (closed ? 3 : 2)) return;
    const s = sheetOf(draft.part);
    if (!s) return setDraft(null);
    const { points, part } = draft;
    setDraft(null);
    onChange(part, withRoom(s, points, { walls: points.map((_, i) => (!closed && i === points.length - 1 ? 0 : null)), openings: undefined, drawingHidden: undefined }));
    onPickSheet(part);
    void measure(part, points, !closed);
  };
  /** Rigg draws the whole room: its outline, walls, doors and windows (Aditya, 2026-12-25). */
  const autoDraw = async (part: string) => {
    const s = sheetOf(part);
    const loading = s && pageOf(s);
    if (!s || !loading) return toast("The drawing is still loading. Try again in a moment.");
    setBusy(part);
    onPickSheet(part);
    try {
      const page = await loading;
      const seen = await lookAtRoom(page, s.plan.crop, scaleOf(s));
      if (!seen.room) return toast(seen.look === "several" ? "Rigg sees several rooms here. Crop to one, or draw its boundary." : "Rigg couldn't make out the room. Draw its boundary instead.");
      const read = await readRoom(page, scaleOf(s), seen.room, () => []);
      const now = sheetOf(part);
      if (!now) return;
      onChange(part, withRoom(now, seen.room, { walls: read.walls, openings: read.openings.length ? read.openings : undefined, drawingHidden: undefined }));
    } catch {
      toast("Rigg couldn't read the drawing.");
    } finally {
      setBusy(null);
      onDone();
    }
  };
  const removePicked = () => {
    const s = corners && sheetOf(corners.part);
    if (!s || !corners.corners.length) return;
    const { room } = s.plan;
    const gone = new Set(corners.corners);
    if (room.length - gone.size < 2) return;
    const open = isOpen(s.plan);
    setPicked(null);
    let to: Point[];
    if (open) to = room.filter((_, k) => !gone.has(k));
    else {
      // On a closed room the outline opens at the first picked corner, as in the large view.
      const i = Math.min(...corners.corners);
      to = [...room.slice(i + 1), ...room.slice(0, i)].filter((p) => !gone.has(room.indexOf(p)));
    }
    const walls = keepWalls(room, to, s.plan.walls ?? []).map((w, i) => (i === to.length - 1 ? 0 : (w ?? null)));
    onChange(corners.part, { ...s.plan, room: to, walls });
  };
  /** The arrow keys move the picked corners: 1 mm of the room, 10 with Shift; before the scale is set, 1 or 10 pixels. */
  const nudge = (d: Point, shift: boolean) => {
    const s = corners && sheetOf(corners.part);
    if (!s) return;
    const by = shift ? 10 : 1;
    const step = s.plan.unscaled ? by / pxOf(s) : by / s.plan.mmPerUnit;
    const move = swing({ x: d.x * step, y: d.y * step }, -(s.plan.angle ?? 0));
    onChange(corners.part, { ...s.plan, room: s.plan.room.map((p, k) => (corners.corners.includes(k) ? { x: p.x + move.x, y: p.y + move.y } : p)) });
  };

  // ── Drawn over the sheet ────────────────────────────────────────────────
  const paint = useRef(() => {});
  paint.current = () => {
    const d = frame.current?.contentDocument;
    d?.querySelectorAll(".fp-room-tools").forEach((g) => g.remove());
    const t = drag.current;
    const part = draft?.part ?? t?.part ?? corners?.part;
    const s = part && canEdit ? sheetOf(part) : null;
    const svg = s && svgOf(s.part.id);
    const b = s && drawingBox(s);
    if (!s || !svg || !b) return;
    const at = (p: Point) => planToPaper(s.plan, s.frame, p);
    const w = (px: number) => (px / b.px).toFixed(3);
    const knob = (p: Point, i: number, on: boolean) => {
      const q = at(p);
      return `<g transform="translate(${q.x.toFixed(2)} ${q.y.toFixed(2)}) scale(${1 / b.px})" data-corner="${i}"><circle class="fp-rm-hit" r="${CORNER_HANDLE_R + 6}"/><circle class="fp-rm-knob${on ? " on" : ""}" r="${on ? CORNER_HANDLE_R + 1 : CORNER_HANDLE_R}"/></g>`;
    };
    const line = (a: Point, c: Point, cls: string) => {
      const [p, q] = [at(a), at(c)];
      return `<line class="${cls}" x1="${p.x.toFixed(2)}" y1="${p.y.toFixed(2)}" x2="${q.x.toFixed(2)}" y2="${q.y.toFixed(2)}" stroke-width="${w(1.5)}"/>`;
    };
    const guides = (all: SnapGuide[]) => all.map((g) => (g.axis === "x" ? line({ x: g.at, y: g.from }, { x: g.at, y: g.to }, "fp-rm-guide") : line({ x: g.from, y: g.at }, { x: g.to, y: g.at }, "fp-rm-guide"))).join("");
    let html = "";
    if (draft) {
      const { points, hover } = draft;
      html += points.slice(1).map((p, i) => line(points[i]!, p, "fp-rm-line")).join("");
      if (hover && points.length) html += line(points[points.length - 1]!, hover, "fp-rm-line") + guides(draft.guides);
      html += points.map((p, i) => knob(p, i, i === 0 && draft.closes)).join("");
      if (hover && !draft.closes) html += knob(hover, -1, false);
    } else if (t?.now) {
      const pts = t.now;
      const open = isOpen(s.plan);
      html += pts.slice(1).map((p, i) => line(pts[i]!, p, "fp-rm-line")).join("") + (open || pts.length < 3 ? "" : line(pts[pts.length - 1]!, pts[0]!, "fp-rm-line")) + guides(t.guides);
      html += pts.map((p, i) => knob(p, i, t.group.includes(i))).join("");
    } else if (corners && ownRoom(s)) {
      html += s.plan.room.map((p, i) => knob(p, i, corners.corners.includes(i))).join("");
    }
    if (!html) return;
    const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "fp-room-tools");
    g.innerHTML = html;
    svg.append(g);
  };
  useEffect(() => paint.current());
  // The corners show as soon as the drawing is picked.
  useEffect(() => {
    if (held && canEdit && tool === "select" && !picked) setPicked({ part: held, corners: [] });
  }, [held, canEdit, tool, picked]);

  // ── Presses on the sheet ────────────────────────────────────────────────
  const onKey = (e: KeyboardEvent): boolean => {
    // A toolbar button keeps the focus after it is clicked; the keys are still for the sheet, but Enter is the button's.
    const t = e.target as Element | null;
    if (t?.closest?.("input, textarea, select, [role='dialog']") || (e.key === "Enter" && t?.closest?.("button"))) return false;
    if (e.key === "Escape") {
      if (draft) setDraft(null);
      else if (corners?.corners.length) setPicked({ ...corners, corners: [] });
      else return false;
    } else if (e.key === "Enter" && draft) finish(false);
    else if ((e.key === "Delete" || e.key === "Backspace") && corners?.corners.length) removePicked();
    else if (ARROWS[e.key] && corners?.corners.length && !e.metaKey && !e.ctrlKey && !e.altKey) nudge(ARROWS[e.key]!, e.shiftKey);
    else return false;
    e.preventDefault();
    return true;
  };
  const act = useRef({ down: (_: PointerEvent) => {}, move: (_: PointerEvent) => {}, up: (_: PointerEvent | null) => {}, onKey });
  act.current = {
    down: (e) => {
      if (e.button !== 0 || !canEdit) return;
      const t = e.target as Element;
      if (tool === "room" || tool === "auto") {
        const s = sheetUnder(e);
        if (!s) return;
        e.preventDefault();
        if (tool === "auto") return void (busy || autoDraw(s.part.id));
        const p = spotAt(s, e);
        if (!p) return;
        const points = draft?.part === s.part.id ? draft.points : [];
        const next = nextAt(s, points, p, e.shiftKey);
        if (next.closes && points.length >= 3) return finish(true);
        onPickSheet(s.part.id);
        setDraft({ part: s.part.id, points: [...points, next.point], hover: null, guides: [], closes: false });
        return;
      }
      if (tool !== "select") return;
      // A corner of the picked drawing: dragged, or picked, with Shift for more than one.
      const g = t.closest<SVGGElement>("[data-corner]");
      const i = Number(g?.dataset.corner);
      const part = partOf(e);
      const s = g && part && part === held && i >= 0 ? sheetOf(part) : null;
      if (!s || !g?.closest(".fp-room-tools")) return;
      const p = spotAt(s, e);
      if (!p) return;
      e.preventDefault();
      t.ownerDocument.defaultView?.focus();
      svgOf(part!)?.setPointerCapture(e.pointerId);
      const was = corners && corners.part === part ? corners.corners : [];
      const group = was.includes(i) ? was : [i];
      drag.current = { part: part!, i, group, from: p, was: s.plan.room, guides: [] };
    },
    move: (e) => {
      const t = drag.current;
      if (t) {
        const s = sheetOf(t.part);
        const p = s && spotAt(s, e);
        if (!s || !p) return;
        const px = pxOf(s);
        if (!t.now && Math.hypot(p.x - t.from.x, p.y - t.from.y) * px < HOLD_PX) return;
        const snap = movedCorner(t.was, t.i, p, SNAP_PX / px, null);
        const d = { x: snap.point.x - t.was[t.i]!.x, y: snap.point.y - t.was[t.i]!.y };
        t.now = t.was.map((q, k) => (k === t.i ? snap.point : t.group.includes(k) ? { x: q.x + d.x, y: q.y + d.y } : q));
        t.guides = snap.guides;
        return paint.current();
      }
      if (tool !== "room") return;
      const s = draft ? sheetOf(draft.part) : sheetUnder(e);
      const p = s && spotAt(s, e);
      if (!s || !p) return draft?.hover && setDraft({ ...draft, hover: null, guides: [], closes: false });
      const points = draft?.part === s.part.id ? draft.points : [];
      const next = nextAt(s, points, p, e.shiftKey);
      const closes = next.closes && points.length >= 3;
      if (!draft) return;
      if (draft.hover?.x !== next.point.x || draft.hover?.y !== next.point.y || draft.closes !== closes) setDraft({ ...draft, hover: next.point, guides: next.guides, closes });
    },
    up: (e) => {
      const t = drag.current;
      drag.current = null;
      if (!t) return;
      const s = sheetOf(t.part);
      if (!s) return;
      if (t.now) onChange(t.part, { ...s.plan, room: t.now });
      else {
        // A click, without a drag: picks the corner, or with Shift adds it to the picked ones or takes it out.
        const was = corners?.part === t.part ? corners.corners : [];
        setPicked({ part: t.part, corners: e?.shiftKey ? (was.includes(t.i) ? was.filter((k) => k !== t.i) : [...was, t.i]) : was.length === 1 && was[0] === t.i ? [] : [t.i] });
      }
      paint.current();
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
      d.addEventListener("pointerup", (e) => act.current.up(e));
      d.addEventListener("pointercancel", () => act.current.up(null));
      d.addEventListener("keydown", (e) => void act.current.onKey(e));
      d.defaultView?.addEventListener("resize", () => setTimeout(() => paint.current(), 60));
    }
    paint.current();
  }, []);

  const hint =
    tool === "room"
      ? !draft || !draft.points.length
        ? "Click the first corner of the room, on the drawing"
        : draft.points.length < 3
          ? "Click the next corner"
          : "Click the next corner, the first one again to close the room, or press Enter to leave it open"
      : tool === "auto"
        ? busy
          ? "Rigg is drawing the room…"
          : "Click the drawing of the room"
        : "";
  return {
    /** The corners that are picked on the selected drawing. */
    corners: corners?.corners ?? [],
    busy,
    hint,
    removePicked,
    onKey,
    onDraw,
  };
}
