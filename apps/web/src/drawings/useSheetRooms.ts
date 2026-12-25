import { useCallback, useEffect, useRef, useState } from "react";
import { hasWalls, isOpen, keepWalls, onWall, wallLine, type FloorPlan, type Point, type SnapGuide } from "@signal/core";
import { outerCorners, paperToPlan, planInPlace, planToPaper, swing, wallThick } from "@signal/report";
import { palette, radius } from "@signal/tokens";
import { CORNER_HANDLE_R } from "../ui/selectionStyle";
import { toast } from "../ui/Toast";
import { linesBehind, lookAtRoom, measureLone, measureWalls, openStoredPlan, pictureLines, readRoom, type PictureLine, type PictureLines, type PlanPage } from "./planFile";
import { resizeCursor } from "./planDrag";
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
 * keys and removed with Delete, as they were in the large view. A corner
 * catches on the corners and faces of the walls the picture shows, a wall's
 * outer edge is dragged to its thickness and catches the picture's line there,
 * and a zoomed-in view beside the pointer shows where it lands (Aditya,
 * 2026-12-25). ⌘/Ctrl puts a corner or an edge anywhere.
 */

interface Draft {
  part: string;
  /** The corners so far, in the plan's units. */
  points: Point[];
  /** Where the next one would land. */
  hover: Point | null;
  guides: SnapGuide[];
  /** The picture's line the next corner is on. */
  caught: PictureLine | null;
  closes: boolean;
  /** Each wall drawn so far, measured in the picture as its second corner landed (Aditya, 2026-12-25): null until it is. */
  walls: ({ thick: number | null; across: boolean } | null)[];
}
/** A wall of the picked drawing, picked by a click, to set its width (Aditya, 2026-12-25). */
interface PickedWall {
  part: string;
  wall: number;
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
  caught: PictureLine | null;
}
/** A wall's outer edge being pulled to its thickness. */
interface Pull {
  part: string;
  wall: number;
  was: number;
  /** The thickness now, in the plan's units, once it has moved. */
  now?: number;
  /** Where along the wall it is held. */
  along: number;
}

/** A click this close to a corner, in pixels, is on it. */
const NEAR_PX = 12;
const SNAP_PX = 6;
/** A corner this close to a wall corner or wall line in the picture lands on it (Aditya, 2026-12-25). */
const CATCH_PX = 10;
/** A wall is never pulled thinner than this. */
const LEAST_WALL_PX = 2;
/** The zoomed-in view: how wide, how much closer, and how far from the pointer, in pixels. */
const [LENS_WIDE, LENS_CLOSER, LENS_OFF] = [144, 4, 28];
/** A press that moves less than this is a click. */
const HOLD_PX = 3;
const AZURE = palette.azure[600];
const LOCKED = "The drawing is locked. Unlock it in Layers first.";

export const ROOMS_CSS =
  `.fp-rm-line{fill:none;stroke:${AZURE};}.fp-rm-guide{fill:none;stroke:${AZURE};stroke-dasharray:4 3;opacity:0.7;}` +
  `.fp-rm-knob{fill:${palette.print.paper};stroke:${AZURE};stroke-width:2;cursor:move;}.fp-rm-knob.on{fill:${AZURE};}.fp-rm-hit{fill:transparent;}` +
  // A wall being drawn shows as the wall will look, at the width measured in the picture (Aditya, 2026-12-25).
  `.fp-rm-edge{fill:none;stroke:transparent;}.fp-rm-edge-line{fill:none;stroke:${AZURE};stroke-width:1.5;vector-effect:non-scaling-stroke;pointer-events:none;}.fp-rm-w:has(.fp-rm-edge:hover) .fp-rm-edge-line{stroke-width:3;}.fp-rm-band{fill:${palette.print.ink};opacity:0.6;stroke:none;}` +
  // What a click would pick lights up under the pointer (Aditya, 2026-12-25): a corner, a wall, a door or window, or the whole drawing.
  `.fp-rm-wall{fill:transparent;cursor:pointer;}.fp-rm-wall:hover{fill:${AZURE};fill-opacity:0.3;}.fp-rm-wall.on{fill:${AZURE};fill-opacity:0.2;stroke:${AZURE};stroke-width:1.5;vector-effect:non-scaling-stroke;}` +
  `[data-corner]:hover .fp-rm-knob{stroke-width:3;}body:not(.drawing) .fp-found-one:hover path{stroke-width:0.8;}.fp-rm-hover{fill:none;stroke:${AZURE};stroke-width:1.5;vector-effect:non-scaling-stroke;pointer-events:none;}` +
  `.fp-lens{position:fixed;overflow:hidden;border:1px solid ${AZURE};border-radius:${radius.lg}px;background:${palette.print.paper};pointer-events:none;}` +
  `.fp-lens img{position:absolute;max-width:none;}.fp-lens svg{position:absolute;inset:0;}.fp-lens-line{fill:none;stroke:${AZURE};stroke-width:1.5;vector-effect:non-scaling-stroke;}`;

