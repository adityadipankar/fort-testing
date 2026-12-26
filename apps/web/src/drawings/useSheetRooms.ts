import { useCallback, useEffect, useRef, useState } from "react";
import { alongWall, doorsInWalls, isGap, isOpen, joinWalls, keepWalls, noWall, onWall, openingsOnWalls, wallLine, type FloorPlan, type Point, type SnapGuide } from "@signal/core";
import { drawsRoom, PLAN_OPACITY, paperToPlan, planInPlace, planToPaper, swing, wallThick } from "@signal/report";
import { palette, radius } from "@signal/tokens";
import { CORNER_HANDLE_R } from "../ui/selectionStyle";
import { toast } from "../ui/Toast";
import { linesBehind, linesPage, lookAtRoom, measureLone, measureWalls, openStoredPlan, pictureLines, readRoom, type PictureLine, type PlanPage } from "./planFile";
import { behindWalls, catchAmong, type Catch, type Caught, type Wall } from "./lineCatch";
import { resizeCursor } from "./planDrag";
import { extrasOf, linesToCatch, quarterCircles, readPlanShapes, writePlanShapes } from "./planShapes";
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
  /** Which face is held: the inner face moves the wall's corners along the walls beside it, the outer face stays (Aditya, 2026-12-25). */
  side: "out" | "in";
  was: number;
  /** The room with the inner face moved, once it has. */
  room?: Point[];
  /** The thickness now, in the plan's units, once it has moved. */
  now?: number;
  /** Where along the wall it is held. */
  along: number;
  /** The wall whose thickness the pulled one has caught on, with a guide along it (Aditya, 2026-12-25). */
  match?: number;
}

/** A click this close to a corner, in pixels, is on it. */
const NEAR_PX = 12;
const SNAP_PX = 6;
/** A corner this close to a wall corner or wall line in the picture lands on it (Aditya, 2026-12-25). */
const CATCH_PX = 10;
/** How far behind a wall's face its back may be, of the room's longest side. */
const MOST_BEHIND = 0.15;
/** A press this far off the picture, in pixels, still belongs to its trace. */
const EDGE_PX = 12;
/** A wall is never pulled thinner than this. */
const LEAST_WALL_PX = 2;
/** The zoomed-in view: how wide, how much closer, and how far from the pointer, in pixels. */
const [LENS_WIDE, LENS_CLOSER, LENS_OFF] = [144, 4, 28];
/** A press that moves less than this is a click. */
const HOLD_PX = 3;
const AZURE = palette.azure[600];

export const ROOMS_CSS =
  `.fp-rm-line{fill:none;stroke:${AZURE};}.fp-rm-guide{fill:none;stroke:${AZURE};stroke-dasharray:4 3;opacity:0.7;}` +
  `.fp-rm-knob{fill:${palette.print.paper};stroke:${AZURE};stroke-width:2;cursor:move;}.fp-rm-knob.on{fill:${AZURE};}.fp-rm-hit{fill:transparent;}` +
  // A wall being drawn shows as the wall will look, at the width measured in the picture (Aditya, 2026-12-25).
  `.fp-rm-edge{fill:none;stroke:transparent;}.fp-rm-edge-line{fill:none;stroke:${AZURE};stroke-width:1.5;vector-effect:non-scaling-stroke;pointer-events:none;}.fp-rm-w:has(.fp-rm-edge[data-side=out]:hover) .fp-rm-edge-line[data-side=out],.fp-rm-w:has(.fp-rm-edge[data-side=in]:hover) .fp-rm-edge-line[data-side=in]{stroke-width:5;}[data-corner="-1"]{pointer-events:none;}.fp-rm-w:has(.fp-rm-edge:hover) .fp-rm-wall,.fp-rm-w:has(.fp-rm-edge:hover) .fp-rm-band{fill:${AZURE};fill-opacity:0.5;opacity:1;}.fp-rm-band{fill:${palette.print.ink};opacity:0.6;stroke:none;}` +
  // What a click would pick lights up under the pointer (Aditya, 2026-12-25): a corner, a wall, a door or window, or the whole drawing.
  `.fp-rm-wall{fill:transparent;cursor:pointer;}.fp-rm-wall:hover{fill:${AZURE};fill-opacity:0.3;}.fp-rm-wall.on{fill:${AZURE};fill-opacity:0.2;stroke:${AZURE};stroke-width:1.5;vector-effect:non-scaling-stroke;}` +
  // A gap cut out of a wall can be picked too, to close it up again with Delete (Aditya, 2026-12-25).
  `.fp-rm-gap{stroke:${AZURE};stroke-width:1;stroke-dasharray:3 3;vector-effect:non-scaling-stroke;opacity:0.6;}.fp-rm-gap:hover,.fp-rm-gap.on{opacity:1;}` +
  `[data-corner]:hover .fp-rm-knob{stroke-width:3;}body:not(.drawing) .fp-found-one:hover path{stroke-width:0.8;}` +
  `.fp-lens{position:fixed;overflow:hidden;border:1px solid ${AZURE};border-radius:${radius.lg}px;background:${palette.print.paper};pointer-events:none;}` +
  `.fp-lens img{position:absolute;max-width:none;}.fp-lens svg{position:absolute;inset:0;}.fp-lens-line{fill:none;stroke:${AZURE};vector-effect:non-scaling-stroke;}`;

/** The tools of a trace. With another in hand, such as Dimension, a press off the picture is that tool's. */
const TRACE_TOOLS = new Set<string>(["select", "room", "door", "window", "gap", "auto"]);

const ARROWS: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };

