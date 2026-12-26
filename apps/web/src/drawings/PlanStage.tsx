import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { alongWall, areaOf, formatLength, gridStepMm, inOutline, onWall, roomMiddle, wallLine, type FloorPlan, type LengthUnit, type PlanOpening, type Point, type SnapGuide } from "@signal/core";
import { palette } from "@signal/tokens";
import { cleanRoom, planOutside, planPart, swing, wallShapes, wallThick, type PlanFrame } from "@signal/report";
import { resizeCursor } from "../ui/resizeCursor";
import { Lens } from "./Lens";
import { applyTyped, TYPED_LABELS, TypedBox, typeLength, type Draft, type Typed } from "../survey/typedLength";
import { useSketchView } from "../survey/viewPrefs";
import { Icon } from "../ui/Icon";
import { snapKeys, useSnapTaps } from "../ui/snapTaps";
import { ToolButton, Toolbar, ToolGroup, ToolSep } from "../ui/Toolbar";
import { besideLine } from "./besideLine";
import { CROP_SIDES, handleAt, isShown, pullCrop, type Crop, type CropSide } from "./crop";
import { OpeningMarks, wallBand, type PlanWalls } from "./OpeningTools";
import type { PictureLine, PlanFile, PlanPage } from "./planFile";
import { layerOutline, outlineOf } from "./planShapes";
import { INSIDE_MM } from "./OnSheet";
import { DOTS_MM } from "./useSheetTools";
import { DotGridSwitch } from "./SheetToolbar";
import { landing, straight } from "./cornerCatch";
import type { Catch } from "./lineCatch";
import { movedCorner, nextCorner, type CornerSnap, type PlanGrid } from "./roomSnap";
import type { Openings } from "./useOpenings";
import type { PlanLines } from "./usePlanLines";

/** What is being done to the page: its lines picked, its crop pulled, a length measured, the room outlined, or doors and windows marked. */
export type StageStep = "lines" | "crop" | "scale" | "room" | "openings";

export const distance = (p: readonly Point[]) => Math.hypot(p[1]!.x - p[0]!.x, p[1]!.y - p[0]!.y);

export const Waiting = ({ children }: { children: ReactNode }) => (
  <span className="fp-waiting" role="status">
    <span className="auth-spinner" aria-hidden="true" /> {children}
  </span>
);

// ── Pages ────────────────────────────────────────────────────────────────

const THUMB_PX = 480;

export function Pages({ file, picked, onPick }: { file: PlanFile; picked: number | null; onPick: (page: number) => void }) {
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  useEffect(() => {
    let on = true;
    // One after another, in the order they are listed.
    void (async () => {
      for (const { page } of file.pages) {
        const url = await file.thumbnail(page, THUMB_PX).catch(() => "");
        if (!on) return;
        setThumbs((t) => ({ ...t, [page]: url }));
      }
    })();
    return () => void (on = false);
  }, [file]);
  return (
    <div className="fp-pages">
      {file.pages.map(({ page, title }) => (
        <button key={page} type="button" className={`fp-page${page === picked ? " on" : ""}`} onClick={() => onPick(page)}>
          <span className="fp-thumb">{thumbs[page] && <img src={thumbs[page]} alt="" />}</span>
          <span className="ellipsis" title={title || undefined}>
            {title || `Page ${page}`}
          </span>
          {title && <span className="faint text-caption">Page {page}</span>}
        </button>
      ))}
    </div>
  );
}

// ── The page itself ──────────────────────────────────────────────────────