const ARROWS: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };

export function useSheetRooms({ placing, held, canEdit, tool, linkOf, onChange, onPickSheet, onPickDrawing, onDone }: { placing: ReturnType<typeof usePlanPlacing>; /** The part whose drawn room is picked, apart from its picture. */ held: string | null; /** Pick the room drawn on a part, rather than its picture. */ onPickDrawing: (id: string) => void; canEdit: boolean; /** The sheet tool in hand. */ tool: SheetTool; /** Where a stored drawing can be read from, by its key. */ linkOf: (key: string) => string | undefined; onChange: (part: string, plan: FloorPlan) => void; onPickSheet: (id: string) => void; /** Auto draw is done: back to Select. */ onDone: () => void }) {
  const { sheetOf, svgOf, drawingBox } = placing;
  type Sheet = NonNullable<ReturnType<typeof sheetOf>>;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [pickedWall, setPickedWall] = useState<PickedWall | null>(null);
  /** The part Rigg is drawing the room of. */
  const [busy, setBusy] = useState<string | null>(null);
  const drag = useRef<Drag | null>(null);
  const pull = useRef<Pull | null>(null);
  /** The sheet whose whole drawing a click would pick, under the pointer. */
  const hovered = useRef<string | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const heard = useRef<Document | null>(null);
  const pages = useRef(new Map<string, Promise<PlanPage>>());
  /** The pages that are read, the lines their pictures have to catch on, and the lines behind each wall of a room: by what they were read for. */
  const seen = useRef(new Map<string, PlanPage>());
  const lines = useRef(new Map<string, PictureLines | "loading">());
  const behind = useRef(new Map<string, number[][] | "loading">());

  // A drawing whose corners can be worked on: one room of its own, not several picked from a plan.
  const ownRoom = (s: Sheet) => hasWalls(s.plan) && !s.plan.moreRooms?.length && !s.plan.drawingHidden && !s.plan.drawingLocked;
  const corners = picked && picked.part === held && canEdit && tool === "select" ? picked : null;
  const wallOn = pickedWall && pickedWall.part === held && canEdit && tool === "select" ? pickedWall : null;
  useEffect(() => {
    if (picked && picked.part !== held) setPicked(null);
    if (pickedWall && (pickedWall.part !== held || tool !== "select")) setPickedWall(null);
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
  type Keys = Pick<PointerEvent, "shiftKey" | "metaKey" | "ctrlKey">;
  const isFree = (e: Keys) => e.metaKey || e.ctrlKey;
  /** The wall corner or wall line the picture has within reach of `at`, once the picture has been read. */
  const catchOn = (s: Sheet, at: Point): { point: Point; caught: PictureLine | null } | null => {
    const found = pictureOf(s);
    if (!found) return null;
    const tol = CATCH_PX / pxOf(s);
    const off = (p: Point) => Math.hypot(p.x - at.x, p.y - at.y);
    const corner = found.corners.reduce<Point | null>((best, p) => (off(p) <= tol && (!best || off(p) < off(best)) ? p : best), null);
    if (corner) return { point: { ...corner }, caught: null };
    let best: { point: Point; caught: PictureLine } | null = null;
    for (const line of found.lines) {
      const [dx, dy] = [line.b.x - line.a.x, line.b.y - line.a.y];
      const t = Math.min(1, Math.max(0, ((at.x - line.a.x) * dx + (at.y - line.a.y) * dy) / (dx * dx + dy * dy)));
      const point = { x: line.a.x + t * dx, y: line.a.y + t * dy };
      if (off(point) <= tol && (!best || off(point) < off(best.point))) best = { point, caught: line };
    }
    return best;
  };
  const nextAt = (s: Sheet, points: Point[], at: Point, e: Keys): Omit<Draft, "part" | "points" | "hover" | "walls"> & { point: Point } => {
    const px = pxOf(s);
    const prev = points[points.length - 1];
    if (isFree(e)) return { point: at, guides: [], caught: null, closes: false };
    if (prev && e.shiftKey) return { point: straight(at, prev, true), guides: [], caught: null, closes: false };
    const snap = nextCorner(points, at, SNAP_PX / px, NEAR_PX / px, null);
    const on = snap.closes ? null : catchOn(s, at);
    return on ? { point: on.point, guides: [], caught: on.caught, closes: false } : { ...snap, caught: null };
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
  const paintLater = () => setTimeout(() => paint.current(), 0);
  /** The page once it is read, for the zoomed-in view; reading it starts the first time. */
  const pageSeen = (s: Sheet): PlanPage | undefined => {
    const page = seen.current.get(s.plan.key);
    if (!page) void pageOf(s)?.then((p) => (seen.current.set(s.plan.key, p), paintLater())).catch(() => undefined);
    return page;
  };
  /** The lines the picture has to catch on, once Rigg has read them; reading starts the first time. */
  const pictureOf = (s: Sheet): PictureLines | undefined => {
    const key = `${s.plan.key} ${JSON.stringify(s.plan.crop)}`;
    const have = lines.current.get(key);
    if (have && have !== "loading") return have;
    if (!have) {
      const loading = pageOf(s);
      if (!loading) return;
      lines.current.set(key, "loading");
      void loading
        .then((page) => pictureLines(page, s.plan.crop, scaleOf(s)))
        .then((found) => lines.current.set(key, found), () => lines.current.delete(key));
    }
    return;
  };
  /** Where the picture has a line behind each wall of the room, once read. */
  const behindOf = (s: Sheet): number[][] | undefined => {
    const key = `${s.plan.key} ${JSON.stringify(s.plan.room)}`;
    const have = behind.current.get(key);
    if (have && have !== "loading") return have;
    if (!have) {
      const loading = pageOf(s);
      if (!loading) return;
      behind.current.set(key, "loading");
      void loading.then((page) => linesBehind(page, s.plan.room)).then((found) => behind.current.set(key, found), () => behind.current.delete(key));
    }
    return;
  };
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
    // The walls measured as they were drawn are kept; the rest are filled in.
    onChange(part, { ...now.plan, walls: walls.map((w, i) => (open && i === room.length - 1 ? 0 : (now.plan.walls?.[i] ?? w))) });
  };
  /** A wall just drawn is measured in the picture, so it shows at the picture's thickness at once (Aditya, 2026-12-25). */
  const measureNew = async (part: string, i: number, wall: [Point, Point]) => {
    const s = sheetOf(part);
    const page = s && (await pageOf(s)?.catch(() => null));
    if (!s || !page) return;
    const seen = await measureLone(page, scaleOf(s), wall).catch(() => null);
    if (!seen) return;
    setDraft((d) => (d && d.part === part && d.points[i] === wall[0] && d.points[i + 1] === wall[1] ? { ...d, walls: d.points.slice(1).map((_, k) => (k === i ? seen : (d.walls[k] ?? null))) } : d));
  };
  const finish = (closed: boolean) => {
    if (!draft || draft.points.length < (closed ? 3 : 2)) return;
    const s = sheetOf(draft.part);
    if (!s) return setDraft(null);
    const { points, part } = draft;
    setDraft(null);
    onChange(part, withRoom(s, points, { walls: points.map((_, i) => (!closed && i === points.length - 1 ? 0 : (draft.walls[i]?.thick ?? null))), openings: undefined, drawingHidden: undefined }));
    onPickDrawing(part);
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
      onPickDrawing(part);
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
  /** The picked wall's thickness is typed in the panel. */
  const setWall = (thick: number) => {
    const s = wallOn && sheetOf(wallOn.part);
    if (!s || !(thick > 0)) return;
    onChange(wallOn.part, { ...s.plan, walls: s.plan.room.map((_, i) => (i === wallOn.wall ? thick : (s.plan.walls?.[i] ?? null))) });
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
    d?.querySelectorAll(".fp-room-tools, .fp-lens").forEach((g) => g.remove());
    paintHits(d);
    const t = drag.current;
    const part = draft?.part ?? t?.part ?? corners?.part ?? wallOn?.part;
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
    const guides = (all: SnapGuide[], caught: PictureLine | null) => all.map((g) => (g.axis === "x" ? line({ x: g.at, y: g.from }, { x: g.at, y: g.to }, "fp-rm-guide") : line({ x: g.from, y: g.at }, { x: g.to, y: g.at }, "fp-rm-guide"))).join("") + (caught ? line(caught.a, caught.b, "fp-rm-guide") : "");
    const pulled = pull.current;
    /** The outer edge of wall `i`, at `thick`. */
    const edge = (room: Point[], i: number, thick: number): [Point, Point] | null => {
      const l = wallLine(room, i);
      return l && [onWall(l, 0, thick), onWall(l, l.long, thick)];
    };
    let html = "";
    /** Where the zoomed-in view looks, and the lines it shows. */
    let spot: { at: Point; lines: Point[][] } | null = null;
    if (draft) {
      const { points, hover } = draft;
      html += points.slice(1).map((p, i) => line(points[i]!, p, "fp-rm-line")).join("");
      if (hover && points.length) html += line(points[points.length - 1]!, hover, "fp-rm-line") + guides(draft.guides, draft.caught);
      // Each wall at the thickness the picture shows there, as soon as it is measured.
      html += points
        .slice(1)
        .map((b, i) => {
          const m = draft.walls[i];
          const l = m?.thick ? wallLine([points[i]!, b], 0) : null;
          if (!l || !m?.thick) return "";
          const off = m.across ? -m.thick : m.thick;
          return `<polygon class="fp-rm-band" points="${[points[i]!, b, onWall(l, l.long, off), onWall(l, 0, off)].map((p) => `${at(p).x.toFixed(2)},${at(p).y.toFixed(2)}`).join(" ")}"/>`;
        })
        .join("");
      html += points.map((p, i) => knob(p, i, i === 0 && draft.closes)).join("");
      if (hover && !draft.closes) html += knob(hover, -1, false);
      if (hover) spot = { at: hover, lines: points.length ? [[points[points.length - 1]!, hover]] : [] };
    } else if (t?.now) {
      const pts = t.now;
      const open = isOpen(s.plan);
      html += pts.slice(1).map((p, i) => line(pts[i]!, p, "fp-rm-line")).join("") + (open || pts.length < 3 ? "" : line(pts[pts.length - 1]!, pts[0]!, "fp-rm-line")) + guides(t.guides, t.caught);
      html += pts.map((p, i) => knob(p, i, t.group.includes(i))).join("");
      spot = { at: pts[t.i]!, lines: [open ? pts : [...pts, pts[0]!]] };
    } else if (pulled?.now !== undefined && pulled.part === s.part.id) {
      const e = edge(s.plan.room, pulled.wall, pulled.now);
      const l = wallLine(s.plan.room, pulled.wall);
      if (e && l) {
        html += line(e[0], e[1], "fp-rm-guide");
        spot = { at: onWall(l, pulled.along, pulled.now), lines: [e, [onWall(l, 0), onWall(l, l.long)]] };
      }
    } else if (corners && ownRoom(s)) {
      // Each wall can be picked, and its outer edge taken hold of, to pull the wall to its thickness.
      const open = isOpen(s.plan);
      html += s.plan.room
        .map((a, i) => {
          const e = open && i === s.plan.room.length - 1 ? null : edge(s.plan.room, i, wallThick(s.plan, i));
          if (!e) return "";
          const b = s.plan.room[(i + 1) % s.plan.room.length]!;
          const band = `<polygon class="fp-rm-wall${wallOn?.wall === i ? " on" : ""}" data-wall="${i}" data-band="1" points="${[a, b, e[1], e[0]].map((p) => `${at(p).x.toFixed(2)},${at(p).y.toFixed(2)}`).join(" ")}"/>`;
          // The outer edge is pulled straight out of the wall: the pointer says which way, on the sheet as it is turned.
          const l = wallLine(s.plan.room, i)!;
          const [o0, o1] = [at(onWall(l, 0, 0)), at(onWall(l, 0, 1))];
          const cursor = resizeCursor((Math.atan2(-(o1.x - o0.x), o1.y - o0.y) * 180) / Math.PI);
          const coords = `x1="${at(e[0]).x.toFixed(2)}" y1="${at(e[0]).y.toFixed(2)}" x2="${at(e[1]).x.toFixed(2)}" y2="${at(e[1]).y.toFixed(2)}"`;
          return `<g class="fp-rm-w">${band}<line class="fp-rm-edge-line" ${coords}/><line class="fp-rm-edge" data-wall="${i}" ${coords} stroke-width="${w(10)}" style="cursor:${cursor}"/></g>`;
        })
        .join("");
      html += s.plan.room.map((p, i) => knob(p, i, corners.corners.includes(i))).join("");
    }
    if (!html) return;
    const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "fp-room-tools");
    g.innerHTML = html;
    svg.append(g);
    if (spot) lens(s, b, spot.at, spot.lines);
  };
  /** On every sheet with a room of its own, each wall can be clicked to pick the drawing, whichever is held. */
  const paintHits = (d: Document | null | undefined) => {
    if (!d || !canEdit || tool !== "select") return;
    d.querySelectorAll<HTMLElement>(".page[data-block]").forEach((page) => {
      const id = page.dataset.block!;
      const s = sheetOf(id);
      const svg = s && svgOf(id);
      const b = s && drawingBox(s);
      // A ceiling sheet shows its room's plan too, but the room is changed on the floor plan.
      if (!s || !svg || !b || !s.part.plan || !ownRoom(s) || id === held) return;
      const at = (p: Point) => planToPaper(s.plan, s.frame, p);
      const open = isOpen(s.plan);
      const html = s.plan.room
        .map((a, i) => {
          const l = open && i === s.plan.room.length - 1 ? null : wallLine(s.plan.room, i);
          if (!l) return "";
          const thick = wallThick(s.plan, i);
          return `<polygon class="fp-rm-wall" data-wall="${i}" data-band="1" points="${[a, s.plan.room[(i + 1) % s.plan.room.length]!, onWall(l, l.long, thick), onWall(l, 0, thick)].map((p) => `${at(p).x.toFixed(2)},${at(p).y.toFixed(2)}`).join(" ")}"/>`;
        })
        .join("");
      if (!html) return;
      const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("class", "fp-room-tools fp-room-hits");
      g.innerHTML = html;
      svg.append(g);
    });
  };
  /** The whole drawing lights up under the pointer, where a click would pick it: its kept frame, or the room's outside once the picture is hidden. */
  const paintHover = (part: string | null) => {
    if (hovered.current === part) return;
    hovered.current = part;
    frame.current?.contentDocument?.querySelectorAll(".fp-rm-hover").forEach((g) => g.remove());
    const s = part ? sheetOf(part) : null;
    const svg = s && svgOf(s.part.id);
    if (!s || !svg) return;
    const { crop } = s.plan;
    const shape = s.plan.clean && hasWalls(s.plan) ? outerCorners(s.plan) : [{ x: crop.x, y: crop.y }, { x: crop.x + crop.width, y: crop.y }, { x: crop.x + crop.width, y: crop.y + crop.height }, { x: crop.x, y: crop.y + crop.height }];
    const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "polygon");
    g.setAttribute("class", "fp-rm-hover");
    g.setAttribute("points", shape.map((p) => planToPaper(s.plan, s.frame, p)).map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join(" "));
    svg.append(g);
  };
  /** The picture seen closer, beside the pointer, where a corner or a wall's edge is put (Aditya, 2026-12-25). In the window's pixels; the sheet may be zoomed, so what is laid out is divided by that. */
  const lens = (s: Sheet, b: { left: number; top: number; px: number }, spotAt: Point, shown: Point[][]) => {
    const d = frame.current?.contentDocument;
    const page = pageSeen(s);
    if (!d || !page) return;
    const win = (p: Point) => {
      const q = planToPaper(s.plan, s.frame, p);
      return { x: b.left + q.x * b.px, y: b.top + q.y * b.px };
    };
    const at = win(spotAt);
    const z = Number(d.documentElement.style.zoom) || 1;
    const room = { w: (d.defaultView?.innerWidth ?? 0) * z, h: (d.defaultView?.innerHeight ?? 0) * z };
    const beside = (v: number, long: number, first: 1 | -1) => {
      const [after, before] = [v + LENS_OFF, v - LENS_OFF - LENS_WIDE];
      const [one, other] = first > 0 ? [after, before] : [before, after];
      return one >= 0 && one + LENS_WIDE <= long ? one : other;
    };
    const px = (v: number) => `${(v / z).toFixed(2)}px`;
    const origin = win({ x: 0, y: 0 });
    const size = { w: page.width * s.frame.perUnit * b.px, h: page.height * s.frame.perUnit * b.px };
    const deg = s.plan.angle ?? 0;
    const half = LENS_WIDE / 2 / LENS_CLOSER;
    const path = (pts: Point[]) => pts.map((p) => `${win(p).x.toFixed(2)},${win(p).y.toFixed(2)}`).join(" ");
    const el = d.createElement("div");
    el.className = "fp-lens";
    el.setAttribute("aria-hidden", "true");
    // Below and to the right, where the sheet is: above would be under the toolbar over the room.
    el.style.cssText = `left:${px(beside(at.x, room.w, 1))};top:${px(beside(at.y, room.h, 1))};width:${px(LENS_WIDE)};height:${px(LENS_WIDE)};`;
    const img = d.createElement("img");
    img.src = page.url;
    img.alt = "";
    img.draggable = false;
    img.style.cssText = `left:${px(LENS_WIDE / 2 + (origin.x - at.x) * LENS_CLOSER)};top:${px(LENS_WIDE / 2 + (origin.y - at.y) * LENS_CLOSER)};width:${px(size.w * LENS_CLOSER)};height:${px(size.h * LENS_CLOSER)};${deg ? `transform:rotate(${deg}deg);transform-origin:0 0;` : ""}`;
    el.append(img);
    el.insertAdjacentHTML(
      "beforeend",
      `<svg width="${px(LENS_WIDE)}" height="${px(LENS_WIDE)}" viewBox="${at.x - half} ${at.y - half} ${2 * half} ${2 * half}">${shown.map((pts) => `<polyline class="fp-lens-line" points="${path(pts)}"/>`).join("")}<path class="fp-lens-line" d="M${at.x - 3} ${at.y}h6M${at.x} ${at.y - 3}v6"/></svg>`,
    );
    d.body.append(el);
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
      // Esc keeps the walls drawn so far, as an open outline (Aditya, 2026-12-25); with one corner there is none to keep.
      if (draft?.points.length) draft.points.length >= 2 ? finish(false) : setDraft(null);
      else if (wallOn) setPickedWall(null);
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
        // The keys that follow, Esc and Enter, are for the sheet.
        t.ownerDocument.defaultView?.focus();
        if (s.plan.drawingLocked) return toast(LOCKED);
        if (tool === "auto") return void (busy || autoDraw(s.part.id));
        const p = spotAt(s, e);
        if (!p) return;
        const points = draft?.part === s.part.id ? draft.points : [];
        const next = nextAt(s, points, p, e);
        if (next.closes && points.length >= 3) return finish(true);
        onPickSheet(s.part.id);
        const now = [...points, next.point];
        setDraft({ part: s.part.id, points: now, hover: null, guides: [], caught: null, closes: false, walls: draft?.part === s.part.id ? draft.walls : [] });
        if (now.length >= 2) void measureNew(s.part.id, now.length - 2, [now[now.length - 2]!, now[now.length - 1]!]);
        return;
      }
      if (tool !== "select") return;
      // A wall of the picked drawing: a click picks it, to set its width in the panel.
      const band = t.closest<SVGElement>("[data-band]");
      const bandPart = partOf(e);
      if (band && bandPart && band.closest(".fp-room-tools")) {
        e.preventDefault();
        t.ownerDocument.defaultView?.focus();
        onPickDrawing(bandPart);
        setPickedWall({ part: bandPart, wall: Number(band.dataset.wall) });
        return;
      }
      if (wallOn && !t.closest("[data-wall], [data-corner]")) setPickedWall(null);
      // A wall's outer edge of the picked drawing: pulled to the wall's thickness.
      const w = t.closest<SVGLineElement>("[data-wall]");
      const wallAt = Number(w?.dataset.wall);
      const wallPart = partOf(e);
      const ws = w && wallPart && wallPart === held && wallAt >= 0 ? sheetOf(wallPart) : null;
      const l = ws && wallLine(ws.plan.room, wallAt);
      const held0 = ws && spotAt(ws, e);
      if (w && ws && l && held0 && w.closest(".fp-room-tools")) {
        e.preventDefault();
        t.ownerDocument.defaultView?.focus();
        svgOf(wallPart!)?.setPointerCapture(e.pointerId);
        pull.current = { part: wallPart!, wall: wallAt, was: wallThick(ws.plan, wallAt), along: (held0.x - l.p.x) * l.u.x + (held0.y - l.p.y) * l.u.y };
        behindOf(ws);
        return;
      }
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
      drag.current = { part: part!, i, group, from: p, was: s.plan.room, guides: [], caught: null };
      pictureOf(s);
    },
    move: (e) => {
      const t = drag.current;
      if (t) {
        const s = sheetOf(t.part);
        const p = s && spotAt(s, e);
        if (!s || !p) return;
        const px = pxOf(s);
        if (!t.now && Math.hypot(p.x - t.from.x, p.y - t.from.y) * px < HOLD_PX) return;
        const snap = isFree(e) ? { point: p, guides: [] } : movedCorner(t.was, t.i, p, SNAP_PX / px, null);
        const on = isFree(e) ? null : catchOn(s, p);
        const point = on?.point ?? snap.point;
        const d = { x: point.x - t.was[t.i]!.x, y: point.y - t.was[t.i]!.y };
        t.now = t.was.map((q, k) => (k === t.i ? point : t.group.includes(k) ? { x: q.x + d.x, y: q.y + d.y } : q));
        t.guides = on ? [] : snap.guides;
        t.caught = on?.caught ?? null;
        return paint.current();
      }
      const pl = pull.current;
      if (pl) {
        const s = sheetOf(pl.part);
        const p = s && spotAt(s, e);
        const l = s && wallLine(s.plan.room, pl.wall);
        if (!s || !p || !l) return;
        const px = pxOf(s);
        const raw = Math.max(LEAST_WALL_PX / px, (p.x - l.p.x) * l.out.x + (p.y - l.p.y) * l.out.y);
        if (pl.now === undefined && Math.abs(raw - pl.was) * px < HOLD_PX) return;
        // The back of the wall catches on the line the picture has there.
        const near = isFree(e) ? undefined : [...(behindOf(s)?.[pl.wall] ?? [])].sort((a, b) => Math.abs(a - raw) - Math.abs(b - raw))[0];
        pl.now = near !== undefined && Math.abs(near - raw) * px <= CATCH_PX ? near : raw;
        pl.along = Math.min(l.long, Math.max(0, (p.x - l.p.x) * l.u.x + (p.y - l.p.y) * l.u.y));
        return paint.current();
      }
      if (tool === "select" && canEdit) {
        const s = sheetUnder(e);
        const t = e.target as Element;
        paintHover(s && s.plan && !t.closest("[data-corner], [data-wall], .fp-found-one, .fp-op-knob") ? s.part.id : null);
      } else paintHover(null);
      if (tool !== "room") return;
      // Before the first corner, the pointer can go from sheet to sheet; the zoomed-in view follows it.
      const s = draft?.points.length ? sheetOf(draft.part) : sheetUnder(e);
      const p = s && spotAt(s, e);
      if (!s || !p) return draft?.hover && setDraft({ ...draft, hover: null, guides: [], caught: null, closes: false });
      pictureOf(s);
      pageSeen(s);
      const points = draft?.part === s.part.id ? draft.points : [];
      const next = nextAt(s, points, p, e);
      const closes = next.closes && points.length >= 3;
      if (!draft || draft.part !== s.part.id) return setDraft({ part: s.part.id, points: [], hover: next.point, guides: next.guides, caught: next.caught, closes: false, walls: [] });
      if (draft.hover?.x !== next.point.x || draft.hover?.y !== next.point.y || draft.closes !== closes || draft.caught !== next.caught) setDraft({ ...draft, hover: next.point, guides: next.guides, caught: next.caught, closes });
    },
    up: (e) => {
      const pl = pull.current;
      pull.current = null;
      if (pl) {
        const s = sheetOf(pl.part);
        if (s && pl.now !== undefined) onChange(pl.part, { ...s.plan, walls: s.plan.room.map((_, i) => (i === pl.wall ? pl.now! : (s.plan.walls?.[i] ?? null))) });
        // A click on the edge, without a pull, picks the wall as a click on it does.
        else if (s) setPickedWall({ part: pl.part, wall: pl.wall });
        return paint.current();
      }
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
      // Ahead of the sheet tools' own keys, so Esc finishes the walls before it puts the tool down.
      d.addEventListener("keydown", (e) => act.current.onKey(e) && e.stopImmediatePropagation(), true);
      d.defaultView?.addEventListener("resize", () => setTimeout(() => paint.current(), 60));
    }
    paint.current();
  }, []);

  const hint =
    tool === "room"
      ? !draft || !draft.points.length
        ? "Click where the wall starts, on the drawing"
        : draft.points.length < 3
          ? "Click the next corner, or press Esc to keep the wall as it is"
          : "Click the next corner, the first one again to close the room, or press Esc to leave it open"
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
    /** The wall picked on the selected drawing, with its thickness in the plan's units. */
    wall: wallOn && sheetOf(wallOn.part) ? { part: wallOn.part, wall: wallOn.wall, thick: wallThick(sheetOf(wallOn.part)!.plan, wallOn.wall) } : null,
    setWall,
    removePicked,
    onKey,
    onDraw,
  };
}