export function useSheetRooms({ placing, tracing: held, canEdit, tool, linkOf, onChange, onPickSheet, onDone, onLeave, peek, cut }: { placing: ReturnType<typeof usePlanPlacing>; /** The part whose picture is being traced (Aditya, 2026-12-25): the one whose room the tools draw and change. */ tracing: string | null; canEdit: boolean; /** The sheet tool in hand. */ tool: SheetTool; /** Where a stored drawing can be read from, by its key. */ linkOf: (key: string) => string | undefined; onChange: (part: string, plan: FloorPlan) => void; onPickSheet: (id: string) => void; /** Auto draw is done: back to Select. */ onDone: () => void; /** A press outside the picture being traced, and what is drawn over it (Aditya, 2026-12-26): the trace is done. */ onLeave: () => void; /** Where a door, window or gap is being put, for the zoomed-in view (Aditya, 2026-12-25). */ peek?: { part: string; at: Point; lines: Point[][] } | null; /** Where a wall is being cut for an opening not saved yet (Aditya, 2026-12-25). */ cut?: { part: string; room: number; wall: number; from: Point; to: Point } | null }) {
  const { sheetOf, svgOf, drawingBox } = placing;
  type Sheet = NonNullable<ReturnType<typeof sheetOf>>;
  /** The sheet as it is now, for what was started on an earlier one and took a while. */
  const latest = useRef(sheetOf);
  latest.current = sheetOf;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [pickedWall, setPickedWall] = useState<PickedWall | null>(null);
  /** The part Rigg is drawing the room of. */
  const [busy, setBusy] = useState<string | null>(null);
  const drag = useRef<Drag | null>(null);
  const pull = useRef<Pull | null>(null);
  /** The wall face under the pointer, for the zoomed-in view before it is taken hold of (Aditya, 2026-12-25). */
  const over = useRef<{ part: string; at: Point; lines: Point[][] } | null>(null);
  /** The sheet whose whole drawing a click would pick, under the pointer. */
  const hovered = useRef<string | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const heard = useRef<Document | null>(null);
  const pages = useRef(new Map<string, Promise<PlanPage>>());
  /** The pages that are read, the lines their pictures have to catch on, and the lines behind each wall of a room: by what they were read for. */
  const seen = useRef(new Map<string, PlanPage>());
  const lines = useRef(new Map<string, Catch | "loading">());
  const behind = useRef(new Map<string, number[][] | "loading">());

  // A drawing whose corners can be worked on: one room of its own, not several picked from a plan.
  const ownRoom = (s: Sheet) => drawsRoom(s.plan) && !s.plan.moreRooms?.length;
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
  /** Whether a press is off the picture being traced and the room drawn over it, with a little to spare for a corner at its very edge. A press on something that can be picked is that thing's. */
  const outside = (e: PointerEvent): boolean => {
    if ((e.target as Element).closest("[data-corner], [data-wall], [data-draft-edge], .fp-found-one, .fp-op-tools, .fp-device, .fp-bar-layer, .sh-dim, .note")) return false;
    const s = held ? sheetOf(held) : null;
    if (!s) return false;
    if (partOf(e) !== held) return true;
    const p = spotAt(s, e);
    if (!p) return true;
    const { crop, room } = s.plan;
    const [xs, ys] = [[crop.x, crop.x + crop.width, ...room.map((c) => c.x)], [crop.y, crop.y + crop.height, ...room.map((c) => c.y)]];
    const spare = EDGE_PX / pxOf(s);
    return p.x < Math.min(...xs) - spare || p.x > Math.max(...xs) + spare || p.y < Math.min(...ys) - spare || p.y > Math.max(...ys) + spare;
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
  const catchOn = (s: Sheet, at: Point, wall?: Wall): Caught | null => {
    const found = pictureOf(s);
    if (!found) return null;
    return found(at, CATCH_PX / pxOf(s), wall);
  };
  /** The other ends of the walls at a corner. */
  const otherEnds = (plan: FloorPlan, room: readonly Point[], i: number): Point[] => {
    const before = (i + room.length - 1) % room.length;
    return [...(noWall(plan, before) ? [] : [room[before]!]), ...(noWall(plan, i) ? [] : [room[(i + 1) % room.length]!])];
  };
  /** The guides through the corners that `point` is level or plumb with, wherever it was put (Aditya, 2026-12-25). */
  const linedUp = (corners: Point[], point: Point, px: number): SnapGuide[] => {
    const tol = 0.5 / px;
    const guides: SnapGuide[] = [];
    for (const axis of ["x", "y"] as const) {
      const q = corners.find((c) => Math.abs(c[axis] - point[axis]) <= tol);
      if (q) guides.push(axis === "x" ? { axis, at: q.x, from: q.y, to: point.y } : { axis, at: q.y, from: q.x, to: point.x });
    }
    return guides;
  };
  const nextAt = (s: Sheet, points: Point[], at: Point, e: Keys): Omit<Draft, "part" | "points" | "hover" | "walls"> & { point: Point } => {
    const px = pxOf(s);
    const prev = points[points.length - 1];
    if (isFree(e)) return { point: at, guides: [], caught: null, closes: false };
    if (prev && e.shiftKey) {
      const held = straight(at, prev, true);
      const on = catchOn(s, held, { from: [prev], held: true });
      const point = on?.point ?? held;
      return { point, guides: linedUp(points, point, px), caught: on?.caught ?? null, closes: false };
    }
    const snap = nextCorner(points, at, SNAP_PX / px, NEAR_PX / px, null);
    if (snap.closes) return { ...snap, caught: null };
    const on = catchOn(s, at, prev && { from: [prev] });
    const point = on?.point ?? snap.point;
    return { point, guides: linedUp(points, point, px), caught: on?.caught ?? null, closes: false };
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
  const pictureOf = (s: Sheet): Catch | undefined => {
    const key = `${s.plan.key} ${JSON.stringify(s.plan.crop)}`;
    const have = lines.current.get(key);
    if (have && have !== "loading") return have;
    if (!have) {
      const loading = pageOf(s);
      if (!loading) return;
      lines.current.set(key, "loading");
      void loading
        .then(async (page): Promise<Catch> => {
          // A drawing's own lines are caught exactly (Aditya, 2026-12-26). A scan has none, so Rigg goes by the walls it can make out.
          const shapes = page.svg ? readPlanShapes(page.svg) : null;
          const own = shapes && linesToCatch(shapes, s.plan.crop);
          if (own?.lines.length && !own.scan) return catchAmong(own.corners, own.lines, true);
          const seen = await pictureLines(page, s.plan.crop, scaleOf(s));
          return catchAmong([...(own?.corners ?? []), ...seen.corners], [...(own?.lines ?? []), ...seen.lines], !!own?.lines.length);
        })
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
      const exact = (page: PlanPage): number[][] => {
        const shapes = page.svg ? readPlanShapes(page.svg) : null;
        const { room } = s.plan;
        const [xs, ys] = [room.map((p) => p.x), room.map((p) => p.y)];
        const most = MOST_BEHIND * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
        return shapes ? behindWalls(linesToCatch(shapes, { x: 0, y: 0, width: page.width, height: page.height }).lines, room.map((_, i) => wallLine(room, i)), most) : room.map(() => []);
      };
      void loading.then(async (page) => {
        // Where the drawing has lines along a wall they are caught exactly; elsewhere Rigg goes by how it looks.
        const own = exact(page);
        const looks = own.every((b) => b.length) ? own : await linesBehind(page, s.plan.room);
        return own.map((b, i) => (b.length ? b : (looks[i] ?? [])));
      }).then((found) => behind.current.set(key, found), () => behind.current.delete(key));
    }
    return;
  };
  /** The plan with this room, staying where it is on the sheet. */
  const withRoom = (s: Sheet, room: Point[], more: Partial<FloorPlan> = {}): FloorPlan => ({ ...s.plan, room, moreRooms: undefined, traced: undefined, sheet: s.plan.sheet ?? planInPlace(s.plan, s), ...more });
  /** The walls' thickness, read from the drawing once the room holds still. */
  const measure = async (part: string, room: Point[], open: boolean) => {
    const s = sheetOf(part);
    const page = s && (await pageOf(s)?.catch(() => null));
    if (!s || !page) return;
    const walls = await measureWalls(page, scaleOf(s), room).catch(() => null);
    const now = latest.current(part);
    // One that is only picked isn't the one that was drawn, even along the same corners.
    if (!walls || !now || now.plan.traced === false || JSON.stringify(now.plan.room) !== JSON.stringify(room)) return;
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
    // Only its width: drawn by hand, the doors, windows and gaps are added by hand too (Aditya, 2026-12-25). Auto draw finds them.
    setDraft((d) => (d && d.part === part && d.points[i] === wall[0] && d.points[i + 1] === wall[1] ? { ...d, walls: d.points.slice(1).map((_, k) => (k === i ? seen : (d.walls[k] ?? null))) } : d));
  };
  const finish = (closed: boolean) => {
    if (!draft || draft.points.length < (closed ? 3 : 2)) return;
    const s = sheetOf(draft.part);
    if (!s) return setDraft(null);
    const { points, part } = draft;
    setDraft(null);
    onChange(part, withRoom(s, points, { walls: points.map((_, i) => (!closed && i === points.length - 1 ? 0 : (draft.walls[i]?.thick ?? null))), openings: undefined }));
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
      const now = latest.current(part);
      if (!now) return;
      onChange(part, withRoom(now, seen.room, { walls: read.walls, openings: read.openings.length ? read.openings : undefined }));
    } catch {
      toast("Rigg couldn't read the drawing.");
    } finally {
      setBusy(null);
      onDone();
    }
  };
  /** Rigg traces the rooms picked from a PDF or a DWG (Aditya, 2026-12-26): their walls, doors, windows and gaps, inside the outlines they were picked by. The drawing is hidden under them. */
  const autoTrace = async (part: string): Promise<boolean> => {
    const s = sheetOf(part);
    const loading = s && pageOf(s);
    if (!s || !loading) return toast("The drawing is still loading. Try again in a moment."), false;
    if (busy) return false;
    setBusy(part);
    let bare: PlanPage | undefined;
    try {
      const page = await loading;
      const shapes = page.svg ? readPlanShapes(page.svg) : null;
      // Furniture, text and dimensions are no walls.
      const extras = shapes ? extrasOf(shapes) : new Set<number>();
      if (extras.size) bare = await linesPage(writePlanShapes(shapes!, extras), page.width, page.height);
      const arcs = shapes ? quarterCircles(shapes, extras) : [];
      const rooms = [s.plan.room, ...(s.plan.moreRooms ?? []).map((r) => r.room)];
      const read = await Promise.all(rooms.map((r) => readRoom(bare ?? page, scaleOf(s), r, (mm) => doorsInWalls(arcs, r, mm))));
      const now = latest.current(part);
      // Changed meanwhile, it is no longer what was read.
      if (!now || now.plan.key !== s.plan.key || JSON.stringify([now.plan.room, now.plan.moreRooms]) !== JSON.stringify([s.plan.room, s.plan.moreRooms])) return false;
      const [first, ...more] = rooms.map((room, i) => ({ room, walls: read[i]!.walls, openings: read[i]!.openings.length ? read[i]!.openings : undefined }));
      onChange(part, { ...now.plan, ...first!, moreRooms: more.length ? more : undefined, traced: true, clean: true, sheet: now.plan.sheet ?? planInPlace(now.plan, now) });
      return true;
    } catch {
      toast("Rigg couldn't trace this room. Draw it by hand instead.");
      return false;
    } finally {
      if (bare) URL.revokeObjectURL(bare.url);
      setBusy(null);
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
    d?.querySelectorAll(".fp-room-tools, .fp-lens, .fp-cut-mask").forEach((g) => g.remove());
    // The architect's drawing steps back while a room is traced over it (Aditya, 2026-12-26).
    d?.querySelectorAll<SVGImageElement>("image.fp-source").forEach((g) => (g.style.opacity = ""));
    if (held) svgOf(held)?.querySelectorAll<SVGImageElement>("image.fp-source").forEach((g) => (g.style.opacity = String(PLAN_OPACITY)));
    d?.querySelectorAll("[data-cut-masked]").forEach((g) => (g.removeAttribute("mask"), g.removeAttribute("data-cut-masked")));
    const t = drag.current;
    const part = draft?.part ?? t?.part ?? pull.current?.part ?? corners?.part ?? wallOn?.part ?? peek?.part ?? cut?.part ?? over.current?.part ?? (tool === "room" ? held : null);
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
    /** A line through `a` and `c`, run out across the whole sheet (Aditya, 2026-12-25: a guide across the canvas gives confidence). */
    const across = (a: Point, c: Point, cls: string) => {
      const [p, q] = [at(a), at(c)];
      const [dx, dy] = [q.x - p.x, q.y - p.y];
      const len = Math.hypot(dx, dy) || 1;
      const far = 10000 / len;
      return `<line class="${cls}" x1="${(p.x - dx * far).toFixed(2)}" y1="${(p.y - dy * far).toFixed(2)}" x2="${(p.x + dx * far).toFixed(2)}" y2="${(p.y + dy * far).toFixed(2)}" stroke-width="${w(1.5)}"/>`;
    };
    const guides = (all: SnapGuide[], caught: PictureLine | null) => all.map((g) => (g.axis === "x" ? across({ x: g.at, y: g.from }, { x: g.at, y: g.from + 1 }, "fp-rm-guide") : across({ x: g.from, y: g.at }, { x: g.from + 1, y: g.at }, "fp-rm-guide"))).join("") + (caught ? across(caught.a, caught.b, "fp-rm-guide") : "");
    /** Both faces of a wall, each to be taken hold of: `a` to `b` inside, `e0` to `e1` outside, with the cursor across the wall. */
    const faces = (a: Point, c: Point, e0: Point, e1: Point, data: string, opening = false) => {
      const [p, q] = [at(a), at(e0)];
      const cursor = opening ? "pointer" : resizeCursor((Math.atan2(-(q.x - p.x), q.y - p.y) * 180) / Math.PI);
      const reach = Math.max(4, Math.min(10, Math.hypot(q.x - p.x, q.y - p.y) * b.px));
      const face = (f: Point, g: Point, side: "out" | "in") => {
        const coords = `x1="${at(f).x.toFixed(2)}" y1="${at(f).y.toFixed(2)}" x2="${at(g).x.toFixed(2)}" y2="${at(g).y.toFixed(2)}"`;
        // Across an opening nothing is drawn, but it can still be taken hold of there, as the opening (useSheetOpenings).
        return `${opening ? "" : `<line class="fp-rm-edge-line" data-side="${side}" ${coords}/>`}<line class="fp-rm-edge" data-side="${side}" ${data} ${coords} stroke-width="${w(reach)}" style="cursor:${cursor}"/>`;
      };
      return face(a, c, "in") + face(e0, e1, "out");
    };
    const pulled = pull.current;
    /** The wall being cut for an opening not saved yet, on this sheet's own room. */
    const cutting = cut && cut.part === s.part.id && cut.room === 0 ? cut : null;
    /** The outer edge of wall `i`, at `thick`. */
    const edge = (room: Point[], i: number, thick: number): [Point, Point] | null => {
      const l = wallLine(room, i);
      return l && [onWall(l, 0, thick), onWall(l, l.long, thick)];
    };
    let html = "";
    /** Where the zoomed-in view looks, and the lines it shows. */
    let spot: { at: Point; lines: Point[][]; caught?: PictureLine | null } | null = null;
    if (draft) {
      const { points, hover } = draft;
      html += points.slice(1).map((p, i) => line(points[i]!, p, "fp-rm-line")).join("");
      if (hover && points.length) html += line(points[points.length - 1]!, hover, "fp-rm-line");
      // What it lands on lights up, from the first corner on (Aditya, 2026-12-26).
      if (hover) html += guides(draft.guides, draft.caught);
      // Each wall at the thickness the picture shows there, as soon as it is measured.
      html += points
        .slice(1)
        .map((b, i) => {
          const m = draft.walls[i];
          const l = m?.thick ? wallLine([points[i]!, b], 0) : null;
          if (!l || !m?.thick) return "";
          const off = m.across ? -m.thick : m.thick;
          const [e0, e1] = [onWall(l, 0, off), onWall(l, l.long, off)];
          const band = `<polygon class="fp-rm-band" points="${[points[i]!, b, e1, e0].map((p) => `${at(p).x.toFixed(2)},${at(p).y.toFixed(2)}`).join(" ")}"/>`;
          // Either face can be pulled without leaving the Wall tool (Aditya, 2026-12-25): the stroke ends, and the wall is pulled.
          return `<g class="fp-rm-w">${band}${faces(points[i]!, b, e0, e1, `data-draft-edge="${i}"`)}</g>`;
        })
        .join("");
      html += points.map((p, i) => knob(p, i, i === 0 && draft.closes)).join("");
      if (hover && !draft.closes) html += knob(hover, -1, false);
      if (hover) spot = { at: hover, lines: points.length ? [[points[points.length - 1]!, hover]] : [], caught: draft.caught };
    } else if (t?.now) {
      const pts = t.now;
      // Only the sides with a wall are drawn: not an open outline's way back, nor a gap.
      const sides = pts.length < 3 ? [[pts[0]!, pts[1]!] as [Point, Point]] : pts.map((p, i) => [p, pts[(i + 1) % pts.length]!] as [Point, Point]).filter((_, i) => !noWall(s.plan, i));
      html += sides.map(([p, q]) => line(p, q, "fp-rm-line")).join("") + guides(t.guides, t.caught);
      html += pts.map((p, i) => knob(p, i, t.group.includes(i))).join("");
      spot = { at: pts[t.i]!, lines: sides, caught: t.caught };
    } else if (pulled && pulled.part === s.part.id) {
      const thick = pulled.now ?? pulled.was;
      const room = pulled.room ?? s.plan.room;
      const e = edge(room, pulled.wall, thick);
      const l = wallLine(room, pulled.wall);
      if (e && l) {
        const [a, b] = [room[pulled.wall]!, room[(pulled.wall + 1) % room.length]!];
        const held = pulled.side === "out" ? e : [a, b];
        html += `<polygon class="fp-rm-wall on" points="${[a, b, e[1], e[0]].map((p) => `${at(p).x.toFixed(2)},${at(p).y.toFixed(2)}`).join(" ")}"/>` + line(held[0]!, held[1]!, "fp-rm-guide");
        // Held at another wall's thickness: a guide runs along the held face, and along that wall's (Aditya, 2026-12-25).
        const m = pulled.match !== undefined ? edge(room, pulled.match, thick) : null;
        if (m) html += across(held[0]!, held[1]!, "fp-rm-guide") + across(m[0], m[1], "fp-rm-guide");
        spot = { at: onWall(l, pulled.along, pulled.side === "out" ? thick : 0), lines: [e, [a, b]] };
      }
    }
    // Once a stroke has ended, each wall can be picked and either face taken hold of, with the Select or the Wall tool (Aditya, 2026-12-25).
    if (!draft?.points.length && !t?.now && !pulled && (corners || (tool === "room" && held === s.part.id)) && ownRoom(s)) {
      // Each wall can be picked, and its outer edge taken hold of, to pull the wall to its thickness.
      // The openings cut the wall (Aditya, 2026-12-25): each wall is in pieces, between its doors, windows and gaps, and the one being placed or moved.
      const found = openingsOnWalls(s.plan);
      html += s.plan.room
        .map((_, i) => {
          const l = wallLine(s.plan.room, i);
          if (!l) return "";
          // A gap cut out of a wall is a side with no wall: a dashed strip, as wide as the wall before it, that a click picks.
          if (noWall(s.plan, i)) {
            if (!isGap(s.plan, i)) return "";
            const thick = wallThick(s.plan, (i + s.plan.room.length - 1) % s.plan.room.length);
            const [a, b, e0, e1] = [onWall(l, 0), onWall(l, l.long), onWall(l, 0, thick), onWall(l, l.long, thick)];
            return `<polygon class="fp-rm-wall fp-rm-gap${wallOn?.wall === i ? " on" : ""}" data-wall="${i}" data-band="1" points="${[a, b, e1, e0].map((v) => `${at(v).x.toFixed(2)},${at(v).y.toFixed(2)}`).join(" ")}"/>`;
          }
          const thick = wallThick(s.plan, i);
          const gaps = [...found.filter((o) => o.wall === i).map((o) => [alongWall(l, o.from), alongWall(l, o.to)]), ...(cutting?.wall === i ? [[alongWall(l, cutting.from), alongWall(l, cutting.to)]] : [])]
            .map(([p, q]) => [Math.min(p!, q!), Math.max(p!, q!)] as [number, number])
            .sort((p, q) => p[0] - q[0]);
          const pieces: [number, number][] = [];
          let from = 0;
          for (const [p, q] of gaps) {
            if (p > from) pieces.push([from, p]);
            from = Math.max(from, q);
          }
          if (l.long > from) pieces.push([from, l.long]);
          return (
            pieces
              .map(([p, q]) => {
                const [a, b, e0, e1] = [onWall(l, p), onWall(l, q), onWall(l, p, thick), onWall(l, q, thick)];
                const band = `<polygon class="fp-rm-wall${wallOn?.wall === i ? " on" : ""}" data-wall="${i}" data-band="1" points="${[a, b, e1, e0].map((v) => `${at(v).x.toFixed(2)},${at(v).y.toFixed(2)}`).join(" ")}"/>`;
                // Either face is pulled straight across the wall: the pointer says which way, on the sheet as it is turned.
                return `<g class="fp-rm-w">${band}${faces(a, b, e0, e1, `data-wall="${i}"`)}</g>`;
              })
              .join("") + gaps.map(([p, q]) => `<g class="fp-rm-w">${faces(onWall(l, p), onWall(l, q), onWall(l, p, thick), onWall(l, q, thick), `data-wall="${i}"`, true)}</g>`).join("")
          );
        })
        .join("");
    if (corners) html += s.plan.room.map((p, i) => knob(p, i, corners.corners.includes(i))).join("");
  }
    // The sheet's own hatch and lines open up where the cut is being made, so the picture shows through before the opening is saved.
    if (cutting) {
      const l = wallLine(s.plan.room, cutting.wall);
      if (l) {
        const thick = wallThick(s.plan, cutting.wall);
        const hole = [cutting.from, cutting.to, onWall({ ...l, p: cutting.to }, 0, thick), onWall({ ...l, p: cutting.from }, 0, thick)].map((v) => `${at(v).x.toFixed(2)},${at(v).y.toFixed(2)}`).join(" ");
        svg.ownerDocument.querySelectorAll<SVGGraphicsElement>(`.page[data-block="${s.part.id}"] .fp-clean, .page[data-block="${s.part.id}"] .fp-walls`).forEach((g, k) => {
          const own = g.ownerSVGElement;
          if (!own) return;
          const id = `fp-cut-${s.part.id}-${k}`;
          const box = own.viewBox.baseVal;
          own.insertAdjacentHTML("afterbegin", `<defs class="fp-cut-mask"><mask id="${id}" maskUnits="userSpaceOnUse" x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}"><rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="white"/><polygon points="${hole}" fill="black"/></mask></defs>`);
          g.setAttribute("mask", `url(#${id})`);
          g.setAttribute("data-cut-masked", "1");
        });
      }
    }
    if (html) {
      const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("class", "fp-room-tools");
      g.innerHTML = html;
      svg.append(g);
      // A picked door's or window's handles (useSheetOpenings) stay on top, so its ends can be taken hold of (Aditya, 2026-12-25).
      svg.querySelectorAll(".fp-op-tools").forEach((o) => svg.append(o));
    }
    if (!spot && peek && peek.part === s.part.id) spot = { at: peek.at, lines: peek.lines };
    if (!spot && over.current && over.current.part === s.part.id) spot = over.current;
    if (spot) lens(s, b, spot.at, spot.lines, spot.caught);
  };
  /** The picture seen closer, beside the pointer, where a corner or a wall's edge is put (Aditya, 2026-12-25). In the window's pixels; the sheet may be zoomed, so what is laid out is divided by that. */
  const lens = (s: Sheet, b: { left: number; top: number; px: number }, spotAt: Point, shown: Point[][], caught?: PictureLine | null) => {
    const d = frame.current?.contentDocument;
    const page = pageSeen(s);
    if (!d || !page) return;
    const win = (p: Point) => {
      const q = planToPaper(s.plan, s.frame, p);
      return { x: b.left + q.x * b.px, y: b.top + q.y * b.px };
    };
    const at = win(spotAt);
    const z = Number(d.documentElement.style.zoom) || 1;
    const room = { w: d.defaultView?.innerWidth ?? 0, h: d.defaultView?.innerHeight ?? 0 };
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
    // Its lines are as thick at any zoom.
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
      `<svg style="stroke-width:${px(1.5)}" width="${px(LENS_WIDE)}" height="${px(LENS_WIDE)}" viewBox="${at.x - half} ${at.y - half} ${2 * half} ${2 * half}">${caught ? `<polyline class="fp-lens-line caught" style="stroke-width:${px(3)}" points="${path([caught.a, caught.b])}"/>` : ""}${shown.map((pts) => `<polyline class="fp-lens-line" points="${path(pts)}"/>`).join("")}<path class="fp-lens-line" d="M${at.x - 3} ${at.y}h6M${at.x} ${at.y - 3}v6"/></svg>`,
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
    else if ((e.key === "Delete" || e.key === "Backspace") && wallOn && noWall(sheetOf(wallOn.part)?.plan ?? {}, wallOn.wall)) joinGap();
    else if (ARROWS[e.key] && corners?.corners.length && !e.metaKey && !e.ctrlKey && !e.altKey) nudge(ARROWS[e.key]!, e.shiftKey);
    else return false;
    e.preventDefault();
    return true;
  };
  /** The room with wall `i`'s inner face moved `by` out of the room: its corners slide along the walls beside it, or straight across where there is none. */
  const innerFaceMoved = (plan: Pick<FloorPlan, "room" | "walls">, i: number, by: number): Point[] => {
    const { room } = plan;
    const l = wallLine(room, i);
    if (!l) return [...room];
    const moved = { p: onWall(l, 0, by), u: l.u };
    const n = room.length;
    const meet = (k: number): Point | null => {
      // Where the moved line meets the wall before (`k` = i) or after (`k` = i + 1) the corner. With no wall there (an open end, a gap), the corner goes straight across.
      const j = k === i ? (i - 1 + n) % n : (i + 1) % n;
      if (noWall(plan, j)) return null;
      const m = wallLine(room, j);
      if (!m) return null;
      const cross = moved.u.x * m.u.y - moved.u.y * m.u.x;
      if (Math.abs(cross) < 1e-6) return null;
      const t = ((m.p.x - moved.p.x) * m.u.y - (m.p.y - moved.p.y) * m.u.x) / cross;
      return { x: moved.p.x + moved.u.x * t, y: moved.p.y + moved.u.y * t };
    };
    return room.map((c, k) => (k === i || k === (i + 1) % n ? (meet(k) ?? { x: c.x + l.out.x * by, y: c.y + l.out.y * by }) : c));
  };
  /** Another wall's thickness within reach of `thick`, for the pulled wall `wall` to hold at (Aditya, 2026-12-25: the guides show when the widths line up). */
  const sameThick = (plan: FloorPlan, wall: number, thick: number, px: number): { wall: number; thick: number } | null => {
    const others = plan.room.map((_, j) => ({ wall: j, thick: wallThick(plan, j) })).filter((o) => o.wall !== wall && !noWall(plan, o.wall) && Math.abs(o.thick - thick) * px <= CATCH_PX);
    return others.sort((a, b) => Math.abs(a.thick - thick) - Math.abs(b.thick - thick))[0] ?? null;
  };
  /** A gap's end dragged stays on the line of its wall (Aditya, 2026-12-25): `point` moved onto it. Any other corner goes where it is dragged. */
  const alongGap = (plan: FloorPlan, room: readonly Point[], i: number, point: Point): Point => {
    const n = room.length;
    const before = (i + n - 1) % n;
    // The wall this end belongs to: the one before the gap for its start, the one after for its end.
    const wall = isGap(plan, i) ? before : isGap(plan, before) ? i : null;
    const l = wall === null ? null : wallLine(room, wall);
    if (!l) return point;
    return onWall(l, (point.x - l.p.x) * l.u.x + (point.y - l.p.y) * l.u.y);
  };
  /** The picked gap closed up: the walls either side of it become one again (Aditya, 2026-12-25). */
  const joinGap = () => {
    const s = wallOn && sheetOf(wallOn.part);
    const joined = s && joinWalls(s.plan, wallOn.wall);
    if (!s || !joined) return;
    setPickedWall(null);
    onChange(wallOn.part, { ...s.plan, room: joined.room, walls: joined.walls });
  };
  /** Whether a door, window or gap of wall `wall` lies under `p`: a press there picks it, not the wall (Aditya, 2026-12-25). */
  const openingUnder = (s: Sheet, wall: number, p: Point): boolean => {
    const l = wallLine(s.plan.room, wall);
    if (!l) return false;
    const [along, tol] = [alongWall(l, p), 2 / pxOf(s)];
    return openingsOnWalls(s.plan).some((o) => {
      if (o.wall !== wall) return false;
      const [f, t] = [alongWall(l, o.from), alongWall(l, o.to)];
      return along >= Math.min(f, t) - tol && along <= Math.max(f, t) + tol;
    });
  };
  /** A wall's face of the picked drawing under the pointer is taken hold of, to pull the wall to its thickness. */
  const grabEdge = (e: PointerEvent, t: Element): boolean => {
    const w = t.closest<SVGLineElement>(".fp-rm-edge[data-wall]");
    const wallAt = Number(w?.dataset.wall);
    const wallPart = partOf(e);
    const ws = w && wallPart && wallPart === held && wallAt >= 0 ? sheetOf(wallPart) : null;
    const l = ws && wallLine(ws.plan.room, wallAt);
    const held0 = ws && spotAt(ws, e);
    if (!w || !ws || !l || !held0 || !w.closest(".fp-room-tools") || openingUnder(ws, wallAt, held0)) return false;
    e.preventDefault();
    t.ownerDocument.defaultView?.focus();
    svgOf(wallPart!)?.setPointerCapture(e.pointerId);
    pull.current = { part: wallPart!, wall: wallAt, side: w.dataset.side === "in" ? "in" : "out", was: wallThick(ws.plan, wallAt), along: (held0.x - l.p.x) * l.u.x + (held0.y - l.p.y) * l.u.y };
    behindOf(ws);
    pageSeen(ws);
    paint.current();
    return true;
  };
  const act = useRef({ down: (_: PointerEvent) => {}, move: (_: PointerEvent) => {}, up: (_: PointerEvent | null) => {}, onKey });
  act.current = {
    down: (e) => {
      if (e.button !== 0 || !canEdit) return;
      const t = e.target as Element;
      if (held && !busy && TRACE_TOOLS.has(tool) && outside(e)) {
        // On its own sheet the press does nothing more. Anywhere else it goes on to pick what is there.
        if (partOf(e) === held) (e.preventDefault(), e.stopImmediatePropagation());
        return onLeave();
      }
      if (tool === "room" || tool === "auto") {
        const s = sheetUnder(e);
        // The tools draw on the picture being traced; a press elsewhere picks that sheet as usual.
        if (!s || s.part.id !== held) return;
        e.preventDefault();
        // The keys that follow, Esc and Enter, are for the sheet.
        t.ownerDocument.defaultView?.focus();
        if (tool === "auto") return void (busy || autoDraw(s.part.id));
        const p = spotAt(s, e);
        if (!p) return;
        // An outer edge under the pointer is pulled, without leaving the Wall tool (Aditya, 2026-12-25).
        const de = t.closest<SVGLineElement>("[data-draft-edge]");
        const di = Number(de?.dataset.draftEdge);
        const dm = de && draft?.part === s.part.id ? draft.walls[di] : null;
        if (de && dm?.thick && draft) {
          const l = wallLine([draft.points[di]!, draft.points[di + 1]!], 0);
          if (!l) return;
          finish(false);
          svgOf(s.part.id)?.setPointerCapture(e.pointerId);
          pull.current = { part: s.part.id, wall: di, side: de.dataset.side === "in" ? "in" : "out", was: dm.thick, along: (p.x - l.p.x) * l.u.x + (p.y - l.p.y) * l.u.y };
          behindOf(s);
          pageSeen(s);
          return;
        }
        if (!draft?.points.length && grabEdge(e, t)) return;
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
      const bandS = band && bandPart === held ? sheetOf(bandPart) : null;
      const bandP = bandS && spotAt(bandS, e);
      if (band && bandS && bandP && openingUnder(bandS, Number(band.dataset.wall), bandP)) return;
      if (band && bandPart === held && band.closest(".fp-room-tools")) {
        e.preventDefault();
        t.ownerDocument.defaultView?.focus();
        setPickedWall({ part: bandPart, wall: Number(band.dataset.wall) });
        return;
      }
      if (wallOn && !t.closest("[data-wall], [data-corner]")) setPickedWall(null);
      if (grabEdge(e, t)) return;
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
      // The zoomed-in view shows over a wall face as soon as the pointer is on it.
      const face = (e.target as Element).closest?.<SVGLineElement>(".fp-rm-edge");
      const fs = face && partOf(e) === held ? sheetOf(held) : null;
      const fp = fs && spotAt(fs, e);
      let seen: typeof over.current = null;
      if (face && fs && fp) {
        const di = face.dataset.draftEdge;
        const wi = Number(di ?? face.dataset.wall);
        const pts = di !== undefined && draft?.part === fs.part.id ? [draft.points[wi]!, draft.points[wi + 1]!] : fs.plan.room;
        const thick = di !== undefined ? (draft?.walls[wi]?.thick ?? 0) * (draft?.walls[wi]?.across ? -1 : 1) : wallThick(fs.plan, wi);
        const l = pts[0] && pts[1] ? wallLine(pts, di !== undefined ? 0 : wi) : null;
        if (l) {
          const along = Math.min(l.long, Math.max(0, (fp.x - l.p.x) * l.u.x + (fp.y - l.p.y) * l.u.y));
          const off = face.dataset.side === "in" ? 0 : thick;
          seen = { part: fs.part.id, at: onWall(l, along, off), lines: [[onWall(l, 0), onWall(l, l.long)], [onWall(l, 0, thick), onWall(l, l.long, thick)]] };
        }
      }
      const was = over.current;
      over.current = seen;
      if ((was || seen) && !pull.current && !drag.current) paintLater();
      const t = drag.current;
      if (t) {
        const s = sheetOf(t.part);
        const p = s && spotAt(s, e);
        if (!s || !p) return;
        const px = pxOf(s);
        if (!t.now && Math.hypot(p.x - t.from.x, p.y - t.from.y) * px < HOLD_PX) return;
        const snap = isFree(e) ? { point: p, guides: [] } : movedCorner(t.was, t.i, p, SNAP_PX / px, null);
        const on = isFree(e) ? null : catchOn(s, p, t.group.length > 1 ? undefined : { from: otherEnds(s.plan, t.was, t.i) });
        const point = isFree(e) || t.group.length > 1 ? (on?.point ?? snap.point) : alongGap(s.plan, t.was, t.i, on?.point ?? snap.point);
        const d = { x: point.x - t.was[t.i]!.x, y: point.y - t.was[t.i]!.y };
        t.now = t.was.map((q, k) => (k === t.i ? point : t.group.includes(k) ? { x: q.x + d.x, y: q.y + d.y } : q));
        t.guides = isFree(e) ? [] : linedUp(t.was.filter((_, k) => k !== t.i && !t.group.includes(k)), point, px);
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
        if (pl.side === "in") {
          // The outer face stays; the inner face goes to the pointer, no nearer than the least thickness.
          const moved = Math.min(pl.was - LEAST_WALL_PX / px, (p.x - l.p.x) * l.out.x + (p.y - l.p.y) * l.out.y);
          if (pl.now === undefined && Math.abs(moved) * px < HOLD_PX) return;
          const same = isFree(e) ? null : sameThick(s.plan, pl.wall, pl.was - moved, px);
          pl.match = same?.wall;
          pl.now = same?.thick ?? pl.was - moved;
          pl.room = innerFaceMoved(s.plan, pl.wall, pl.was - pl.now);
          pl.along = Math.min(l.long, Math.max(0, (p.x - l.p.x) * l.u.x + (p.y - l.p.y) * l.u.y));
          return paint.current();
        }
        const raw = Math.max(LEAST_WALL_PX / px, (p.x - l.p.x) * l.out.x + (p.y - l.p.y) * l.out.y);
        if (pl.now === undefined && Math.abs(raw - pl.was) * px < HOLD_PX) return;
        // The back of the wall catches on the line the picture has there.
        const near = isFree(e) ? undefined : [...(behindOf(s)?.[pl.wall] ?? [])].sort((a, b) => Math.abs(a - raw) - Math.abs(b - raw))[0];
        // Another wall's thickness holds it too (Aditya, 2026-12-25), the nearer of the two.
        const same = isFree(e) ? null : sameThick(s.plan, pl.wall, raw, px);
        const line = near !== undefined && Math.abs(near - raw) * px <= CATCH_PX ? near : undefined;
        pl.match = same && (line === undefined || Math.abs(same.thick - raw) <= Math.abs(line - raw)) ? same.wall : undefined;
        // Where the two are the same line to the eye, the drawing's own says how thick, as it is exact.
        pl.now = pl.match !== undefined && (line === undefined || Math.abs(same!.thick - line) * px >= 1) ? same!.thick : (line ?? raw);
        pl.along = Math.min(l.long, Math.max(0, (p.x - l.p.x) * l.u.x + (p.y - l.p.y) * l.u.y));
        return paint.current();
      }
      if (tool !== "room") return;
      // Before the first corner, the pointer can go from sheet to sheet; the zoomed-in view follows it.
      const s = draft?.points.length ? sheetOf(draft.part) : sheetUnder(e);
      const p = s && spotAt(s, e);
      const onFace = !!(e.target as Element).closest?.(".fp-rm-edge");
      if (!s || !p || onFace) return draft?.hover && setDraft({ ...draft, hover: null, guides: [], caught: null, closes: false });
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
        if (s && pl.now !== undefined) onChange(pl.part, { ...s.plan, room: pl.room ?? s.plan.room, walls: s.plan.room.map((_, i) => (i === pl.wall ? pl.now! : (s.plan.walls?.[i] ?? null))) });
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
    /** Keeps the walls drawn so far, as an open outline, when the trace is done with one still in hand. */
    keep: () => finish(false),
    autoTrace,
    onKey,
    onDraw,
  };
}