interface View {
  /** Screen pixels to a unit of the page, and where its corner is. */
  k: number;
  x: number;
  y: number;
}
/** Clear space around what is fitted, in screen pixels. */
const MARGIN = 32;
/** On the sheet, only what the crop's handles need. */
const CROP_MARGIN = 8;
const MAX_ZOOM = 40;
/** A press that moves less than this is a click. */
const CLICK_PX = 4;
/** How near a corner counts as on it. */
const NEAR_PX = 12;
/** Which way each arrow key moves things. */
const ARROWS: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };
/** How far from a thin line a press still picks it. */
const LINE_PX = 5;
/** Between a part of the drawing and what floats above it. */
const GAP = 8;
/** How wide the strip along the back of a wall is that it can be pulled by, and the thinnest it can be pulled to. */
const BACK_PX = 18;
const LEAST_WALL_PX = 2;
/** The thinnest a wall shows while tracing (Aditya, 2026-12-25), so doors and windows can be seen in it. The sheet has it as it is. */
const LEAST_SEEN_PX = 10;
/** A wall shorter than this on the screen has no room for how thick it is. */
const PILL_WALL_PX = 28;
/** How big the box is that its thickness is typed in. */
const PILL_BOX = { w: 120, h: 28 };
/** How near another corner's line a corner snaps to it, as on the sketch. */
const SNAP_PX = 6;
/** A corner being dropped lines up with the others from further off: nothing on the page shows yet where it belongs (Aditya, 2026-12-25). */
const DROP_PX = 10;
/** How near a wall a press is on it, and how near an edge the drawing shows it lands on that. */
const WALL_PX = 24;
const WALL_REACH_MM = 350;
const EDGE_PX = 10;
export function Stage({
  gone,
  lines,
  openings,
  walls,
  page,
  crop,
  step,
  unit,
  mmPerUnit,
  ends,
  shaping,
  cut,
  room,
  byHand,
  open,
  shape = room,
  looking,
  corners,
  onCorner,
  onNudge,
  onCrop,
  onEnds,
  onRoom,
  onClosed,
  onGoOn,
  onJoin,
  onInside,
  children,
  unscaled,
  marks,
  faded,
  traced,
  catches,
  kept,
  lifted,
  placed,
  offers,
  above,
  toolbar,
}: {
  /** Walls to point out, as the drawing has nothing there. */
  gone: readonly (boolean | undefined)[];
  lines: PlanLines;
  openings: Openings;
  walls: PlanWalls;
  page: PlanPage;
  crop: Crop;
  step: StageStep;
  unit: LengthUnit;
  mmPerUnit: number | null;
  ends: Point[];
  /** Outlining what to keep of the page, in place of the room. */
  shaping: boolean;
  /** The shape of a crop that isn't a rectangle. */
  cut?: Point[];
  room: Point[];
  /** Each press adds a corner to it. */
  byHand: boolean;
  /** While tracing: whether the outline is open, with no wall from its last corner back to its first. Its walls show from the first one on. */
  open?: boolean;
  /** The outline as its walls go by it, where that isn't the way it was drawn: a single wall can be on either side. */
  shape?: Point[];
  looking: boolean;
  /** The picked corners. */
  corners: number[];
  onCorner: (to: number[]) => void;
  /** The arrow keys move the picked corners by `d`, on the page; `repeat` while the key is held down. */
  onNudge?: (d: Point, repeat: boolean) => void;
  onCrop: (c: Crop) => void;
  onEnds: (p: Point[]) => void;
  onRoom: (p: Point[]) => void;
  onClosed: () => void;
  /** While the outline is open and not being drawn: a click on one of its open ends goes on drawing from there (Aditya, 2026-12-25). */
  onGoOn?: (end: "first" | "last") => void;
  /** While drawing: a click on corner `i` joins the last corner to it, and the corners before it are dropped. */
  onJoin?: (i: number) => void;
  onInside: (p: Point) => void;
  /** Asks how long the line between the two ends is, right beside it. */
  children: ReactNode;
  /** `mmPerUnit` is a guess: no lengths by it. */
  unscaled?: boolean;
  /** A finished outline, with its walls and what is in them: what a press on a door or window does, the lines `behind` each wall that its back catches on (for a single wall, then those on its other side), `onThick` for one that is pulled, `across` when that is to its other side, and `told` when the scale is, so that a wall can say how thick it is. */
  marks?: { mmPerUnit: number; pick: (opening: PlanOpening) => void; behind: number[][]; onThick: (wall: number, to: number, across: boolean) => void; told: boolean };
  /** Rigg is looking for the rooms: the drawing steps back meanwhile (Aditya, 2026-12-26). */
  faded?: boolean;
  /** The room as it was traced, to measure on: it is shown in place of the page. */
  traced?: FloorPlan;
  /** Measuring a line, its ends snap just as a room's corners do in Trace (Aditya, 2026-12-26), to this: null until it is read. */
  catches?: Catch | null;
  /** Show only what the sheet will: nothing outside the crop, and what is around the rooms as faded as it is there. */
  kept?: FloorPlan;
  /** Where the page is on the sheet, in millimeters of paper from the sheet's frame, and how many a page unit takes. It is worked on right there. */
  /** What is worked on, as outlines on the page: all else steps back behind a light gray (Aditya, 2026-12-26). */
  lifted?: Point[][];
  placed?: { x: number; y: number; perUnit: number; /** How wide the space in the frame is. */ width: number; /** How far the page is turned around its corner, in degrees clockwise. */ angle?: number };
  /** Rooms to pick from, on the "lines" step. */
  offers?: { rooms: Point[][]; picked: readonly number[]; /** Adds a room, or takes it out again. */ pick: (i: number) => void };
  /** Something to press right above a part of the drawing. */
  above?: { over: Point[]; children: ReactNode; /** A toolbar, which has a look of its own. */ bar?: boolean };
  /** Tools of its own, ahead of the ones to look around with. Null for no toolbar at all. */
  toolbar?: ReactNode;
}) {
  const outlining = step === "room" || shaping;
  const box = useRef<HTMLDivElement>(null);
  const [desk, setDesk] = useState<Element | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  // The room's corners snap as on the sketch, and "Snap to grid" is the sketch's own setting.
  const [prefs, setPrefs] = useSketchView();
  const [guides, setGuides] = useState<SnapGuide[]>([]);
  /** The drawing's line an end of the measured line is on. */
  const [caught, setCaught] = useState<PictureLine | null>(null);
  const measuring = step === "scale" && catches !== undefined;
  /** ⌘/Ctrl is held: the page shows instead of the trace, to measure something on it. */
  const [free, setFree] = useState(false);
  const [typed, setTyped] = useState<Typed | null>(null);
  const taps = useSnapTaps();
  useLayoutEffect(() => {
    const el = box.current!;
    setDesk(el.closest(".fp-desk"));
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize({ w: r.width, h: r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const tracing = !!traced;
  useEffect(() => {
    if (!tracing) return;
    const onKey = (e: KeyboardEvent) => setFree(e.metaKey || e.ctrlKey);
    const off = () => setFree(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", off);
    return () => (window.removeEventListener("keydown", onKey), window.removeEventListener("keyup", onKey), window.removeEventListener("blur", off), off());
  }, [tracing]);
  // The crop step shows the whole page; the rest, only what was kept.
  const cropNow = useRef(crop);
  cropNow.current = crop;
  const whole = step === "crop" || (step === "lines" && !kept);
  // A crop set elsewhere is looked at afresh; one being pulled here isn't.
  const at = kept && !whole ? [crop.x, crop.y, crop.width, crop.height].join() : "";
  const fitted = useCallback((): View | null => {
    if (!size.w || !size.h) return null;
    if (placed && !whole) {
      const px = size.w / placed.width;
      return { k: placed.perUnit * px, x: placed.x * px, y: placed.y * px };
    }
    const on = whole ? { x: 0, y: 0, width: page.width, height: page.height } : cropNow.current;
    // A plan on its sheet fills it, as it will be printed.
    const margin = kept ? (step === "crop" ? CROP_MARGIN : 0) : MARGIN;
    const k = Math.min((size.w - 2 * margin) / on.width, (size.h - 2 * margin) / on.height);
    return { k, x: (size.w - on.width * k) / 2 - on.x * k, y: (size.h - on.height * k) / 2 - on.y * k };
  }, [size, whole, at, !kept, page.width, page.height, placed?.x, placed?.y, placed?.perUnit, placed?.width]);
  useLayoutEffect(() => {
    const v = fitted();
    if (v) setView(v);
  }, [fitted]);

  /** The page is turned as its sheet has it, and level where all of it is shown. */
  const deg = placed && !whole ? (placed.angle ?? 0) : 0;
  /** Screen pixels for a millimeter of the sheet. */
  const paperPx = placed ? size.w / placed.width : 0;
  const viewNow = useRef(view);
  viewNow.current = view;
  const still = !!kept;
  const zoom = useCallback(
    (by: number, at?: Point) =>
      setView((v) => {
        const least = fitted()?.k;
        if (!v || !least) return v;
        const p = at ?? { x: size.w / 2, y: size.h / 2 };
        const k = Math.min(Math.max(v.k * by, least / 2), least * MAX_ZOOM);
        return { k, x: p.x - ((p.x - v.x) * k) / v.k, y: p.y - ((p.y - v.y) * k) / v.k };
      }),
    [fitted, size],
  );
  useEffect(() => {
    const el = box.current!;
    const onWheel = (e: WheelEvent) => {
      const fit = fitted()?.k;
      // Not zoomed in, there is nothing to pan to: the sheets scroll instead (OnSheet).
      if (still && !e.ctrlKey && !e.metaKey && fit && Math.abs(viewNow.current!.k / fit - 1) < 0.001) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY / 200), { x: e.clientX - r.left, y: e.clientY - r.top });
      else setView((v) => v && { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoom, fitted, still]);

  const toPage = (e: { clientX: number; clientY: number }): Point => {
    const r = box.current!.getBoundingClientRect();
    return swing({ x: (e.clientX - r.left - view!.x) / view!.k, y: (e.clientY - r.top - view!.y) / view!.k }, -deg);
  };
  const S = (p: Point) => {
    const v = swing(p, deg);
    return { x: v.x * view!.k + view!.x, y: v.y * view!.k + view!.y };
  };
  /** From the page's units, or `steps` of them, to the screen. */
  const onScreen = (steps = 1) => `translate(${view!.x} ${view!.y}) rotate(${deg}) scale(${view!.k / steps})`;
  /** Follow a press until it ends. `click` runs when it never went anywhere. */
  const follow = (e: ReactPointerEvent, move: (e: PointerEvent, from: Point) => void, click?: (p: Point) => void, end?: () => void) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const start = { x: e.clientX, y: e.clientY };
    const from = toPage(e);
    let moved = false;
    const onMove = (m: PointerEvent) => {
      if (!moved && Math.hypot(m.clientX - start.x, m.clientY - start.y) < CLICK_PX) return;
      moved = true;
      move(m, from);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (!moved) click?.(from);
      end?.();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };
  const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) * view!.k <= NEAR_PX;

  /** Seen closer: where a corner or the back of a wall is being put. `held` while it is dragged there. */
  const [lens, setLens] = useState<{ at: Point; held: boolean } | null>(null);

  // ── Snapping the room's corners ─────────────────────────────────────────
  /** The grid runs through the first corner, so walls along it get round lengths. */
  const grid: PlanGrid | null = outlining && view && mmPerUnit ? { step: gridStepMm(view.k / mmPerUnit) / mmPerUnit, origin: room[0] ?? crop } : null;
  type Keys = { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean };
  /** Show what a corner snapped to, and give the trackpad a tap when that is new. ⌘/Ctrl puts it anywhere. */
  const snapped = (e: Keys, raw: Point, by: (g: PlanGrid | null) => CornerSnap, prev?: Point): CornerSnap => {
    const free = e.metaKey || e.ctrlKey;
    const s = free ? { point: raw, guides: [], closes: false } : by(prefs.snapGrid ? grid : null);
    const squareOn = free || !prev || near(prev, s.point) ? [] : (["x", "y"] as const).filter((k) => s.point[k] === prev[k]);
    // A wall held level or plumb shows its line too, as the lined-up corners do.
    setGuides([...s.guides, ...squareOn.map((k): SnapGuide => ({ axis: k, at: prev![k], from: Math.min(prev![k === "x" ? "y" : "x"], s.point[k === "x" ? "y" : "x"]), to: Math.max(prev![k === "x" ? "y" : "x"], s.point[k === "x" ? "y" : "x"]) }))]);
    const square = squareOn.map((k) => `square-${k}`);
    taps.hold(s.closes ? ["close"] : [...square, ...snapKeys(s.guides, prefs.snapGrid && !free ? s.point : null)]);
    return s;
  };
  const next = (p: Point, e: Keys) => {
    const last = room[room.length - 1];
    // Shift holds the wall to 45° steps instead.
    if (last && e.shiftKey) return { point: straight(p, last), guides: [], closes: false };
    return snapped(e, p, (g) => nextCorner(room, p, DROP_PX / view!.k, NEAR_PX / view!.k, g), last);
  };
  /** Where an end of the measured line lands. Shift holds the line to 45° steps instead. */
  const endAt = (p: Point, e: Keys, from?: Point): Point => {
    if (!measuring) return from && e.shiftKey ? straight(p, from) : p;
    const on = landing(from ? [from] : [], p, view!.k, e, catches);
    setGuides(on.guides);
    setCaught(on.caught);
    setLens({ at: on.point, held: true });
    taps.hold(snapKeys(on.guides, null));
    return on.point;
  };
  /** Corner `i` follows the pointer and catches on the drawing; the rest of `group` moves along with it (Aditya, 2026-12-25). */
  const moveCorners = (points: Point[], i: number, group: number[]) => (m: PointerEvent) => {
    const at = toPage(m);
    const { point } = snapped(m, at, (g) => movedCorner(points, i, at, SNAP_PX / view!.k, g));
    setLens({ at: point, held: true });
    const d = { x: point.x - points[i]!.x, y: point.y - points[i]!.y };
    onRoom(points.map((q, k) => (k === i ? point : group.includes(k) ? { x: q.x + d.x, y: q.y + d.y } : q)));
  };
  const letGo = () => (setGuides([]), setCaught(null), setLens(null), taps.reset());
  /** Pull the back of a wall: it catches on the lines the drawing has there. ⌘/Ctrl puts it anywhere. */
  const [pulled, setPulled] = useState<number | null>(null);
  const pullBack = (i: number) => (e: ReactPointerEvent) => {
    const line = wallLine(shape, i);
    if (!marks || !line) return;
    const out = (p: Point) => (p.x - line.p.x) * line.out.x + (p.y - line.p.y) * line.out.y;
    const was = wallThick(seenWalls!, i);
    const lone = open && shape.length === 2;
    follow(
      e,
      (m, from) => {
        // Never out of view, where it could not be taken hold of again.
        const all = box.current!.getBoundingClientRect();
        const kept = (v: number, from: number, to: number) => Math.min(to - LEAST_WALL_PX, Math.max(from + LEAST_WALL_PX, v));
        const at = toPage({ clientX: kept(m.clientX, all.left, all.right), clientY: kept(m.clientY, all.top, all.bottom) });
        const by = was + out(at) - out(from);
        // A single wall can go over to the other side of its line.
        const across = !!lone && by < 0;
        const raw = Math.max(LEAST_WALL_PX / view!.k, across ? -by : by);
        const near = m.metaKey || m.ctrlKey ? undefined : [...(marks.behind[across ? 1 : i] ?? [])].sort((a, b) => Math.abs(a - raw) - Math.abs(b - raw))[0];
        const caught = near !== undefined && Math.abs(near - raw) * view!.k <= SNAP_PX;
        const to = caught ? near : raw;
        taps.hold(caught ? [`back-${near}`] : []);
        marks.onThick(i, to, across);
        setPulled(i);
        setLens({ at: onWall(line, alongWall(line, at), across ? -to : to), held: true });
      },
      (p) => byHand && addNext(p, { metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey }),
      () => (setPulled(null), letGo()),
    );
  };

  // Typed lengths, in millimeters like the sketch's.
  const mm = mmPerUnit ?? 1;
  const toMm = (p: Point): Point => ({ x: p.x * mm, y: p.y * mm });
  const wall: Draft | null = outlining && byHand && !looking && !!mmPerUnit && room.length > 0 && hover ? { kind: "polygon", points: room.map(toMm), cursor: toMm(hover) } : null;
  const typedWall = wall && typed ? applyTyped(wall, typed, unit) : null;
  const to: Point | null = typedWall ? { x: typedWall.cursor!.x / mm, y: typedWall.cursor!.y / mm } : hover;
  const addNext = (p: Point, keys: Keys) => {
    const s = next(p, keys);
    if (s.closes) onClosed();
    else onRoom([...room, s.point]);
    letGo();
  };
  const place = (p: Point) => {
    onRoom([...room, p]);
    setTyped(null);
    letGo();
  };
  if (typed && !(outlining && byHand && room.length)) setTyped(null);
  useEffect(() => {
    if (!outlining || !byHand || !room.length) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.("input, select")) return;
      const now = wall ? typeLength(typed, e, TYPED_LABELS.polygon.length) : undefined;
      // While tracing, Enter is Done, and the outline stays as open as it is.
      const enter = e.key === "Enter" && (typed ? to : open === undefined && room.length >= 3);
      if (now === undefined && !enter) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (now !== undefined) setTyped(now);
      else if (typed) place(to!);
      else (onClosed(), letGo());
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  /** The box being drawn around lines, in page units. */
  const [boxed, setBoxed] = useState<[Point, Point] | null>(null);
  const pickedPath = useMemo(() => (step === "lines" && lines.lines ? outlineOf(lines.lines, lines.picked) : ""), [step, lines.lines, lines.picked]);
  const aimedPath = useMemo(() => (step === "lines" && lines.lines ? outlineOf(lines.lines, lines.aimed) : ""), [step, lines.lines, lines.aimed]);
  /** Once a frame: a large drawing takes a while to look through. */
  const aiming = useRef(0);
  const soon = (look: () => void) => {
    cancelAnimationFrame(aiming.current);
    aiming.current = requestAnimationFrame(look);
  };
  /** What the sheet hides isn't there to be picked. */
  const seen = (p: Point) => !kept || whole || isShown(kept, crop, p);
  const inCrop = (p: Point) => (kept && !whole ? { x: Math.min(Math.max(p.x, crop.x), crop.x + crop.width), y: Math.min(Math.max(p.y, crop.y), crop.y + crop.height) } : p);
  const aim = (p: Point | null, alike = false) => soon(() => lines.aim(p && seen(p) ? p : null, LINE_PX / view!.k, alike));
  useEffect(() => () => cancelAnimationFrame(aiming.current), []);
  /** How far what is beyond the crop is covered over its edge, in pixels: only up to it, a line of what the sheet hides would show between the two. */
  const lap = kept && !whole ? 1 : 0;
  const lit = useMemo(() => (step === "lines" && lines.lines && lines.lit !== null ? layerOutline(lines.lines, lines.lit) : null), [step, lines.lines, lines.lit]);
  /** The smallest offered room around a point. */
  const roomAt = (p: Point) => {
    const all = (offers?.rooms ?? []).flatMap((r, i) => (inOutline(r, p) ? [{ i, area: areaOf(r) }] : []));
    return all.length ? all.reduce((a, b) => (b.area < a.area ? b : a)).i : null;
  };
  const middles = useMemo(() => (offers?.rooms ?? []).map(roomMiddle), [offers?.rooms]);
  const [hoverRoom, setHoverRoom] = useState<number | null>(null);
  /** The open end the pointer is near, to go on drawing from. */
  const [nearEnd, setNearEnd] = useState<number | null>(null);
  const openEnds = outlining && open && !byHand && !looking && room.length >= 2;
  const endNear = (p: Point): number | null => {
    if (!openEnds || !view) return null;
    const near = (i: number) => Math.hypot(room[i]!.x - p.x, room[i]!.y - p.y) * view.k <= NEAR_PX;
    return near(room.length - 1) ? room.length - 1 : near(0) ? 0 : null;
  };
  const press = (e: ReactPointerEvent) => {
    if (!view) return;
    if (step === "lines" && (lines.lines || offers)) {
      const [more, alike] = [e.shiftKey, e.altKey];
      let last: [Point, Point] | null = null;
      return follow(
        e,
        (m, from) => {
          const box: [Point, Point] = [inCrop(from), inCrop(toPage(m))];
          setBoxed((last = box));
          soon(() => lines.aimIn(...box));
        },
        (p) => {
          const i = alike ? null : roomAt(p);
          if (i !== null) offers!.pick(i);
          if (i === null && seen(p)) lines.pickAt(p, LINE_PX / view.k, { more, alike });
          else if (i !== null || !more) lines.letGo();
        },
        () => {
          cancelAnimationFrame(aiming.current);
          if (last) lines.pickIn(...last, more);
          setBoxed(null);
        },
      );
    }
    const was = view;
    const start = { x: e.clientX, y: e.clientY };
    const shift = e.shiftKey;
    const keys = { metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey };
    follow(
      e,
      (m) => setView({ ...was, x: was.x + m.clientX - start.x, y: was.y + m.clientY - start.y }),
      (p) => {
        if (step === "scale") {
          const from = ends.length === 1 ? ends[0] : undefined;
          const to = endAt(p, keys, from);
          letGo();
          // Back on the first end there is nothing to measure.
          if (!from) onEnds([to]);
          else if (Math.hypot(to.x - from.x, to.y - from.y) * view.k >= CLICK_PX) onEnds([from, to]);
        }
        else if (step === "openings" && walls.on) walls.pick(null);
        else if (step === "openings") openings.press(p, reach(), keys.metaKey || keys.ctrlKey);
        else if (outlining && walls.picked !== null) walls.pick(null);
        else if (outlining && !looking) {
          // A press beside a picked corner lets go of it, rather than starting on another room.
          if (corners.length) return onCorner([]);
          // The rooms Rigg drew are picked by a click inside, as on the whole page.
          const offered = offers ? roomAt(p) : null;
          if (offered !== null) offers!.pick(offered);
          else if (!byHand) onInside(p);
          else if (typedWall && to) place(to);
          else addNext(p, keys);
        }
      },
    );
  };
  /** The wall's own thickness counts as on it, however small it is drawn. */
  const reach = () => ({ wall: Math.max(WALL_PX / view!.k, WALL_REACH_MM / mm), edge: EDGE_PX / view!.k });
  /** The edge of an opening that is being pulled. */
  const [edge, setEdge] = useState<"from" | "to" | null>(null);
  const pullEdge = (end: "from" | "to") => (e: ReactPointerEvent) => follow(e, (m) => (setEdge(end), openings.pull(end, toPage(m), reach(), m.metaKey || m.ctrlKey)), undefined, () => setEdge(null));
  const resize = (side: CropSide) => (e: ReactPointerEvent) => {
    const was = crop;
    follow(e, (m, from) => {
      const p = toPage(m);
      onCrop(pullCrop(was, side, p.x - from.x, p.y - from.y, page));
    });
  };
  const dragEnd = (i: number) => (e: ReactPointerEvent) =>
    follow(e, (m) => onEnds(ends.map((p, k) => (k === i ? endAt(toPage(m), m, ends.length === 2 ? ends[1 - i] : undefined) : p))), undefined, letGo);
  const dragCorner = (i: number) => (e: ReactPointerEvent) => {
    // Dragging a picked corner takes the other picked ones along; another corner is picked alone.
    const picked = corners.includes(i);
    const move = moveCorners(room, i, picked ? corners : [i]);
    let began = false;
    follow(
      e,
      (m) => {
        if (!began && !picked) onCorner([i]);
        began = true;
        move(m);
      },
      () => {
        if (byHand && i === 0 && room.length >= 3) onClosed();
        // Joined to a corner further back: the loop closes there (Aditya, 2026-12-25).
        else if (byHand && onJoin && i > 0 && i < room.length - 1 && room.length - i >= 3) onJoin(i);
        else if (openEnds && onGoOn && (i === 0 || i === room.length - 1)) (setNearEnd(null), onGoOn(i === 0 ? "first" : "last"));
        // Shift adds a corner to the picked ones, or takes it out again.
        else if (e.shiftKey) onCorner(picked ? corners.filter((k) => k !== i) : [...corners, i]);
        else onCorner(picked && corners.length === 1 ? [] : [i]);
      },
      letGo,
    );
  };
  /** The arrow keys move the picked corners: 1 mm of the room, 10 with Shift; before the scale is set, 1 or 10 pixels. */
  useEffect(() => {
    if (!outlining || looking || !corners.length || !onNudge) return;
    const onKey = (e: KeyboardEvent) => {
      const d = ARROWS[e.key];
      if (!d || e.metaKey || e.ctrlKey || e.altKey || (e.target as Element).closest?.("input, select, [role='dialog']")) return;
      e.preventDefault();
      const by = e.shiftKey ? 10 : 1;
      const px = unscaled ? by : (by / mm) * view!.k;
      onNudge(swing({ x: (d.x * px) / view!.k, y: (d.y * px) / view!.k }, -deg), e.repeat);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  /** Press a wall to put a corner there, and pull it on from there. */
  const addCorner = (i: number) => (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    const [a, b] = [room[i]!, room[(i + 1) % room.length]!];
    const p = toPage(e);
    const l = { x: b.x - a.x, y: b.y - a.y };
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * l.x + (p.y - a.y) * l.y) / (l.x * l.x + l.y * l.y || 1)));
    const next = [...room.slice(0, i + 1), { x: a.x + t * l.x, y: a.y + t * l.y }, ...room.slice(i + 1)];
    onRoom(next);
    onCorner([i + 1]);
    follow(e, moveCorners(next, i + 1, [i + 1]), undefined, letGo);
  };

  /** What the sheet shows of the page, as it is on the screen. */
  const cropFrame = (c: Crop, k: number): PlanFrame => {
    const [mid, width, height] = [S({ x: c.x + c.width / 2, y: c.y + c.height / 2 }), c.width * k, c.height * k];
    return { x: mid.x - width / 2, y: mid.y - height / 2, width, height, perUnit: k, scaleLabel: "", ...(deg ? { angle: deg } : {}) };
  };
  /** Screen pixels to a millimeter of the sheet, and a frame in those: the trace is drawn with the sheet's own line widths. */
  const sheetPx = placed && view ? view.k / placed.perUnit : 1;
  const onPaper = (f: PlanFrame): PlanFrame => ({ ...f, x: f.x / sheetPx, y: f.y / sheetPx, width: f.width / sheetPx, height: f.height / sheetPx, perUnit: f.perUnit / sheetPx });
  const cropRing = (c: Crop, by: number): Point[] => [
    { x: c.x + by, y: c.y + by },
    { x: c.x + c.width - by, y: c.y + by },
    { x: c.x + c.width - by, y: c.y + c.height - by },
    { x: c.x + by, y: c.y + c.height - by },
  ];
  const drawing = (step === "scale" && ends.length === 1) || (outlining && byHand && room.length > 0);
  const path = (pts: Point[]) => pts.map((p) => `${S(p).x},${S(p).y}`).join(" ");
  /** The walls as they show while tracing: never so thin that what is in them can't be seen. The one that is pulled is as thick as it is. */
  const seenWalls = marks && view ? { mmPerUnit: marks.mmPerUnit, walls: shape.map((_, i) => { const t = wallThick({ walls: walls.all, mmPerUnit: marks.mmPerUnit }, i); return t && (i === pulled ? t : Math.max(t, LEAST_SEEN_PX / view.k)); }) } : null;
  const back = walls.picked !== null && mmPerUnit ? wallBand({ room, walls: walls.all, mmPerUnit }, walls.picked) : null;
  const outlined = outlining && (open === undefined ? room.length >= 3 && !byHand : room.length >= (open ? 2 : 3));
  /** Across the whole drawing area, so they show beyond the wall that lies on them, and turned with the page. */
  const cutOut = openings.drawing ? [...openings.placed, openings.drawing] : openings.placed;
  const shellOf = (all: (number | null)[]) => {
    const { face, back, fill } = wallShapes({ room: shape, walls: all, mmPerUnit: marks!.mmPerUnit }, cutOut, S, view!.k);
    return (
      <>
        <path className="fp-shell" fillRule="evenodd" d={fill} />
        <path className="fp-shell-back" d={back} />
        <path className="fp-shell-face" d={face} />
      </>
    );
  };
  const sideAt = (i: number) => open && i === room.length - 1;
  // Where the drawing is seen closer: what is being put or pulled, whatever that is.
  const spot = edge && openings.picked ? { at: openings.picked[edge], held: true } : marks && step === "openings" && openings.hover ? { at: openings.pointAt(openings.hover), held: true } : lens && (lens.held || (outlining && byHand) || (openEnds && nearEnd !== null)) ? lens : null;
  const guideLines = guides.map((l, i) => {
    const far = (size.w + size.h) / view!.k;
    const [a, b] = l.axis === "x" ? [S({ x: l.at, y: l.from - far }), S({ x: l.at, y: l.to + far })] : [S({ x: l.from - far, y: l.at }), S({ x: l.to + far, y: l.at })];
    return <line key={`g${i}`} className="sk-guide fp-guide" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
  });
  /** The drawing's line an end is on, run out across the stage as Trace shows it. */
  const caughtLine = (() => {
    if (!caught || !view) return null;
    const [a, b] = [S(caught.a), S(caught.b)];
    const far = (size.w + size.h) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
    return { x1: a.x - (b.x - a.x) * far, y1: a.y - (b.y - a.y) * far, x2: b.x + (b.x - a.x) * far, y2: b.y + (b.y - a.y) * far };
  })();
  /** A dot on every crossing. On a turned page the dots are turned with it, from a square large enough to still cover the stage. */
  const gridStyle = ({ step, origin }: PlanGrid): CSSProperties => {
    const by = step * view!.k;
    const o = S(origin);
    const dots = { backgroundSize: `${by}px ${by}px` };
    if (!deg) return { ...dots, backgroundPosition: `${o.x - by / 2}px ${o.y - by / 2}px` };
    const far = Math.ceil((size.w + size.h) / by) * by;
    // The crossing nearest to the middle of the stage.
    const v = swing({ x: size.w / 2 - o.x, y: size.h / 2 - o.y }, -deg);
    const mid = swing({ x: Math.round(v.x / by) * by, y: Math.round(v.y / by) * by }, deg);
    return { ...dots, inset: "auto", left: o.x + mid.x - far, top: o.y + mid.y - far, width: 2 * far, height: 2 * far, backgroundPosition: `${by / 2}px ${by / 2}px`, transform: `rotate(${deg}deg)` };
  };
  /** The same toolbar as the sketch and the flowmap have, at the bottom of the stage and not on the sheet. */
  const tools = (
    <Toolbar label="Floor plan tools" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      {toolbar}
      {!toolbar && step === "lines" && lines.lines && (
        <>
          <ToolGroup>
            <ToolButton on icon="select" title="Select" aria-label="Select" />
            <ToolButton title="Undo (⌘Z)" aria-label="Undo" disabled={!lines.undo} onClick={lines.undo}>
              <Icon name="undo" size="lg" />
            </ToolButton>
          </ToolGroup>
          <ToolSep />
        </>
      )}
      {(grid || kept) && (
        <>
          <ToolGroup>
            <DotGridSwitch />
            {grid && (
              <ToolButton on={prefs.snapGrid} title="Grid snap" aria-label="Snap to grid" onClick={() => setPrefs({ snapGrid: !prefs.snapGrid })}>
                <Icon name="magnet" size="lg" />
              </ToolButton>
            )}
          </ToolGroup>
          <ToolSep />
        </>
      )}
      <ToolGroup>
        <ToolButton title="Zoom out" aria-label="Zoom out" onClick={() => zoom(1 / 1.5)}>
          <Icon name="zoomOut" size="lg" />
        </ToolButton>
        <ToolButton title="Fit" aria-label="Zoom to fit" onClick={() => setView(fitted())}>
          <Icon name="fit" size="lg" />
        </ToolButton>
        <ToolButton title="Zoom in" aria-label="Zoom in" onClick={() => zoom(1.5)}>
          <Icon name="zoomIn" size="lg" />
        </ToolButton>
      </ToolGroup>
    </Toolbar>
  );
  return (
    <div
      ref={box}
      className={`fp-stage${step === "crop" && !shaping ? "" : step === "lines" ? (lines.lines || offers ? " pick" : "") : " aim"}${looking ? " busy" : ""}${faded ? " faded" : ""}`}
      onPointerDown={press}
      onDoubleClick={(e) => step === "lines" && !e.altKey && view && roomAt(toPage(e)) === null && seen(toPage(e)) && lines.pickAt(toPage(e), LINE_PX / view.k, { piece: true })}
      onPointerMove={(e) => {
        if (step === "openings" && walls.on) return;
        if (step === "openings" && view && !e.buttons) return openings.move((e.target as Element).closest(".fp-mark, .fp-corner") && !openings.first ? null : toPage(e), reach(), e.metaKey || e.ctrlKey);
        if (outlining && offers && view && !e.buttons) setHoverRoom(roomAt(toPage(e)));
        if (step === "lines" && view && !e.buttons) {
          const i = e.altKey ? null : roomAt(toPage(e));
          setHoverRoom(i);
          return aim(i === null ? toPage(e) : null, e.altKey);
        }
        if (measuring && view && !e.buttons && !ends.length) return setHover(endAt(toPage(e), e));
        if (outlining && byHand && !looking && view && !e.buttons) setLens((e.target as Element).closest(".fp-above") ? null : { at: next(toPage(e), e).point, held: false });
        if (openEnds && view && !e.buttons) {
          const end = endNear(toPage(e));
          setNearEnd(end);
          setLens(end === null ? null : { at: room[end]!, held: false });
        }
        if (!drawing || !view || e.buttons) return;
        setHover(outlining ? next(toPage(e), e).point : endAt(toPage(e), e, ends[0]));
      }}
      onPointerLeave={(e) => {
        if (step === "lines" && view) (aim(null), setHoverRoom(null));
        // A length being typed still needs its direction.
        if (typed || e.buttons) return;
        setHover(null);
        setLens(null);
        setNearEnd(null);
        setGuides([]);
        setCaught(null);
        if (step === "openings" && view) openings.move(null, reach(), false);
      }}
    >
      {view && (
        <>
          <img className="fp-image" hidden={!!traced && !free} src={page.url} alt="" draggable={false} style={{ left: view.x, top: view.y, width: page.width * view.k, height: page.height * view.k, ...(deg ? { transform: `rotate(${deg}deg)`, transformOrigin: "0 0" } : {}) }} />
          {grid && prefs.showGrid && <div className="fp-grid" style={gridStyle(grid)} />}
          <svg className="fp-over" width={size.w} height={size.h} aria-hidden="true">
            {/* As the sheet shows it: this veil is the sheet's own. */}
            {kept && !whole && (!traced || free) && <g dangerouslySetInnerHTML={{ __html: planOutside({ ...kept, clean: undefined }, cropFrame(crop, view.k)) }} />}
            {(step !== "lines" || kept) && <path
              className={kept && !whole ? "fp-outside gone" : "fp-outside"}
              fillRule="evenodd"
              d={`M-2 -2H${size.w + 2}V${size.h + 2}H-2z${cut ? `M${path(cut).replace(/ /g, "L")}z` : shaping ? `M0 0H${size.w}V${size.h}H0z` : `M${path(cropRing(crop, lap / view.k)).replace(/ /g, "L")}z`}`}
            />}
            {step === "lines" && lines.lines && (
              <>
                {lit && (
                  <>
                    {/* The rest steps back; the layer's words stay as they are, on a tint. */}
                    <mask id="fp-lit-words">
                      <rect width={size.w} height={size.h} fill="white" />
                      <path transform={onScreen(lines.lines.steps)} d={lit.words} fill="black" />
                    </mask>
                    <rect className="fp-outside" width={size.w} height={size.h} mask="url(#fp-lit-words)" />
                    <g className="fp-lit" transform={onScreen(lines.lines.steps)}>
                      <path className="fp-lit-words" d={lit.words} />
                      <path className="fp-picked" d={lit.lines} />
                    </g>
                  </>
                )}
                {aimedPath && <path className="fp-aimed" transform={onScreen(lines.lines.steps)} d={aimedPath} />}
                {pickedPath && <path className="fp-picked" transform={onScreen(lines.lines.steps)} d={pickedPath} />}
                {boxed && <polygon className="fp-box" points={path([boxed[0], { x: boxed[1].x, y: boxed[0].y }, boxed[1], { x: boxed[0].x, y: boxed[1].y }])} />}
              </>
            )}
            {(step === "lines" || step === "room") && offers?.rooms.map((r, i) => <polygon key={`o${i}`} className={`fp-offer${offers.picked.includes(i) ? " on" : i === hoverRoom ? " over" : ""}`} points={path(r)} />)}
            {step === "crop" && !shaping && (
              <>
                <rect className="fp-frame" x={S(crop).x} y={S(crop).y} width={crop.width * view.k} height={crop.height * view.k} />
                {CROP_SIDES.map((side) => {
                  const p = S(handleAt(side, crop));
                  const [w, h] = [crop.width * view.k, crop.height * view.k];
                  const flat = side === "n" || side === "s";
                  return (
                    <g key={side} className={`fp-handle ${side}`} onPointerDown={resize(side)}>
                      {side.length === 1 && <rect className="fp-hit" x={flat ? p.x - w / 2 : p.x - NEAR_PX / 2} y={flat ? p.y - NEAR_PX / 2 : p.y - h / 2} width={flat ? w : NEAR_PX} height={flat ? NEAR_PX : h} />}
                      {side.length === 2 && <rect className="fp-hit" x={p.x - NEAR_PX} y={p.y - NEAR_PX} width={2 * NEAR_PX} height={2 * NEAR_PX} />}
                      {side.length === 2 && <rect className="fp-knob" x={p.x - 5} y={p.y - 5} width={10} height={10} rx={2} />}
                    </g>
                  );
                })}
              </>
            )}
            {traced && (free ? <polygon className="fp-line" points={path(traced.room)} /> : <g transform={`scale(${sheetPx})`} dangerouslySetInnerHTML={{ __html: cleanRoom(traced, onPaper(cropFrame(planPart(traced), view.k))) }} />)}
            {measuring && guideLines}
            {measuring && caughtLine && <line className="sk-guide fp-guide" {...caughtLine} />}
            {/* The dot where an end of the measured line would land, for the second end as for the first (Aditya, 2026-12-25). */}
            {measuring && ends.length < 2 && hover && <g className="fp-corner" pointerEvents="none"><circle className="fp-knob" cx={S(hover).x} cy={S(hover).y} r={5} /></g>}
            {step === "scale" && ends.length > 0 && (
              <>
                <polyline className="fp-line" points={path(ends.length === 1 && hover ? [ends[0]!, hover] : ends)} />
                {ends.map((p, i) => (
                  <Knob key={i} at={S(p)} onPointerDown={dragEnd(i)} />
                ))}
              </>
            )}
            {step === "openings" && mmPerUnit && (
              <>
                {marks && <g className="fp-trace">{shellOf(seenWalls!.walls)}</g>}
                <OpeningMarks bare={!!marks} openings={openings} walls={seenWalls ? { ...walls, all: seenWalls.walls } : walls} room={shape} S={S} unitPx={view.k} mmPerUnit={mmPerUnit} unit={unscaled ? null : unit} onPick={(o, e) => !walls.on && !openings.first && follow(e, () => undefined, () => openings.pick(o.opening))} />
                {openings.picked && !openings.first && (["from", "to"] as const).map((end) => <Knob key={end} at={S(openings.picked![end])} onPointerDown={pullEdge(end)} />)}
              </>
            )}
            {outlining && room.length > 0 && (
              <>
                {outlined && marks && <g className="fp-trace">{shellOf(seenWalls!.walls)}</g>}
                {outlined && marks && shape.map((_, i) => {
                  const band = wallBand({ room: shape, ...seenWalls! }, i);
                  const line = wallLine(shape, i);
                  if (!band || !line || sideAt(i)) return null;
                  const [a, b] = [S(band[3]), S(band[2])];
                  const out = swing(line.out, deg);
                  // Mostly beyond the wall: on its other side, the face is there to be pressed.
                  const off = BACK_PX / 2 - 3;
                  return (
                    <g key={`b${i}`} className="fp-back" style={{ cursor: `${resizeCursor(out.x, out.y)}-resize` }} onPointerDown={pullBack(i)}>
                      <title>Drag to set how thick this wall is</title>
                      <line className="fp-wall-hit" x1={a.x + out.x * off} y1={a.y + out.y * off} x2={b.x + out.x * off} y2={b.y + out.y * off} strokeWidth={BACK_PX} />
                      <line className="fp-back-line" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
                    </g>
                  );
                })}
                {outlined && !byHand && <polygon className={`fp-room${marks ? " floor" : ""}`} points={path(room)} />}
                {(byHand || !outlined) && <polyline className="fp-line" points={path(!to ? room : outlined ? [room[room.length - 1]!, to] : [...room, to])} />}
                {guideLines}
                {!looking &&
                  room.map((p, i) => {
                    if ((open ?? !outlined) && i === room.length - 1) return null;
                    const [a, b] = [S(p), S(room[(i + 1) % room.length]!)];
                    // A small dot halfway shows that a wall can be pressed, where there is room for one.
                    const dot = Math.hypot(b.x - a.x, b.y - a.y) > 5 * NEAR_PX;
                    return (
                      <g key={`w${i}`} className="fp-wall" onPointerDown={addCorner(i)}>
                        <title>Press to add a corner</title>
                        {outlined && step === "room" && gone[i] && <line className="fp-wall-gone" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />}
                        <line className="fp-wall-hit" x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={NEAR_PX} />
                        {dot && <circle className="fp-wall-dot" cx={(a.x + b.x) / 2} cy={(a.y + b.y) / 2} r={3} />}
                      </g>
                    );
                  })}
                {step === "room" && marks && <OpeningMarks bare openings={openings} walls={{ ...walls, all: seenWalls!.walls }} room={shape} S={S} unitPx={view.k} mmPerUnit={marks.mmPerUnit} unit={null} onPick={(o, e) => follow(e, () => undefined, () => marks.pick(o.opening))} />}
                {room.map((p, i) => (
                  <Knob key={i} at={S(p)} on={corners.includes(i) || i === nearEnd} first={byHand && i === 0 && room.length >= 3} title={openEnds && (i === 0 || i === room.length - 1) ? "Click to go on drawing from here" : undefined} onPointerDown={dragCorner(i)} />
                ))}
                {typedWall && typed && to && <TypedBox draft={typedWall} typed={typed} v={{ scale: view.k / mm, tx: S(to).x - to.x * view.k, ty: S(to).y - to.y * view.k }} />}
                {mmPerUnit && <Lengths room={byHand && to ? [...room, to] : room} open={open ?? !outlined} S={S} text={(units) => formatLength(units * mmPerUnit, unit, { suffix: false })} />}
              </>
            )}
          </svg>
          {lifted && (
            <svg className="fp-behind" width={size.w} height={size.h} aria-hidden="true">
              <mask id="fp-lifted">
                <rect width={size.w} height={size.h} fill="white" />
                {lifted.map((ring, i) => (
                  <polygon key={i} points={path(ring)} fill="black" />
                ))}
              </mask>
              <rect width={size.w} height={size.h} fill={palette.neutral[100]} mask="url(#fp-lifted)" />
            </svg>
          )}
          {!grid && placed && prefs.showGrid && <div className="fp-grid paper" style={{ backgroundSize: `${DOTS_MM * paperPx}px ${DOTS_MM * paperPx}px`, backgroundPosition: `${-INSIDE_MM * paperPx}px ${-INSIDE_MM * paperPx}px` }} />}
          {step === "openings" && !marks && walls.picked !== null && mmPerUnit && back && (
            <LengthBox key={walls.picked} a={S(back[3])} b={S(back[2])} size={size}>
              {children}
            </LengthBox>
          )}
          {marks?.told && (outlined || step === "openings") && !spot?.held && shape.map((_, i) => !sideAt(i) && (
            <WallPill key={i} still={byHand} room={shape} wall={i} thick={wallThick({ walls: walls.all, mmPerUnit: marks.mmPerUnit }, i)} size={size} S={S} k={view.k} deg={deg} text={(t) => formatLength(t * marks.mmPerUnit, unit)} editing={walls.picked === i} onEdit={(on) => walls.pick(on ? i : null)}>
              {children}
            </WallPill>
          ))}
          {/* Beside the stage, as the toolbar is, so that it comes over that. */}
          {spot && box.current?.parentElement && createPortal(
            <Lens at={S(spot.at)} size={size} src={page.url} image={{ x: view.x, y: view.y, width: page.width * view.k, height: page.height * view.k, deg }}>
              {measuring && caught && <polyline className="fp-lens-line caught" points={path([caught.a, caught.b])} />}
              {measuring && ends.length > 0 && <polyline className="fp-lens-line" points={path(ends.length === 1 ? [ends[0]!, spot.at] : ends)} />}
              {marks ? shellOf(walls.all) : !byHand && <polygon className="fp-lens-line" points={path(room)} />}
              {byHand && !spot.held && room.length > 0 && <polyline className="fp-lens-line" points={path([room[room.length - 1]!, spot.at])} />}
              {(measuring || !lens || !lens.held || spot !== lens) && <path className="fp-lens-line" d={`M${S(spot.at).x - 3} ${S(spot.at).y}h6M${S(spot.at).x} ${S(spot.at).y - 3}v6`} />}
            </Lens>,
            box.current.parentElement,
          )}
          {step === "scale" && ends.length === 2 && (
            <LengthBox a={S(ends[0]!)} b={S(ends[1]!)} size={size}>
              {children}
            </LengthBox>
          )}
        </>
      )}
      {view && (step === "lines" || step === "room") && offers?.rooms.map((r, i) => <RoomButton key={i} wide={sideways(r, middles[i]!) * view.k > ROOM_BTN_PX} at={S(middles[i]!)} on={offers.picked.includes(i)} onHover={(on) => setHoverRoom(on ? i : null)} onClick={() => (lines.letGo(), offers.pick(i))} />)}
      {view && above && above.over.length > 0 && <Above over={above.over.map(S)} by={above.bar ? 6 * GAP : 2 * GAP} size={size} stage={above.bar ? box.current : null}>{above.children}</Above>}
      {desk && toolbar !== null && createPortal(tools, desk)}
      {looking && (
        <div className="fp-looking">
          <Waiting>Finding the walls</Waiting>
        </div>
      )}
    </div>
  );
}

const Knob = ({ at, first, on, title, onPointerDown }: { at: Point; first?: boolean; /** Picked. */ on?: boolean; title?: string; onPointerDown: (e: ReactPointerEvent) => void }) => (
  <g className={`fp-corner${first || on ? " first" : ""}`} onPointerDown={onPointerDown}>
    {title && <title>{title}</title>}
    <circle className="fp-hit" cx={at.x} cy={at.y} r={NEAR_PX} />
    <circle className="fp-knob" cx={at.x} cy={at.y} r={first || on ? 7 : 5} />
  </g>
);

/** How far it is from a point in a room to the nearest wall on its left or right. */
const sideways = (room: Point[], p: Point) =>
  Math.min(
    ...room.flatMap((a, i) => {
      const b = room[(i + 1) % room.length]!;
      return a.y > p.y !== b.y > p.y ? [Math.abs(a.x + ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) - p.x)] : [];
    }),
  );
/** Half of what "Use this room" takes on the screen. */
const ROOM_BTN_PX = 62;
/** In the middle of a room Rigg found: one press adds it, another takes it out again. A small room has the plus only. */
function RoomButton({ wide, at, on, onHover, onClick }: { wide: boolean; at: Point; on: boolean; onHover: (on: boolean) => void; onClick: () => void }) {
  const label = on ? "Added" : "Use this room";
  return (
    <button
      type="button"
      className={`btn fp-use${on ? " on" : ""}${wide ? "" : " small"}`}
      style={{ left: at.x, top: at.y }}
      aria-pressed={on}
      aria-label={wide ? undefined : label}
      title={on ? "Added. Click to take it out again" : "Use this room. Click others to add them"}
      onPointerDown={(e) => e.stopPropagation()}
      // Clicked, it doesn't keep the keyboard: Enter is Done, not this room once more.
      onMouseDown={(e) => e.preventDefault()}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerEnter={() => onHover(true)}
      onPointerLeave={() => onHover(false)}
      onClick={onClick}
    >
      <Icon name={on ? "check" : "plus"} size="sm" />
      {wide && label}
    </button>
  );
}

/**
 * Right above what it is about, or just inside its top when that is at the edge
 * of the sheet. A toolbar may go out over the sheet's edge, as far as the screen
 * has room: the walls under it have to be reached for their doors and windows.
 */
function Above({ over, by, size, stage, children }: { /** A toolbar's own, as the stage cuts off what is beyond it. */ stage?: Element | null; over: Point[]; /** How far above it: clear of what is written there. */ by: number; size: { w: number; h: number }; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  /** Room over the stage, up to the top of the desk. */
  const [out, setOut] = useState(0);
  useLayoutEffect(() => {
    const [w, h] = [el.current!.offsetWidth, el.current!.offsetHeight];
    if (w !== box.w || h !== box.h) setBox({ w, h });
  });
  useLayoutEffect(() => {
    const desk = stage?.closest(".fp-desk");
    setOut(stage && desk ? Math.max(0, stage.getBoundingClientRect().top - desk.getBoundingClientRect().top) : 0);
  }, [stage, size.w, size.h]);
  const [xs, ys] = [over.map((p) => p.x), over.map((p) => p.y)];
  const keep = (v: number, most: number, least = GAP) => Math.min(Math.max(v, least), Math.max(least, most - GAP));
  const top = Math.min(...ys) - box.h - by;
  const it = (
    <div ref={el} className={`fp-above${stage ? " bar" : ""}`} style={{ left: keep((Math.min(...xs) + Math.max(...xs) - box.w) / 2, size.w - box.w), top: keep(top, size.h - box.h, top >= GAP - out ? GAP - out : GAP) }} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      {children}
    </div>
  );
  return stage?.parentElement ? createPortal(it, stage.parentElement) : it;
}

/** How thick a wall is, in a small pill beyond its back (Aditya, 2026-12-25). Pressed, it opens into the box to type it in (`children`). */
function WallPill({ still: idle, room, wall, thick, size, S, k, deg, text, editing, onEdit, children }: { /** Not to be pressed: the outline is being drawn. */ still?: boolean; room: Point[]; wall: number; thick: number; size: { w: number; h: number }; S: (p: Point) => Point; k: number; deg: number; text: (units: number) => string; editing: boolean; onEdit: (on: boolean) => void; children: ReactNode }) {
  const line = wallLine(room, wall);
  if (!line || line.long * k < PILL_WALL_PX) return null;
  const label = text(thick);
  const out = swing(line.out, deg);
  // Clear of the wall whichever way it runs, and of its length, which is written along it.
  const off = Math.max(thick * k, 2 * GAP + 4) + GAP / 2 + (Math.abs(out.x) * (label.length * 7 + 2 * GAP) + Math.abs(out.y) * 18) / 2;
  const at = S(onWall(line, line.long / 2, off / k));
  // Whole in view: a box that reached past the edge would scroll the drawing when it is typed in.
  const [w, h] = editing ? [PILL_BOX.w, PILL_BOX.h] : [label.length * 7 + 2 * GAP, 18];
  const within = (v: number, long: number, room: number) => Math.min(room - long / 2 - 2, Math.max(long / 2 + 2, v));
  const style = { left: within(at.x, w, size.w), top: within(at.y, h, size.h) };
  const still = { onPointerDown: (e: ReactPointerEvent) => e.stopPropagation(), onDoubleClick: (e: { stopPropagation: () => void }) => e.stopPropagation() };
  if (!editing)
    return (
      <button type="button" className={`fp-pill${idle ? " idle" : ""}`} style={style} title="How thick this wall is. Click to type it" {...still} onClick={() => onEdit(true)}>
        {label}
      </button>
    );
  return (
    <div className="fp-pill-box" style={style} {...still} onBlur={() => onEdit(false)} onKeyDown={(e) => (e.key === "Enter" || e.key === "Escape") && onEdit(false)}>
      {children}
    </div>
  );
}

/** Beside the line it asks about: above it, or to its right or left, wherever there is room. */
function LengthBox({ a, b, size, children }: { a: Point; b: Point; size: { w: number; h: number }; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => setBox({ w: el.current!.offsetWidth, h: el.current!.offsetHeight }), []);
  const at = besideLine(a, b, box, size);
  return (
    <div ref={el} className="fp-measure" style={{ left: at.x, top: at.y }} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      {children}
    </div>
  );
}

/** Each wall's length, just outside it, where it is long enough to carry one. */
function Lengths({ room, open, S, text }: { room: Point[]; /** Still being drawn: nothing joins its last corner to its first. */ open: boolean; S: (p: Point) => Point; text: (units: number) => string }) {
  const area = room.reduce((sum, p, i) => sum + p.x * room[(i + 1) % room.length]!.y - room[(i + 1) % room.length]!.x * p.y, 0);
  return (
    <>
      {room.map((p, i) => {
        if (open && i === room.length - 1) return null;
        const q = room[(i + 1) % room.length]!;
        const [a, b] = [S(p), S(q)];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const label = text(Math.hypot(q.x - p.x, q.y - p.y));
        if (len < label.length * 9) return null;
        const out = (area > 0 ? 1 : -1) * 12;
        const [x, y] = [(a.x + b.x) / 2 + ((b.y - a.y) / len) * out, (a.y + b.y) / 2 - ((b.x - a.x) / len) * out];
        let turn = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
        if (turn > 90 || turn <= -90) turn += 180;
        return (
          <text key={i} className="fp-len" x={x} y={y} transform={`rotate(${turn} ${x} ${y})`}>
            {label}
          </text>
        );
      })}
    </>
  );
}
