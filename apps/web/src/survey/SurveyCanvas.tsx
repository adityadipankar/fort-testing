import {
  angleAt,
  areaKindLabel,
  type Area,
  type Fixture,
  updateArea,
  backgroundBounds,
  coverageGeometry,
  coverageOf,
  distance,
  edgeLength,
  fitAreaCorner,
  getObjectType,
  isClosedShape,
  moveFixture,
  moveFixtureSnapped,
  moveObject,
  moveShape,
  scaleShape,
  nearShapeOutline,
  normaliseRect,
  objectPosition,
  type Point,
  pointInShape,
  pointOnFixture,
  type RoomDesign,
  type Shape,
  shapeBounds,
  shapeEdges,
  type ShapeKind,
  shapeVertices,
  SKETCH_OBJECT_RADIUS_MM,
  sketchItemBox,
  formatRotation,
  formatTurn,
  normaliseDeg,
  rotateShape,
  setObjectRotation,
  shapePivot,
  snapRotation,
  sketchSnapTargets,
  snapBox,
  type SnapGuide,
  snapPolygonPoint,
  toScreen,
  toWorld,
  updateBackground,
  type Viewport,
  zoomAt,
} from "@signal/core";
import { space } from "@signal/tokens";
import { AREA_DASH, AREA_HATCH, AREA_STROKE } from "../ui/areaStyle";
import { clampObjectStroke } from "../ui/objectStroke";
import { dragHasFiles, imageFiles } from "../ui/canvasImages";
import { alongAxis, deleteSketchItems, dragRectCorner, duplicateSketchItem, duplicateSketchItems, moveSketchItems, sketchItemsBox, sketchItemsInBox, evenDraw, evenScale, type SketchItem, deleteGuide, doorGaps, lengthFieldValue, setEdgeLength, setFixtureWidth, fixtureOpening, fixtureTransform, gridStepMm, resizeFixture, rulerTicks, setGuide, snapToGrid, type SketchGuide, type SnapBox, formatLength, parseLength, pointAtLength, rectCorner, type LengthUnit } from "@signal/core";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import { resizeCursor, vertexCursor, type ResizeCursor } from "../ui/resizeCursor";
import { anglePill, bearing, CORNER_HANDLE_R, HANDLE_DEG, menuPosition, OBJECT_HANDLE_GAP, polar, ROTATE_HANDLE_GAP, ROTATE_HANDLE_R, ROTATE_HIT_PX, selectionRing, shapeHandle } from "../ui/selectionStyle";
import { snapKeys, useSnapTaps } from "../ui/snapTaps";
import { useChipLength, useLengthUnit } from "./unit";

/**
 * The survey sketch canvas for the desktop: the same plan as the Rigg Survey
 * app (apps/mobile SketchCanvas), driven by a mouse instead of touches. Drag
 * empty space or scroll to pan, pinch or ⌘/Ctrl + scroll to zoom.
 */

export type SurveySelection = { kind: "object" | "shape" | "fixture" | "annotation" | "background"; id: string } | null;
/** "scale": picking two points on the floor plan to set its scale. */
export type SurveyTool = "select" | "hand" | "draw" | "place" | "scale";

export interface SurveyCanvasProps {
  /** Pictures on the sketch, drawn over the plan and under everything else; `frame` takes mm to screen px. */
  images?: (frame: Viewport, controls: Element | null) => React.ReactNode;
  /** Picture files dropped (or pasted) on the sketch: at a plan point in mm, with mm per screen px and the spot on screen (client px). */
  onDropImages?: (files: File[], at: Point, mmPerScreenPx: number, screen: Point) => void;
  design: RoomDesign;
  viewport: Viewport;
  onViewport: (v: Viewport) => void;
  tool: SurveyTool;
  drawTool: ShapeKind;
  selection: SurveySelection;
  onSelect: (s: SurveySelection) => void;
  /** Two or more things selected together (`selection` is null then). */
  multi: SketchItem[];
  onSelectMany: (items: SketchItem[]) => void;
  /** A finished edit (drag, vertex move). */
  onChange: (d: RoomDesign) => void;
  /** Copies dropped with ⌥/Alt held: the design with them in, the copies, and how far each is from its original (mm). */
  onDuplicate: (d: RoomDesign, copies: SketchItem[], by: Point) => void;
  onShapeDrawn: (shape: Shape) => void;
  /** A click while placing an object, fixture or note, or picking a scale point. */
  onPlace: (world: Point) => void;
  /** A measurement chip of the selected shape was clicked. */
  onEdgeClick: (shapeId: string, edgeIndex: number) => void;
  /** Where the pending note (not yet saved) sits. */
  pendingNote?: Point | null;
  newId: (prefix?: string) => string;
  onSize?: (size: { w: number; h: number }) => void;
  /** A link to the imported floor plan's image (sketch.background), once known. */
  planUrl?: string | null;
  /** The plan's link stopped working (it expired): ask for a fresh one. */
  onPlanError?: () => void;
  /** Draw speaker and camera coverage. */
  showCoverage?: boolean;
  /** Points picked so far with the scale tool. */
  scalePoints?: Point[];
  /** Points and moves land on the grid. */
  snapGrid?: boolean;
  /** Moves line up with other items' edges and centres, and with ruler guides. */
  snapObjects?: boolean;
  /** Show rulers along the top and left, and the guides dragged out of them. */
  rulers?: boolean;
  /** Buttons floating above the selected item, as in Rigg Survey. */
  menu?: React.ReactNode;
  /** Only looking: no rotate handle, since nothing can be changed. */
  viewOnly?: boolean;
  /** A wall ("shapeId:index") a door or window just snapped onto: it lights up briefly. `n` restarts the flash. */
  wallFlash?: { wall: string; n: number } | null;
  /** A dragged door or window snapped onto a new wall (the web's stand-in for Rigg Survey's haptic tick). */
  onWallSnap?: (wall: string) => void;
}

const CLICK_SLOP = 4;
/** Dragged things snap into line when an edge or centre comes within this many screen px. */
const SNAP_PX = 6;
const HIT = 14;
/** How near a wall a door must sit, in screen px, for the wall to break under it. */
const DOOR_ON_EDGE_PX = 8;
/** A dragged door or window this near a wall (screen px) snaps onto it and slides along it, as in Rigg Survey. */
export const WALL_SNAP_PX = 32;
/** How thick a door leaf is drawn, in screen px (a window is drawn 8 px deep). */
const DOOR_LEAF_PX = 4;
/** Half the wall thickness a door's or window's jambs cross, in screen px. */
const JAMB_PX = 4;
/** How thick the rulers are, in screen px. */
const RULER_PX = space[6];
/** How near (screen px) a ruler guide can be grabbed. */
const GUIDE_HIT_PX = 4;
/** How near a selected shape's box an edge or corner scale handle catches, in screen px. */
const SCALE_HIT_PX = 5;
/** How wide a dimension label's field is while typing in it, in screen px. */
const DIM_INPUT_W = space[12];
/** How wide an info marker's post-it note is, in screen px. */
const POSTIT_W = 200;
/** How far each way the axis runs while something is turned: past any screen. */
const AXIS_PX = 4000;

/** Object symbols have a real size on the plan (a 520 mm circle or square). */
const OBJECT_RADIUS_MM = SKETCH_OBJECT_RADIUS_MM;
export function objectRadiusPx(scale: number): number {
  return Math.max(3, OBJECT_RADIUS_MM * scale);
}

/** Where the pointer is and what's held: a pointer event, or a key pressed mid-drag. */
type PointerAt = Pick<React.PointerEvent, "clientX" | "clientY" | "altKey" | "shiftKey" | "metaKey" | "ctrlKey">;
type Mode = "none" | "pan" | "drag-item" | "drag-vertex" | "drag-fixture-end" | "drag-scale" | "drag-guide" | "draw" | "rotate" | "marquee";
/** A scale handle of the selected shape's box: which side it pulls (-1 left/top, 1 right/bottom, 0 that axis stays). */
type ScaleHandle = { shapeId: string; hx: -1 | 0 | 1; hy: -1 | 0 | 1 };
interface Gesture {
  mode: Mode;
  start: Point;
  last: Point;
  moved: boolean;
  startViewport: Viewport;
  item?: SurveySelection;
  /** Several selected things being dragged together. */
  items?: SketchItem[];
  vertex?: { shapeId: string; index: number };
  fixtureEnd?: { id: string; end: 0 | 1 };
  /** The wall a dragged door or window is on, so a new wall flashes once. */
  wall?: string | null;
  scale?: ScaleHandle;
  /** ⌥/Alt held while moving: the copy being dragged and how far. Its ids stay the same through the drag. */
  copy?: { items: SketchItem[]; by: Point } | null;
  copyIds?: string[];
  guide?: { id: string; axis: "x" | "y"; isNew: boolean };
  /** The object or outline being turned by its handle. */
  turn?: Turning;
  /** Pressed on the angle label: a click types the angle. */
  angle?: Turnable;
}

/** What has a rotate handle: an object, or a drawn outline. */
type Turnable = { kind: "object" | "shape"; id: string };
/** A turn in progress: the angle it is at, the one it started from, and (for an outline) the point it turns about on the plan and the handle's reach. */
type Turning = Turnable & { deg: number; from: number; pivot?: Point; reach?: number };

/**
 * Ruler guides as snap targets: a zero-size box on the guide's line, far off
 * along it so only that line can catch.
 */
function guideTargets(d: RoomDesign, shown: boolean | undefined): SnapBox[] {
  if (!shown) return [];
  return (d.sketch.guides ?? []).map((gd) => (gd.axis === "x" ? { x: gd.at, y: 1e9, w: 0, h: 0 } : { x: 1e9, y: gd.at, w: 0, h: 0 }));
}

function areaTagLabel(a: Area): string {
  const kind = areaKindLabel(a.kind);
  return (a.name.trim().toLowerCase() === kind.toLowerCase() || !a.name.trim() ? kind : a.name).toUpperCase();
}
/** The name tag above an area: a 16px icon and caption-size caps. */
const TAG_H = space[6] + space[1];
const areaTagWidth = (_d: RoomDesign, a: Area) => Math.round(areaTagLabel(a).length * 9) + space[6] + space[2];

const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Length labels are a fixed size on screen, so they read the same at every zoom. */
const CHIP_H = 18;
const chipWidth = (text: string) => text.length * 6.8 + 10;

/**
 * Where a length label goes: beside the middle of the edge. For a drawn
 * outline (`outside`) that is the side outside it, and far enough out that the
 * whole label clears the line, whichever way the edge runs (as in Rigg Survey).
 */
function chipPos(a: Point, b: Point, v: Viewport, outside?: { shape: Shape; text: string }): Point {
  const sa = toScreen(a, v);
  const sb = toScreen(b, v);
  const m = mid(sa, sb);
  const len = Math.max(1, distance(sa, sb));
  let nx = -(sb.y - sa.y) / len;
  let ny = -(sa.x - sb.x) / len;
  if (!outside) return { x: m.x + nx * 14, y: m.y + ny * 14 };
  if (isClosedShape(outside.shape) && pointInShape(toWorld({ x: m.x + nx * space[2], y: m.y + ny * space[2] }, v), outside.shape)) {
    nx = -nx;
    ny = -ny;
  }
  const off = Math.abs(nx) * (chipWidth(outside.text) / 2) + Math.abs(ny) * (CHIP_H / 2) + space[3];
  return { x: m.x + nx * off, y: m.y + ny * off };
}

function edgeChipText(shape: Shape, i: number, fmt: (mm: number) => string): string {
  const len = edgeLength(shape, i);
  return `${fmt(len.mm)}${len.measured ? "" : "~"}`;
}

/** A shape being drawn. `armed`: a line, box or circle started with a click, following the pointer until the next click. */
type Draft = { kind: ShapeKind; points: Point[]; /** Where a box drawn from its centre (⌥/Alt) started. */ anchor?: Point; cursor?: Point; closes?: boolean; armed?: boolean };
/** Lengths typed while drawing (CAD-style dynamic input): length/angle, width/height or radius. */
type Typed = { fields: string[]; active: number };

const TYPED_LABELS: Record<ShapeKind, string[]> = { polygon: ["Length", "Angle"], line: ["Length", "Angle"], rectangle: ["Width", "Height"], circle: ["Radius"] };

/** The draft with what was typed applied: the next point lands at the typed length (and angle), towards the pointer. */
function applyTyped(dr: Draft, typed: Typed | null, unit: LengthUnit): Draft {
  if (!typed) return dr;
  const len = (i: number) => {
    const v = typed.fields[i] ? parseLength(typed.fields[i]!, unit) : null;
    return v !== null && v > 0 ? v : null;
  };
  const deg = (i: number) => {
    const n = parseFloat((typed.fields[i] ?? "").replace(",", ".").replace("°", ""));
    return Number.isFinite(n) ? n : null;
  };
  if (dr.kind === "polygon") {
    const prev = dr.points[dr.points.length - 1];
    const L = len(0);
    if (!prev || !dr.cursor || L === null) return dr;
    return { ...dr, cursor: pointAtLength(prev, dr.cursor, L, deg(1)), closes: false };
  }
  const [a, b] = dr.points as [Point, Point];
  if (dr.kind === "rectangle") return { ...dr, points: [a, rectCorner(a, b, len(0), len(1))] };
  const L = len(0);
  if (L === null) return dr;
  return { ...dr, points: [a, pointAtLength(a, b, L, dr.kind === "line" ? deg(1) : null)] };
}

export function SurveyCanvas(p: SurveyCanvasProps) {
  const { design, viewport: v, selection } = p;
  const root = useRef<HTMLDivElement>(null);
  const g = useRef<Gesture | null>(null);
  const [live, setLive] = useState<RoomDesign | null>(null);
  const [liveViewport, setLiveViewport] = useState<Viewport | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [typed, setTyped] = useState<Typed | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  /** The area whose name is being edited on the canvas. */
  const [renaming, setRenaming] = useState<string | null>(null);
  /** A ruler guide being dragged out or moved. */
  const [liveGuide, setLiveGuide] = useState<SketchGuide | null>(null);
  /** Where the pointer is while a guide is dragged, and whether dropping there deletes it (over its ruler). */
  const [guideDrag, setGuideDrag] = useState<{ at: Point; deleting: boolean } | null>(null);
  /** The guide under the pointer, for hover feedback. */
  const [hoverGuide, setHoverGuide] = useState<SketchGuide | null>(null);
  /** A dimension being typed in place: an edge's measured length or a door's or window's width. */
  const [editingDim, setEditingDim] = useState<{ kind: "edge"; shapeId: string; index: number } | { kind: "fixture"; id: string } | { kind: "angle"; of: Turnable } | null>(null);
  /** The resize pointer to show: over a handle of the selected item, and all through dragging it. */
  const [resizing, setResizing] = useState<ResizeCursor | null>(null);
  /** ⌥/Alt is held while something is dragged: a copy is moving. */
  const [copying, setCopying] = useState(false);
  /** The object or outline being turned by its rotate handle. */
  const [turning, setTurning] = useState<Turning | null>(null);
  /** The pointer is over the rotate handle or the angle label. */
  const [overTurn, setOverTurn] = useState<"handle" | "label" | null>(null);
  /** The selection box being dragged out (screen px). */
  const [marquee, setMarquee] = useState<SnapBox | null>(null);
  /** The press now down is the canvas's own. */
  const pressed = useRef(false);
  const lastMove = useRef<Point>({ x: 0, y: 0 });
  /** Info markers whose note is open as a post-it beside them. */
  const [openNotes, setOpenNotes] = useState<ReadonlySet<string>>(new Set());
  const toggleNote = (id: string) =>
    setOpenNotes((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const unit = useLengthUnit();
  const fmtChip = useChipLength();
  if (!draft && typed) setTyped(null);
  const [hover, setHover] = useState<Point | null>(null);
  /** The topmost item under the pointer with the select tool, outlined like Figma's hover. */
  const [hoverItem, setHoverItem] = useState<SurveySelection>(null);
  // Alignment guides while dragging (mm on the plan).
  const [guides, setGuides] = useState<SnapGuide[]>([]);
  /** In the Mac app the trackpad taps as a drag or a drawn point snaps to something new. */
  const taps = useSnapTaps();

  const shown = live ?? design;
  const vp = liveViewport ?? v;
  const latest = useRef({ p, shown, vp, draft, live, liveViewport, typed, unit, liveGuide, fmtChip, turning });
  useLayoutEffect(() => {
    latest.current = { p, shown, vp, draft, live, liveViewport, typed, unit, liveGuide, fmtChip, turning };
  });

  // A polygon in progress or a half-drawn shape goes away when the tool changes.
  const [drawKey, setDrawKey] = useState(`${p.tool}:${p.drawTool}`);
  if (drawKey !== `${p.tool}:${p.drawTool}`) {
    setDrawKey(`${p.tool}:${p.drawTool}`);
    setDraft(null);
  }

  // While drawing, typing a number sets the next length (Tab: the angle, or the height); Enter places it, Esc clears it.
  // Otherwise Esc drops a polygon in progress and Enter closes it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const dr = latest.current.draft;
      if (!dr) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("input, textarea, select, [contenteditable]")) return;
      const ty = latest.current.typed;
      const ready = dr.kind === "polygon" ? dr.points.length > 0 : true;
      const n = TYPED_LABELS[dr.kind].length;
      const take = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
      if (ready && plain && e.key.length === 1 && (/[0-9.]/.test(e.key) || (ty && /[0-9.,'"/ a-z°-]/i.test(e.key)))) {
        take();
        setTyped((cur) => {
          const c = cur ?? { fields: Array(n).fill(""), active: 0 };
          const fields = [...c.fields];
          fields[c.active] = (fields[c.active] ?? "") + e.key;
          return { ...c, fields };
        });
        return;
      }
      if (ty) {
        if (e.key === "Backspace") {
          take();
          setTyped((cur) => {
            if (!cur) return cur;
            const fields = [...cur.fields];
            if (fields[cur.active]) fields[cur.active] = fields[cur.active]!.slice(0, -1);
            else if (cur.active > 0) return { ...cur, active: cur.active - 1 };
            return fields.every((f) => !f) ? null : { ...cur, fields };
          });
          return;
        }
        if (e.key === "Tab") {
          take();
          setTyped((cur) => (cur ? { ...cur, active: (cur.active + (e.shiftKey ? n - 1 : 1)) % n } : cur));
          return;
        }
        if (e.key === "Escape") {
          take();
          setTyped(null);
          return;
        }
        if (e.key === "Enter") {
          take();
          const eff = applyTyped(dr, ty, latest.current.unit);
          setTyped(null);
          if (dr.kind === "polygon") {
            if (eff.cursor) setDraft({ ...dr, points: [...dr.points, eff.cursor], cursor: eff.cursor, closes: false });
            return;
          }
          const [a, b] = eff.points as [Point, Point];
          g.current = null;
          setDraft(null);
          if (distance(a, b) > 0) {
            const points = dr.kind === "rectangle" ? normaliseRect(a, b) : [a, b];
            latest.current.p.onShapeDrawn({ id: latest.current.p.newId(), kind: dr.kind, points, closed: false, edgeLengthsMm: {} });
          }
          return;
        }
      }
      if (dr.kind !== "polygon") {
        if (e.key === "Escape") {
          take();
          g.current = null;
          setDraft(null);
        }
        return;
      }
      if (e.key === "Escape") {
        setDraft(null);
        e.stopPropagation();
      } else if (e.key === "Enter" && dr.points.length >= 3) {
        setDraft(null);
        latest.current.p.onShapeDrawn({ id: latest.current.p.newId(), kind: "polygon", points: dr.points, closed: true, edgeLengthsMm: {} });
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // Size reports, for fitting the plan to the stage.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const next = { w: el.clientWidth, h: el.clientHeight };
      setSize(next);
      latest.current.p.onSize?.(next);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Wheel: pan, or zoom with ctrl/⌘ (also trackpad pinch). Non-passive so the page doesn't scroll.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const cur = latest.current.p.viewport;
      if (e.ctrlKey || e.metaKey) latest.current.p.onViewport(zoomAt(cur, { x: e.clientX - r.left, y: e.clientY - r.top }, Math.exp(-e.deltaY * 0.01)));
      else latest.current.p.onViewport({ ...cur, tx: cur.tx - e.deltaX, ty: cur.ty - e.deltaY });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // A picture pasted (⌘V) on the sketch lands in the middle of the view.
  const [imageTop, setImageTop] = useState<SVGGElement | null>(null);
  const pasteRef = useRef<(files: File[]) => void>(() => {});
  pasteRef.current = (files) => {
    if (!p.onDropImages || !root.current) return;
    const r = root.current.getBoundingClientRect();
    p.onDropImages(files, toWorld({ x: r.width / 2, y: r.height / 2 }, vp), 1 / vp.scale, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
  };
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const files = imageFiles(e.clipboardData);
      if (!files.length || (e.target as HTMLElement | null)?.closest?.("input, textarea, [contenteditable=true]")) return;
      e.preventDefault();
      pasteRef.current(files);
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, []);

  const local = (e: { clientX: number; clientY: number }): Point => {
    const r = root.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  /** Topmost thing under a screen point, for the select tool. */
  const hitTest = (pt: Point): SurveySelection => {
    const { shown: d, vp: view } = latest.current;
    const near = (w: Point, r = HIT) => distance(toScreen(w, view), pt) <= r;
    const objectHit = Math.max(HIT, objectRadiusPx(view.scale) + 4);
    for (const o of [...d.objects].reverse())
      if (objectPosition(o) && near(objectPosition(o)!, objectHit)) return { kind: "object", id: o.id };
    // The whole door (leaf and swing) or window is clickable, not just its anchor point.
    for (const f of d.sketch.fixtures)
      if (near(f.position) || pointOnFixture(pt, toScreen(f.position, view), f.rotationDeg, f.kind, Math.max(14, (f.widthMm ?? 900) * view.scale), 6, f))
        return { kind: "fixture", id: f.id };
    for (const a of d.sketch.annotations) {
      if (near(a.position)) return { kind: "annotation", id: a.id };
      if (a.kind === "text") {
        const s = toScreen(a.position, view);
        if (pt.x >= s.x - 4 && pt.x <= s.x + a.text.length * 7 + 4 && pt.y >= s.y - 14 && pt.y <= s.y + 6) return { kind: "annotation", id: a.id };
      }
    }
    const w = toWorld(pt, view);
    const tol = 8 / view.scale;
    let best: { id: string; size: number } | null = null;
    for (const s of d.sketch.shapes) {
      if (!pointInShape(w, s) && !nearShapeOutline(w, s, tol)) continue;
      const b = shapeBounds(s);
      const size = (b.maxX - b.minX) * (b.maxY - b.minY);
      if (!best || size < best.size) best = { id: s.id, size };
    }
    if (best) return { kind: "shape", id: best.id };
    // An unlocked floor plan can be picked up anywhere on it; a locked one lets clicks through.
    const bg = d.sketch.background;
    if (bg && !bg.locked) {
      const b = backgroundBounds(bg);
      if (w.x >= b.minX && w.x <= b.maxX && w.y >= b.minY && w.y <= b.maxY) return { kind: "background", id: "plan" };
    }
    return null;
  };

  const selectedShape = (): Shape | undefined => {
    const sel = latest.current.p.selection;
    return sel?.kind === "shape" ? latest.current.shown.sketch.shapes.find((s) => s.id === sel.id) : undefined;
  };

  const vertexAt = (pt: Point): { shapeId: string; index: number } | undefined => {
    const s = selectedShape();
    if (!s) return;
    const pts = s.kind === "circle" ? [s.points[1]!] : shapeVertices(s);
    const i = pts.findIndex((w) => distance(toScreen(w, latest.current.vp), pt) <= 9);
    if (i < 0) return;
    return { shapeId: s.id, index: s.kind === "circle" ? 1 : i };
  };

  /**
   * A scale handle of the selected shape, as in Figma: a corner of its box
   * stretches both ways, an edge of the box one way.
   */
  const scaleHandleAt = (pt: Point): ScaleHandle | undefined => {
    const s = selectedShape();
    if (!s) return;
    const v = latest.current.vp;
    const b = shapeBounds(s);
    const lo = toScreen({ x: b.minX, y: b.minY }, v);
    const hi = toScreen({ x: b.maxX, y: b.maxY }, v);
    const nearX = (x: number) => Math.abs(pt.x - x) <= SCALE_HIT_PX;
    const nearY = (y: number) => Math.abs(pt.y - y) <= SCALE_HIT_PX;
    const inX = pt.x > lo.x - SCALE_HIT_PX && pt.x < hi.x + SCALE_HIT_PX;
    const inY = pt.y > lo.y - SCALE_HIT_PX && pt.y < hi.y + SCALE_HIT_PX;
    const hx = nearX(lo.x) ? -1 : nearX(hi.x) ? 1 : 0;
    const hy = nearY(lo.y) ? -1 : nearY(hi.y) ? 1 : 0;
    if ((hx && !inY) || (hy && !inX) || (!hx && !hy)) return;
    return { shapeId: s.id, hx, hy };
  };

  /** An end handle of the selected door or window, to resize it. */
  const fixtureEndAt = (pt: Point): { id: string; end: 0 | 1 } | undefined => {
    const sel = latest.current.p.selection;
    if (sel?.kind !== "fixture") return;
    const f = latest.current.shown.sketch.fixtures.find((x) => x.id === sel.id);
    if (!f) return;
    const end = fixtureOpening(f).findIndex((w) => distance(toScreen(w, latest.current.vp), pt) <= 9);
    return end < 0 ? undefined : { id: f.id, end: end as 0 | 1 };
  };

  const chipAt = (pt: Point): number | undefined => {
    const s = selectedShape();
    if (!s || s.kind === "circle") return;
    const i = shapeEdges(s).findIndex(([a, b], i) => distance(chipPos(a, b, latest.current.vp, { shape: s, text: edgeChipText(s, i, latest.current.fmtChip) }), pt) <= 12);
    return i >= 0 ? i : undefined;
  };

  /** What of the selected item's rotate handle is under a screen point: the handle, or the angle label beside it. */
  const turnAt = (pt: Point): { part: "handle" | "label"; of: Turnable } | undefined => {
    const { p: props, shown: d, vp: view } = latest.current;
    const h = props.viewOnly || props.tool !== "select" ? null : turnHandle(d, props.selection, view);
    if (!h) return;
    const r = anglePill(h.at, h.label);
    const slop = space[1];
    if (pt.x >= r.x - slop && pt.x <= r.x + r.w + slop && pt.y >= r.y - slop && pt.y <= r.y + r.h + slop) return { part: "label", of: h.of };
    return distance(h.at, pt) <= ROTATE_HIT_PX ? { part: "handle", of: h.of } : undefined;
  };

  /** The resize pointer for what pressing here would resize (the same order as onPointerDown). */
  const resizeCursorAt = (pt: Point): ResizeCursor | null => {
    const vx = vertexAt(pt);
    if (vx) return vertexCursor(selectedShape()!, vx.index);
    const fe = fixtureEndAt(pt);
    if (fe) {
      const [a, b] = fixtureOpening(latest.current.shown.sketch.fixtures.find((f) => f.id === fe.id)!);
      return resizeCursor(b.x - a.x, b.y - a.y);
    }
    if (chipAt(pt) !== undefined) return null;
    const sh = scaleHandleAt(pt);
    return sh ? resizeCursor(sh.hx, sh.hy) : null;
  };

  /** A plan point on the grid, when snapping to it (⌘/Ctrl places freely). */
  const onGrid = (w: Point, free = false): Point => (latest.current.p.snapGrid && !free ? snapToGrid(w, gridStepMm(latest.current.vp.scale)) : w);

  /** The area whose name tag is under a screen point. */
  const areaTagAt = (pt: Point): string | undefined => {
    const { shown: d, vp: v } = latest.current;
    return d.areas.find((a) => {
      const s = d.sketch.shapes.find((x) => x.id === a.shapeId);
      if (!s) return false;
      const b = shapeBounds(s);
      const pos = toScreen({ x: b.minX, y: b.minY }, v);
      return pt.x >= pos.x - 1 && pt.x <= pos.x + areaTagWidth(d, a) && pt.y >= pos.y - TAG_H - 1 && pt.y <= pos.y - 1;
    })?.id;
  };

  /** The ruler guide under a screen point. */
  const guideAt = (pt: Point): SketchGuide | undefined => {
    if (!latest.current.p.rulers) return;
    const v = latest.current.vp;
    return (latest.current.shown.sketch.guides ?? []).find((gd) => Math.abs(gd.axis === "x" ? gd.at * v.scale + v.tx - pt.x : gd.at * v.scale + v.ty - pt.y) <= GUIDE_HIT_PX);
  };

  /** A line, box or circle being drawn, with its free end at `w`: ⇧ makes it a square or a 45° line, ⌥/Alt draws a box from its centre. */
  const drawTo = (dr: Draft, w: Point, e: { altKey: boolean; shiftKey: boolean }): Draft => {
    const from = dr.anchor ?? dr.points[0]!;
    const to = e.shiftKey && (dr.kind === "rectangle" || dr.kind === "line") ? evenDraw(dr.kind, from, w) : w;
    const centred = e.altKey && dr.kind === "rectangle";
    return { ...dr, anchor: from, points: [centred ? { x: 2 * from.x - to.x, y: 2 * from.y - to.y } : from, to] };
  };

  const applyVertex = (d: RoomDesign, vx: { shapeId: string; index: number }, w: Point, mods: { fromCentre: boolean; keepRatio: boolean }): RoomDesign => ({
    ...d,
    sketch: {
      ...d.sketch,
      shapes: d.sketch.shapes.map((s) => {
        if (s.id !== vx.shapeId) return s;
        if (s.kind === "rectangle") return { ...s, points: dragRectCorner(s, vx.index, w, mods).points };
        return { ...s, points: s.points.map((pt, i) => (i === vx.index ? w : pt)) };
      }),
    },
  });

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    pressed.current = true;
    root.current?.focus();
    taps.reset();
    const pt = local(e);
    const props = latest.current.p;
    const base: Gesture = { mode: "pan", start: pt, last: pt, moved: false, startViewport: latest.current.vp };
    const inTop = !!props.rulers && pt.y < RULER_PX;
    const inLeft = !!props.rulers && pt.x < RULER_PX;
    const grabbed = e.button === 0 && props.tool === "select" ? guideAt(pt) : undefined;
    if (e.button === 0 && (inTop || inLeft)) {
      // Drag a guide out of a ruler: down from the top one, across from the left one.
      if (inTop && inLeft) return;
      base.mode = "drag-guide";
      base.guide = { id: `gd_${Math.random().toString(36).slice(2, 10)}`, axis: inTop ? "y" : "x", isNew: true };
    } else if (grabbed) {
      base.mode = "drag-guide";
      base.guide = { id: grabbed.id, axis: grabbed.axis, isNew: false };
    } else if (e.button === 1 || props.tool === "hand") base.mode = "pan";
    else if (props.tool === "select") {
      const turn = turnAt(pt);
      if (turn) {
        const { of } = turn;
        if (turn.part === "label") {
          base.mode = "none";
          base.angle = of;
        } else {
          const d = latest.current.shown;
          const shape = of.kind === "shape" ? d.sketch.shapes.find((s) => s.id === of.id) : undefined;
          const from = shape ? 0 : (d.objects.find((o) => o.id === of.id)?.rotationDeg ?? 0);
          base.mode = "rotate";
          base.turn = { ...of, deg: from, from, ...(shape ? { pivot: shapePivot(shape), reach: shapeHandle(shape, latest.current.vp).reach } : {}) };
          setTurning(base.turn);
        }
        g.current = base;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }
      // Set again here in case the drawing changed under a still pointer since it last moved.
      setResizing(resizeCursorAt(pt));
      const vx = vertexAt(pt);
      const fe = vx ? undefined : fixtureEndAt(pt);
      const chip = vx || fe ? undefined : chipAt(pt);
      const sh = vx || fe || chip !== undefined ? undefined : scaleHandleAt(pt);
      if (sh) {
        base.mode = "drag-scale";
        base.scale = sh;
      } else if (fe) {
        base.mode = "drag-fixture-end";
        base.fixtureEnd = fe;
      } else if (vx) {
        base.mode = "drag-vertex";
        base.vertex = vx;
      } else if (chip !== undefined) {
        base.mode = "none";
        props.onEdgeClick(props.selection!.id, chip);
      } else {
        const tag = areaTagAt(pt);
        const tagShape = tag && latest.current.shown.areas.find((x) => x.id === tag)?.shapeId;
        const hit: SurveySelection = tagShape ? { kind: "shape", id: tagShape } : hitTest(pt);
        const locked = hit?.kind === "object" && latest.current.shown.objects.find((o) => o.id === hit.id)?.locked;
        base.item = hit;
        const many = hit && props.multi.some((i) => i.kind === hit.kind && i.id === hit.id);
        if (many) base.items = props.multi;
        // As on the flowmap: a drag from an empty spot, a locked object or (with ⇧) inside an area draws a selection box. It never pans.
        const boxInArea = e.shiftKey && hit?.kind === "shape" && !tagShape;
        base.mode = hit && !locked && !boxInArea ? "drag-item" : "marquee";
      }
    } else if (props.tool === "draw") {
      const armed = latest.current.draft;
      if (props.drawTool === "polygon") base.mode = "none";
      else if (armed?.armed) {
        // The second click of a click–click line, box or circle.
        base.mode = "none";
        const eff = applyTyped(drawTo(armed, onGrid(toWorld(pt, latest.current.vp), e.metaKey || e.ctrlKey), e), latest.current.typed, latest.current.unit);
        const [a, b] = eff.points as [Point, Point];
        setDraft(null);
        if (distance(toScreen(a, latest.current.vp), toScreen(b, latest.current.vp)) >= 12 || latest.current.typed)
          props.onShapeDrawn({ id: props.newId(), kind: armed.kind, points: armed.kind === "rectangle" ? normaliseRect(a, b) : [a, b], closed: false, edgeLengthsMm: {} });
      } else {
        base.mode = "draw";
        const w = onGrid(toWorld(pt, latest.current.vp), e.metaKey || e.ctrlKey);
        setDraft({ kind: props.drawTool, points: [w, w] });
      }
    }
    g.current = base;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerAt) => {
    lastMove.current = { x: e.clientX, y: e.clientY };
    const pt = local(e);
    const props = latest.current.p;
    const view = latest.current.vp;
    if (props.tool === "place" || props.tool === "scale") setHover(pt);
    if (!g.current) {
      const gh = props.tool === "select" ? guideAt(pt) ?? null : null;
      setHoverGuide((cur) => (cur?.id === gh?.id ? cur : gh));
      const over = gh ? undefined : turnAt(pt);
      setOverTurn(over?.part ?? null);
      setResizing(props.tool === "select" && !gh && !over ? resizeCursorAt(pt) : null);
    }
    if (!g.current) {
      const h = props.tool === "select" && !turnAt(pt) ? hitTest(pt) : null;
      // An area's name tag hovers its area, like its outline.
      const tag = props.tool === "select" ? areaTagAt(pt) : undefined;
      const tagShape = tag && latest.current.shown.areas.find((a) => a.id === tag)?.shapeId;
      const next: SurveySelection = tagShape ? { kind: "shape", id: tagShape } : h && h.kind !== "background" ? h : null;
      setHoverItem((cur) => (cur?.kind === next?.kind && cur?.id === next?.id ? cur : next));
    } else setHoverItem(null);
    if (props.tool === "draw" && props.drawTool === "polygon") {
      // The next corner squares up and lines up with earlier corners (the first above all); ⌘/Ctrl draws freely.
      const dr = latest.current.draft;
      if (dr?.points.length) {
        const free = e.metaKey || e.ctrlKey;
        const s = snapPolygonPoint(dr.points, toWorld(pt, view), SNAP_PX / view.scale, free || !props.snapObjects, HIT / view.scale);
        const cursor = s.closes ? s.point : onGrid(s.point, free);
        setDraft({ ...dr, cursor, closes: s.closes });
        setGuides(s.guides);
        // Squared up with the last corner (once clear of it, where any small move would count).
        const prev = dr.points[dr.points.length - 1]!;
        const clear = !free && !!props.snapObjects && distance(prev, s.point) > HIT / view.scale;
        const square = clear ? (["x", "y"] as const).filter((k) => s.point[k] === prev[k]).map((k) => `square-${k}`) : [];
        taps.hold(s.closes ? ["close"] : [...square, ...snapKeys(s.guides, props.snapGrid && !free ? cursor : null)]);
      }
    }
    if (!g.current && latest.current.draft?.armed) {
      const dr = latest.current.draft;
      const free = e.metaKey || e.ctrlKey;
      const to = onGrid(toWorld(pt, view), free);
      setDraft(drawTo(dr, to, e));
      taps.hold(snapKeys([], props.snapGrid && !free ? to : null));
    }
    const cur = g.current;
    if (!cur) return;
    if (!cur.moved && distance(pt, cur.start) < CLICK_SLOP) return;
    cur.moved = true;
    cur.last = pt;
    let dx = (pt.x - cur.start.x) / view.scale;
    let dy = (pt.y - cur.start.y) / view.scale;
    // ⇧ holds a move to one axis.
    const held = e.shiftKey && cur.mode === "drag-item" ? alongAxis(dx, dy) : null;
    if (held) ({ dx, dy } = held);
    const rawDx = dx;
    const rawDy = dy;
    const d = props.design;
    const mods = { fromCentre: e.altKey, keepRatio: e.shiftKey };
    // Things line up with the edges and centres of the rest of the sketch; hold ⌘/Ctrl to move freely.
    const free = e.metaKey || e.ctrlKey;
    const tol = SNAP_PX / view.scale;
    const gridOn = !!props.snapGrid && !free;
    // What this move is snapped to, for the trackpad taps.
    let snapped: string[] = [];
    const rest = cur.items && !free ? deleteSketchItems(d, cur.items) : null;
    if (cur.mode === "drag-item" && cur.item && cur.item.kind !== "background") {
      const box = free ? null : cur.items ? sketchItemsBox(d, cur.items) : sketchItemBox(d, cur.item);
      if (box) {
        const moved = { ...box, x: box.x + dx, y: box.y + dy };
        const snap = props.snapObjects ? snapBox(moved, [...(rest ? sketchSnapTargets(rest, null) : sketchSnapTargets(d, cur.item)), ...guideTargets(d, props.rulers)], tol) : null;
        const lines = (snap?.guides ?? []).filter((l) => !held || l.axis === held.axis);
        if (snap && held?.axis !== "y") dx += snap.dx;
        if (snap && held?.axis !== "x") dy += snap.dy;
        let grid: Point | null = null;
        if (props.snapGrid) {
          // A shape's corner lands on the grid; a point-like item (object, door, note) its middle.
          const step = gridStepMm(view.scale);
          const corner = !!cur.items || cur.item.kind === "shape";
          const ax = corner ? box.x + dx : box.x + box.w / 2 + dx;
          const ay = corner ? box.y + dy : box.y + box.h / 2 + dy;
          if (held?.axis !== "y" && !lines.some((l) => l.axis === "x")) dx += Math.round(ax / step) * step - ax;
          if (held?.axis !== "x" && !lines.some((l) => l.axis === "y")) dy += Math.round(ay / step) * step - ay;
          grid = snapToGrid({ x: ax, y: ay }, step);
        }
        setGuides(lines);
        snapped = snapKeys(lines, grid);
      } else setGuides([]);
    }
    switch (cur.mode) {
      case "marquee":
        setMarquee({ x: Math.min(pt.x, cur.start.x), y: Math.min(pt.y, cur.start.y), w: Math.abs(pt.x - cur.start.x), h: Math.abs(pt.y - cur.start.y) });
        break;
      case "pan":
        setLiveViewport({ ...cur.startViewport, tx: cur.startViewport.tx + pt.x - cur.start.x, ty: cur.startViewport.ty + pt.y - cur.start.y });
        break;
      case "drag-item": {
        const it = cur.item!;
        cur.copy = null;
        if (e.altKey && it.kind !== "background") {
          // ⌥/Alt: a copy moves and the original stays, as in Figma. The same ids every move, so the copy is one thing.
          const ids = (cur.copyIds ??= []);
          let n = 0;
          const nextId = (prefix: string) => (ids[n++] ??= props.newId(prefix));
          if (cur.items) {
            const many = duplicateSketchItems(d, cur.items, nextId, dx, dy);
            if (many) {
              cur.copy = { items: many.items, by: { x: dx, y: dy } };
              setLive(many.design);
              break;
            }
          }
          const made = cur.items ? null : duplicateSketchItem(d, it as SketchItem, nextId, dx, dy);
          if (made) {
            let next = made.design;
            let by = { x: dx, y: dy };
            const f = it.kind === "fixture" ? d.sketch.fixtures.find((x) => x.id === it.id) : undefined;
            if (f && !free) {
              const [a, b] = fixtureOpening(f);
              const r = moveFixtureSnapped(next, made.item.id, { x: (a.x + b.x) / 2 + rawDx, y: (a.y + b.y) / 2 + rawDy }, WALL_SNAP_PX / view.scale);
              if (r.wall) {
                next = r.design;
                const at = next.sketch.fixtures.find((x) => x.id === made.item.id)!.position;
                by = { x: at.x - f.position.x, y: at.y - f.position.y };
                setGuides([]);
                snapped = [];
                if (r.wall !== cur.wall) props.onWallSnap?.(r.wall);
              }
              cur.wall = r.wall;
            }
            cur.copy = { items: [made.item], by };
            setLive(next);
            break;
          }
        }
        if (cur.items) setLive(moveSketchItems(d, cur.items, dx, dy));
        else if (it.kind === "object") {
          const o = d.objects.find((x) => x.id === it.id);
          const at = o && objectPosition(o);
          if (at) setLive(moveObject(d, it.id, { x: at.x + dx, y: at.y + dy }));
        } else if (it.kind === "fixture") {
          const f = d.sketch.fixtures.find((x) => x.id === it.id)!;
          // Near a wall a door or window snaps onto it and slides along it, keeping its swing side (as in Rigg Survey); ⌘/Ctrl moves it freely.
          const [a, b] = fixtureOpening(f);
          const r = free ? null : moveFixtureSnapped(d, it.id, { x: (a.x + b.x) / 2 + rawDx, y: (a.y + b.y) / 2 + rawDy }, WALL_SNAP_PX / view.scale);
          if (r?.wall) {
            setGuides([]);
            snapped = []; // onWallSnap taps for walls
            setLive(r.design);
            if (r.wall !== cur.wall) props.onWallSnap?.(r.wall);
          } else setLive(moveFixture(d, it.id, { x: f.position.x + dx, y: f.position.y + dy }));
          cur.wall = r?.wall ?? null;
        } else if (it.kind === "background") {
          const bg = d.sketch.background;
          if (bg) setLive(updateBackground(d, { origin: { x: bg.origin.x + dx, y: bg.origin.y + dy } }));
        } else if (it.kind === "annotation") {
          const a = d.sketch.annotations.find((x) => x.id === it.id)!;
          setLive({ ...d, sketch: { ...d.sketch, annotations: d.sketch.annotations.map((x) => (x.id === it.id ? { ...x, position: { x: a.position.x + dx, y: a.position.y + dy } } : x)) } });
        } else setLive(moveShape(d, it.id, dx, dy));
        break;
      }
      case "drag-scale": {
        const h = cur.scale!;
        const shape = d.sketch.shapes.find((x) => x.id === h.shapeId);
        if (!shape) break;
        const b = shapeBounds(shape);
        const w = toWorld(pt, view);
        const snap = free || !props.snapObjects ? null : snapBox({ x: w.x, y: w.y, w: 0, h: 0 }, [...sketchSnapTargets(d, { kind: "shape", id: h.shapeId }), ...guideTargets(d, props.rulers)], tol);
        const lines = snap?.guides ?? [];
        let at = snap ? { x: w.x + snap.dx, y: w.y + snap.dy } : w;
        const gridded = onGrid(at, free);
        at = { x: lines.some((l) => l.axis === "x") ? at.x : gridded.x, y: lines.some((l) => l.axis === "y") ? at.y : gridded.y };
        const pulled = lines.filter((l) => (l.axis === "x" ? h.hx : h.hy));
        setGuides(pulled);
        snapped = snapKeys(pulled, gridOn ? { x: h.hx ? at.x : undefined, y: h.hy ? at.y : undefined } : null);
        // Scale about the opposite side, or the middle with ⌥/Alt (and across an edge pulled in proportion); a side keeps at least 10 mm.
        const ox = e.altKey || !h.hx ? (b.minX + b.maxX) / 2 : h.hx === 1 ? b.minX : b.maxX;
        const oy = e.altKey || !h.hy ? (b.minY + b.maxY) / 2 : h.hy === 1 ? b.minY : b.maxY;
        const factor = (to: number, o: number, from: number) => {
          const span = from - o;
          const f = (to - o) / span;
          return Math.abs(f * span) < 10 ? Math.sign(f || 1) * (10 / Math.abs(span)) : f;
        };
        let sx = h.hx ? factor(at.x, ox, h.hx === 1 ? b.maxX : b.minX) : 1;
        let sy = h.hy ? factor(at.y, oy, h.hy === 1 ? b.maxY : b.minY) : 1;
        if (e.shiftKey) ({ sx, sy } = evenScale(h, sx, sy));
        setLive(scaleShape(d, h.shapeId, { x: ox, y: oy }, sx, sy));
        // Pulled past the opposite side, the shape flips and so does the pointer.
        if (h.hx && h.hy) setResizing(resizeCursor(h.hx * Math.sign(sx), h.hy * Math.sign(sy)));
        break;
      }
      case "rotate": {
        // Snaps to steps and right angles, as in Rigg Survey; ⌘/Ctrl turns freely, a degree at a time.
        const t = cur.turn!;
        const o = t.kind === "object" ? d.objects.find((x) => x.id === t.id) : undefined;
        const centre = t.pivot ?? (o && objectPosition(o));
        if (!centre) break;
        const raw = t.from + bearing(toScreen(centre, view), pt) - HANDLE_DEG;
        const deg = free ? normaliseDeg(Math.round(raw)) : snapRotation(raw);
        setTurning({ ...t, deg });
        setLive(t.kind === "shape" ? rotateShape(d, t.id, deg) : setObjectRotation(d, t.id, deg));
        if (!free) snapped = [`turn:${deg}`];
        break;
      }
      case "drag-fixture-end": {
        const next = resizeFixture(d, cur.fixtureEnd!.id, cur.fixtureEnd!.end, onGrid(toWorld(pt, view), free), e.altKey);
        setLive(next);
        if (gridOn) snapped = [`width:${next.sketch.fixtures.find((f) => f.id === cur.fixtureEnd!.id)?.widthMm}`];
        break;
      }
      case "drag-guide": {
        const w = onGrid(toWorld(pt, view), free);
        const { axis } = cur.guide!;
        setLiveGuide({ id: cur.guide!.id, axis, at: w[axis] });
        snapped = snapKeys([], gridOn ? { [axis]: w[axis] } : null);
        setGuideDrag({ at: pt, deleting: cur.guide!.axis === "x" ? pt.x < RULER_PX : pt.y < RULER_PX });
        break;
      }
      case "drag-vertex": {
        const w = toWorld(pt, view);
        const snap = free || !props.snapObjects ? null : snapBox({ x: w.x, y: w.y, w: 0, h: 0 }, [...sketchSnapTargets(d, null, cur.vertex), ...guideTargets(d, props.rulers)], tol);
        const lines = snap?.guides ?? [];
        let at = snap ? { x: w.x + snap.dx, y: w.y + snap.dy } : w;
        const gridded = onGrid(at, free);
        at = { x: lines.some((l) => l.axis === "x") ? at.x : gridded.x, y: lines.some((l) => l.axis === "y") ? at.y : gridded.y };
        setGuides(lines);
        snapped = snapKeys(lines, gridOn ? at : null);
        const next = applyVertex(d, cur.vertex!, at, mods);
        setLive(next);
        const shape = next.sketch.shapes.find((x) => x.id === cur.vertex!.shapeId);
        if (shape?.kind === "rectangle") {
          // Pulled past the opposite corner, the rectangle flips and so does the pointer.
          const { corner, from } = dragRectCorner(d.sketch.shapes.find((x) => x.id === shape.id)!, cur.vertex!.index, at, mods);
          if (corner.x !== from.x && corner.y !== from.y) setResizing(resizeCursor(Math.sign(corner.x - from.x), Math.sign(corner.y - from.y)));
        } else if (shape) setResizing(vertexCursor(shape, cur.vertex!.index));
        break;
      }
      case "draw": {
        const to = onGrid(toWorld(pt, view), free);
        setDraft((dr) => (dr ? drawTo(dr, to, e) : dr));
        snapped = snapKeys([], gridOn ? to : null);
        break;
      }
    }
    if (cur.mode === "drag-item") setCopying(!!cur.copy);
    if (cur.mode !== "none" && cur.mode !== "pan" && cur.mode !== "marquee") taps.hold(snapped);
  };

  // During a drag: pressing or letting go of a modifier counts at once, without waiting for the pointer to move, and Esc drops the drag.
  const moveRef = useRef(onPointerMove);
  useLayoutEffect(() => {
    moveRef.current = onPointerMove;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const cur = g.current;
      if (!cur || cur.mode === "none" || cur.mode === "pan") return;
      if (e.key === "Escape" && e.type === "keydown") {
        e.preventDefault();
        e.stopImmediatePropagation();
        g.current = null;
        taps.reset();
        setLive(null);
        setTurning(null);
        setMarquee(null);
        setGuides([]);
        setResizing(null);
        setLiveGuide(null);
        setGuideDrag(null);
        setCopying(false);
        if (cur.mode === "draw") setDraft(null);
      } else if (["Alt", "Shift", "Meta", "Control"].includes(e.key)) {
        // Alt on its own would open the browser's menu on Windows.
        if (e.key === "Alt") e.preventDefault();
        const { altKey, shiftKey, metaKey, ctrlKey } = e;
        if (cur.moved) moveRef.current({ clientX: lastMove.current.x, clientY: lastMove.current.y, altKey, shiftKey, metaKey, ctrlKey });
      }
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
    };
  }, [taps]);

  const onPointerUp = (e: React.PointerEvent) => {
    const cur = g.current;
    g.current = null;
    taps.reset();
    if (!cur) return;
    setGuides([]);
    setCopying(false);
    const { p: props, vp: view, live: liveDesign, liveViewport: lv, draft: dr } = latest.current;
    const pt = cur.moved ? cur.last : local(e);
    if (cur.angle) {
      if (!cur.moved) setEditingDim({ kind: "angle", of: cur.angle });
      return;
    }
    if (cur.mode === "rotate") {
      const now = cur.moved && latest.current.turning;
      if (now && now.deg !== now.from && liveDesign) props.onChange(liveDesign);
      setTurning(null);
      setOverTurn(null);
      setLive(null);
      return;
    }
    if (cur.mode === "drag-guide") {
      const lg = latest.current.liveGuide;
      setLiveGuide(null);
      setGuideDrag(null);
      if (!cur.moved || !lg) return;
      // Dropped back on its ruler: gone.
      const onRuler = lg.axis === "x" ? pt.x < RULER_PX : pt.y < RULER_PX;
      if (onRuler) {
        if (!cur.guide!.isNew) props.onChange(deleteGuide(props.design, lg.id));
      } else props.onChange(setGuide(props.design, lg));
      return;
    }
    /** ⇧ click: add it to the selection, or take it out. */
    const chosen = (): SketchItem[] => (props.multi.length ? props.multi : props.selection && props.selection.kind !== "background" ? [props.selection as SketchItem] : []);
    const toggle = (it: SketchItem) => {
      const now = chosen();
      const on = now.some((i) => i.kind === it.kind && i.id === it.id);
      props.onSelectMany(on ? now.filter((i) => i.kind !== it.kind || i.id !== it.id) : [...now, it]);
    };
    const shiftClicked = !cur.moved && e.shiftKey && cur.item && cur.item.kind !== "background" ? (cur.item as SketchItem) : null;
    if (cur.mode === "marquee") {
      setMarquee(null);
      // The browser or system took the pointer away: nothing was picked.
      if (e.type === "pointercancel") return;
      if (shiftClicked) return toggle(shiftClicked);
      if (!cur.moved) {
        if (!e.shiftKey) props.onSelect(cur.item ?? null);
        return;
      }
      const a = toWorld(cur.start, view);
      const b = toWorld(pt, view);
      const hits = sketchItemsInBox(props.design, { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
      const before = e.shiftKey ? chosen() : [];
      props.onSelectMany([...before, ...hits.filter((h) => !before.some((i) => i.kind === h.kind && i.id === h.id))]);
      return;
    }
    if (cur.mode === "pan") {
      if (lv) props.onViewport(lv);
      setLiveViewport(null);
      if (!cur.moved) {
        if (props.tool === "place") props.onPlace(onGrid(toWorld(pt, view), e.metaKey || e.ctrlKey));
        else if (props.tool === "scale") props.onPlace(toWorld(pt, view));
      }
      return;
    }
    if (cur.mode === "drag-item" || cur.mode === "drag-vertex" || cur.mode === "drag-fixture-end" || cur.mode === "drag-scale") {
      if (cur.moved && liveDesign && cur.copy) props.onDuplicate(liveDesign, cur.copy.items, cur.copy.by);
      else if (cur.moved && liveDesign) props.onChange(liveDesign);
      else if (shiftClicked && cur.mode === "drag-item") toggle(shiftClicked);
      else if (cur.mode === "drag-item") {
        props.onSelect(cur.item ?? null);
        // Clicking an info marker opens its note as a post-it beside it; clicking it again closes it.
        const it = cur.item;
        if (it?.kind === "annotation" && latest.current.shown.sketch.annotations.find((a) => a.id === it.id)?.kind === "info") toggleNote(it.id);
      }
      setLive(null);
      return;
    }
    if (cur.mode === "draw") {
      if (!dr) return;
      // A click without a drag starts a click–click shape: it follows the pointer until the next click (or a typed length).
      if (!cur.moved) {
        setDraft({ ...dr, armed: true });
        return;
      }
      setDraft(null);
      const eff = applyTyped(dr, latest.current.typed, latest.current.unit);
      const [a, b] = eff.points as [Point, Point];
      if (!latest.current.typed && distance(toScreen(a, view), toScreen(b, view)) < 12) return;
      const points = dr.kind === "rectangle" ? normaliseRect(a, b) : [a, b];
      props.onShapeDrawn({ id: props.newId(), kind: dr.kind, points, closed: false, edgeLengthsMm: {} });
      return;
    }
    if (props.tool === "draw" && props.drawTool === "polygon" && !cur.moved) {
      const d0 = dr ?? { kind: "polygon" as const, points: [] };
      const w = toWorld(pt, view);
      const free = e.metaKey || e.ctrlKey;
      const s0 = snapPolygonPoint(d0.points, w, SNAP_PX / view.scale, free || !props.snapObjects, HIT / view.scale);
      const s = s0.closes ? s0 : { ...s0, point: onGrid(s0.point, free) };
      setGuides([]);
      if (s.closes) {
        setDraft(null);
        props.onShapeDrawn({ id: props.newId(), kind: "polygon", points: d0.points, closed: true, edgeLengthsMm: {} });
        return;
      }
      setDraft({ kind: "polygon", points: [...d0.points, s.point], cursor: s.point });
    }
  };

  const selShape = selection?.kind === "shape" ? shown.sketch.shapes.find((s) => s.id === selection.id) : undefined;
  // The grid is in plan millimetres, so it pans and zooms with the drawing (and points can snap to it).
  const gridPx = gridStepMm(vp.scale) * vp.scale;
  const gridStyle = { backgroundSize: `${gridPx}px ${gridPx}px`, backgroundPosition: `${vp.tx}px ${vp.ty}px` };
  const shownGuides = p.rulers
    ? [...(shown.sketch.guides ?? []).filter((gd) => gd.id !== liveGuide?.id), ...(liveGuide ? [liveGuide] : [])]
    : [];
  const guideCls = (gd: SketchGuide) =>
    gd.id === liveGuide?.id ? (guideDrag?.deleting ? " deleting" : " active") : gd.id === hoverGuide?.id
        ? " active"
        : // A dragged item lined up with this guide.
          guides.some((l) => l.axis === gd.axis && Math.abs(l.at - gd.at) < 0.5)
          ? " snapped"
          : "";
  const selBox = p.rulers && selection && selection.kind !== "background" ? sketchItemBox(shown, selection) : null;
  const selFixture = selection?.kind === "fixture" ? shown.sketch.fixtures.find((f) => f.id === selection.id) : undefined;
  const doorGapLines = doorGaps(shown.sketch, DOOR_ON_EDGE_PX / vp.scale).map(([a, b]) => [toScreen(a, vp), toScreen(b, vp)] as const);
  const isHover = (kind: NonNullable<SurveySelection>["kind"], id: string) => hoverItem?.kind === kind && hoverItem.id === id;
  // The rotate handle; while turning it follows the pointer round from where it hung.
  const handle = p.viewOnly || p.tool !== "select" ? null : turnHandle(shown, selection, vp, turning);
  const menuAt = p.menu && p.tool === "select" && !p.viewOnly ? menuAnchor(shown, selection, vp) : null;
  const isSel = (kind: SketchItem["kind"], id: string) => (selection?.kind === kind && selection.id === id) || p.multi.some((i) => i.kind === kind && i.id === id);
  const panning = !!liveViewport;
  const bg = shown.sketch.background;
  const bgBox = bg ? backgroundBounds(bg) : null;

  return (
    <div
      ref={root}
      tabIndex={-1}
      className={`sketch-canvas tool-${p.tool}${p.tool === "draw" ? ` draw-${p.drawTool}` : ""}${panning ? " panning" : ""}${copying ? " copying" : ""}${bg ? " has-plan" : ""}${bg && !bg.locked ? " plan-unlocked" : ""}${turning ? " turning" : overTurn && p.tool === "select" ? ` turn-${overTurn}` : ""}${resizing && !turning && p.tool === "select" && !panning ? ` resize-${resizing}` : ""}${guideDrag?.deleting ? " guide-deleting" : (liveGuide ?? hoverGuide) ? ` guide-${(liveGuide ?? hoverGuide)!.axis}` : ""}`}
      style={gridStyle}
      onPointerDown={onPointerDown}
      onMouseDown={(e) => {
        // No text selection, native drag or focus change. Not on pointerdown: that would drop the mousedown which open menus close on.
        if (pressed.current) e.preventDefault();
        pressed.current = false;
      }}
      onDragOver={(e) => {
        if (!p.onDropImages || !dragHasFiles(e.dataTransfer)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(e) => {
        if (!p.onDropImages || !dragHasFiles(e.dataTransfer)) return;
        e.preventDefault();
        p.onDropImages(imageFiles(e.dataTransfer), toWorld(local(e), vp), 1 / vp.scale, { x: e.clientX, y: e.clientY });
      }}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => (setHover(null), setHoverItem(null), setOverTurn(null))}
      onDoubleClick={(e) => {
        // Double-click a corner handle of a rectangle area: snap that corner to the objects inside.
        if (latest.current.p.tool !== "select") return;
        const at = local(e);
        if (turnAt(at)) return;
        // Double-click an area's name to rename it in place.
        const tag = areaTagAt(at);
        if (tag) return setRenaming(tag);
        // Double-click a length or width label to type it there.
        const chip = chipAt(at);
        const sel = latest.current.p.selection;
        if (chip !== undefined && sel?.kind === "shape") return setEditingDim({ kind: "edge", shapeId: sel.id, index: chip });
        if (sel?.kind === "fixture") {
          const f = latest.current.shown.sketch.fixtures.find((x) => x.id === sel.id);
          if (f && distance(fixtureWidthChipPos(f, latest.current.vp), at) <= 14) return setEditingDim({ kind: "fixture", id: f.id });
        }
        const vx = vertexAt(at);
        if (!vx) return;
        const d = latest.current.p.design;
        const next = fitAreaCorner(d, vx.shapeId, vx.index);
        if (next !== d) latest.current.p.onChange(next);
      }}
    >
      <svg width="100%" height="100%">
        <defs>
          {/* Areas: the flowmap's faint fill with a subtle diagonal hatch over it. */}
          <pattern id="sk-hatch" width={AREA_HATCH.spacing} height={AREA_HATCH.spacing} patternUnits="userSpaceOnUse" patternTransform={`rotate(${AREA_HATCH.angleDeg})`}>
            <rect width={AREA_HATCH.spacing} height={AREA_HATCH.spacing} className="sk-hatch-fill" />
            <line x1={0} y1={0} x2={0} y2={AREA_HATCH.spacing} className="sk-hatch" style={{ strokeWidth: AREA_HATCH.stroke }} />
          </pattern>
        </defs>
        {bg && bgBox && (() => {
          const tl = toScreen({ x: bgBox.minX, y: bgBox.minY }, vp);
          const w = (bgBox.maxX - bgBox.minX) * vp.scale;
          const h = (bgBox.maxY - bgBox.minY) * vp.scale;
          const sel = selection?.kind === "background";
          return (
            <g className={`sk-plan${sel ? " sel" : ""}`}>
              <rect x={tl.x} y={tl.y} width={w} height={h} className="sk-plan-sheet" />
              {p.planUrl && <image href={p.planUrl} x={tl.x} y={tl.y} width={w} height={h} opacity={bg.opacity} preserveAspectRatio="none" onError={p.onPlanError} />}
              {(sel || !bg.locked) && <rect x={tl.x} y={tl.y} width={w} height={h} className="sk-plan-frame" />}
            </g>
          );
        })()}

        {p.images?.(vp, imageTop)}

        {/* A door on a wall breaks the wall line under its opening, as on a plan drawing. */}
        {doorGapLines.length > 0 && (
          <mask id="sk-door-gaps" maskUnits="userSpaceOnUse" x={-1e5} y={-1e5} width={2e5} height={2e5}>
            <rect x={-1e5} y={-1e5} width={2e5} height={2e5} fill="white" />
            {doorGapLines.map(([a, b], i) => (
              <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="black" strokeWidth={space[3]} strokeLinecap="butt" />
            ))}
          </mask>
        )}
        <g mask={doorGapLines.length ? "url(#sk-door-gaps)" : undefined}>
          {shown.sketch.shapes.map((s) => (
            <ShapeView key={s.id} shape={s} v={vp} area={shown.areas.some((a) => a.shapeId === s.id)} selected={isSel("shape", s.id)} hovered={isHover("shape", s.id) && !isSel("shape", s.id)} />
          ))}
        </g>

        {p.showCoverage &&
          shown.objects.map((o) => {
            const g = coverageGeometry(o);
            if (!g) return null;
            const cls = `sk-coverage ${coverageOf(o)!.kind}${isSel("object", o.id) ? " sel" : ""}`;
            const c = toScreen(g.center, vp);
            const r = (g.shape === "circle" ? g.radiusMm : g.rangeMm) * vp.scale;
            // No outline: the coverage fades from the device out to its edge.
            const fill = `url(#cov-grad-${o.id})`;
            const grad = (
              <radialGradient id={`cov-grad-${o.id}`} gradientUnits="userSpaceOnUse" cx={c.x} cy={c.y} r={r}>
                <stop offset="0" className="sk-cov-stop from" />
                <stop offset="1" className="sk-cov-stop to" />
              </radialGradient>
            );
            if (g.shape === "circle")
              return (
                <g key={`cov-${o.id}`} className={cls}>
                  {grad}
                  <circle cx={c.x} cy={c.y} r={r} fill={fill} />
                </g>
              );
            const a = toScreen(g.from, vp);
            const b = toScreen(g.to, vp);
            return (
              <g key={`cov-${o.id}`} className={cls}>
                {grad}
                <path d={`M${c.x},${c.y} L${a.x},${a.y} A${r},${r} 0 ${g.angleDeg > 180 ? 1 : 0} 1 ${b.x},${b.y} Z`} fill={fill} />
              </g>
            );
          })}
        {shown.areas.map((a) => {
          const s = shown.sketch.shapes.find((x) => x.id === a.shapeId);
          if (!s) return null;
          const b = shapeBounds(s);
          const pos = toScreen({ x: b.minX, y: b.minY }, vp);
          const label = areaTagLabel(a);
          const w = areaTagWidth(shown, a);
          if (renaming === a.id)
            return (
              <foreignObject key={a.id} x={pos.x - 1} y={pos.y - TAG_H - 2} width={Math.max(w, POSTIT_W)} height={TAG_H + 2}>
                <input
                  className="sk-tag-input"
                  defaultValue={a.name}
                  autoFocus
                  onFocus={(e) => e.currentTarget.select()}
                  onPointerDown={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key === "Escape") {
                      e.currentTarget.dataset.cancel = "1";
                      e.currentTarget.blur();
                    }
                  }}
                  onBlur={(e) => {
                    const name = e.currentTarget.value.trim();
                    setRenaming(null);
                    if (!e.currentTarget.dataset.cancel && name && name !== a.name) p.onChange(updateArea(p.design, a.id, { name }));
                  }}
                />
              </foreignObject>
            );
          return (
            <g key={a.id} className={`sk-area-tag${isSel("shape", s.id) ? " sel" : isHover("shape", s.id) ? " hov" : ""}`}>
              <rect x={pos.x - 1} y={pos.y - TAG_H - 1} width={w} height={TAG_H} className="sk-tag-hit" />
              <g transform={`translate(${pos.x} ${pos.y - TAG_H + space[1] - 1})`} className="sk-tag-icon">
                <Icon name="area" size="sm" />
              </g>
              <text x={pos.x + space[6]} y={pos.y - space[2] - 1} className="sk-tag-text">
                {label}
              </text>
            </g>
          );
        })}

        {shown.sketch.fixtures.map((f) => {
          const c = toScreen(f.position, vp);
          const w = Math.max(14, (f.widthMm ?? 900) * vp.scale);
          const sel = isSel("fixture", f.id);
          return (
            <g
              key={f.id}
              transform={fixtureTransform(f, c, w)}
              className={`sk-fixture${sel ? " sel" : isHover("fixture", f.id) ? " hov" : ""}`}
            >
              {f.kind === "door" ? (
                <>
                  {/* As on an architect's plan: jambs at both ends of the opening, the leaf drawn open at 90° from the hinge, and the arc its edge sweeps. */}
                  <path d={`M${c.x},${c.y - JAMB_PX} v${2 * JAMB_PX} M${c.x + w},${c.y - JAMB_PX} v${2 * JAMB_PX}`} className="jamb" />
                  <path d={`M${c.x + w},${c.y} a${w},${w} 0 0,1 ${-w},${w}`} className="door-swing" />
                  <rect x={c.x - DOOR_LEAF_PX} y={c.y} width={DOOR_LEAF_PX} height={w} className="door" />
                </>
              ) : (
                <>
                  {/* Jambs at both ends, the frame's two faces and the glass between them. */}
                  <rect x={c.x - w / 2} y={c.y - JAMB_PX} width={w} height={2 * JAMB_PX} className="window-hit" />
                  <path d={`M${c.x - w / 2},${c.y - JAMB_PX} v${2 * JAMB_PX} M${c.x + w / 2},${c.y - JAMB_PX} v${2 * JAMB_PX}`} className="jamb" />
                  <path d={`M${c.x - w / 2},${c.y - JAMB_PX} h${w} M${c.x - w / 2},${c.y + JAMB_PX} h${w}`} className="window" />
                  <path d={`M${c.x - w / 2},${c.y} h${w}`} className="window glass" />
                </>
              )}
            </g>
          );
        })}

        {shown.sketch.annotations.map((a) => {
          const c = toScreen(a.position, vp);
          const sel = isSel("annotation", a.id);
          return a.kind === "info" ? (
            <g key={a.id} className={`sk-info${sel ? " sel" : isHover("annotation", a.id) ? " hov" : ""}`}>
              <circle cx={c.x} cy={c.y} r={10} />
              <text x={c.x} y={c.y + 4}>
                i
              </text>
              {openNotes.has(a.id) && (
                <foreignObject x={c.x + 16} y={c.y - 12} width={POSTIT_W} height={1} overflow="visible">
                  <div className="sk-postit" onPointerDown={(e) => e.stopPropagation()}>
                    <button className="sk-postit-close" aria-label="Close note" onClick={() => toggleNote(a.id)}>
                      <Icon name="close" />
                    </button>
                    {a.text.trim() ? <p>{a.text}</p> : <p className="empty">No note yet. Write one in the panel.</p>}
                  </div>
                </foreignObject>
              )}
            </g>
          ) : (
            <g key={a.id} className="sk-note">
              {sel && <rect x={c.x - 4} y={c.y - 14} width={a.text.length * 7 + 8} height={20} className="sk-note-sel" />}
              {!sel && isHover("annotation", a.id) && <rect x={c.x - 4} y={c.y - 14} width={a.text.length * 7 + 8} height={20} className="sk-note-hov" />}
              <text x={c.x} y={c.y}>
                {a.text}
              </text>
            </g>
          );
        })}

        {shown.objects.map((o) => {
          const at = objectPosition(o);
          if (!at) return null;
          const c = toScreen(at, vp);
          const sel = isSel("object", o.id);
          const type = getObjectType(o.objectType);
          const prefix = type?.refPrefix ?? o.ref.split("-")[0] ?? "";
          const r = objectRadiusPx(vp.scale);
          const k = r / 12;
          // The outline thins as the plan zooms out and thickens as it zooms in, within 1–3 px.
          const sw = { strokeWidth: clampObjectStroke(k * 2.5) };
          return (
            <g key={o.id} className={`sk-object${sel ? " sel" : isHover("object", o.id) ? " hov" : ""}`}>
              {sel && <circle cx={c.x} cy={c.y} r={selectionRing(r)} strokeDasharray={AREA_DASH_ATTR} className="sk-ring" />}
              <g transform={o.rotationDeg ? `rotate(${o.rotationDeg} ${c.x} ${c.y})` : undefined}>
                {o.mount === "floor" ? <rect x={c.x - r} y={c.y - r} width={r * 2} height={r * 2} className="body" style={sw} /> : <circle cx={c.x} cy={c.y} r={r} className="body" style={sw} />}
                {o.mount === "wall" && <path d={`M${c.x + r},${c.y} h${5 * k} M${c.x + r + 5 * k},${c.y - 6 * k} v${12 * k}`} className="tick" style={sw} />}
                {!!o.rotationDeg && o.mount !== "wall" && <path d={`M${c.x - 3 * k},${c.y - r - 1} L${c.x},${c.y - r - 5 * k} L${c.x + 3 * k},${c.y - r - 1} Z`} className="facing" />}
              </g>
              {r >= 7 && (
                <text x={c.x} y={c.y + 3.5 * k} fontSize={9 * k} className="sk-prefix">
                  {prefix}
                </text>
              )}
              {o.locked && (
                <g className="sk-lock">
                  <circle cx={c.x + r * 0.92} cy={c.y - r * 0.92} r={7} />
                  <path d={`M${c.x + r * 0.92 - 3},${c.y - r * 0.92} h6 v4 h-6 z M${c.x + r * 0.92 - 1.5},${c.y - r * 0.92} v-1.5 a1.5,1.5 0 0 1 3,0 v1.5`} />
                </g>
              )}
              {sel && (
                // To the right of the ring, leaving above it for the menu and below for the handle.
                <text x={c.x + selectionRing(r) + space[3]} y={c.y + 3.5} className="sk-ref">
                  {o.ref}
                </text>
              )}
            </g>
          );
        })}

        {p.pendingNote && (() => {
          const c = toScreen(p.pendingNote, vp);
          return <circle cx={c.x} cy={c.y} r={10} className="sk-pending" />;
        })()}
        {p.wallFlash &&
          (() => {
            // The wall a door or window just snapped onto lights up for a moment.
            const [sid, i] = p.wallFlash.wall.split(":");
            const shape = shown.sketch.shapes.find((x) => x.id === sid);
            const edge = shape && shapeEdges(shape)[Number(i)];
            if (!edge) return null;
            const a = toScreen(edge[0], vp);
            const b = toScreen(edge[1], vp);
            return <line key={p.wallFlash.n} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="sk-wall-flash" />;
          })()}
        {guides.map((gd, i) => {
          const a = toScreen(gd.axis === "x" ? { x: gd.at, y: gd.from } : { x: gd.from, y: gd.at }, vp);
          const b = toScreen(gd.axis === "x" ? { x: gd.at, y: gd.to } : { x: gd.to, y: gd.at }, vp);
          return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="sk-guide" />;
        })}
        {selShape && <SelectionHandles shape={selShape} v={vp} turning={!!turning} />}
        {selFixture && <FixtureWidth fixture={selFixture} v={vp} />}
        {selFixture && (
          <g className="sk-handles fixture-ends">
            {fixtureOpening(selFixture).map((w, i) => {
              const at = toScreen(w, vp);
              return <circle key={i} cx={at.x} cy={at.y} r={CORNER_HANDLE_R} />;
            })}
          </g>
        )}
        {handle && <TurnHandle handle={handle} turning={!!turning} />}
        {selShape && <Measurements shape={selShape} v={vp} />}
        {editingDim &&
          (() => {
            const done = (text: string | null) => {
              const ed = editingDim;
              setEditingDim(null);
              if (text === null) return;
              if (ed.kind === "angle") {
                const n = parseFloat(text.replace("°", "").replace(",", ".").replace("−", "-"));
                if (Number.isFinite(n)) p.onChange(ed.of.kind === "shape" ? rotateShape(p.design, ed.of.id, n) : setObjectRotation(p.design, ed.of.id, n));
                return;
              }
              const mm = text.trim() ? parseLength(text, unit) : null;
              if (ed.kind === "edge") {
                // Same as the panel's side fields: a typed length is the measured one; cleared, it goes back to the drawing.
                if (mm === null && text.trim()) return;
                p.onChange(setEdgeLength(p.design, ed.shapeId, ed.index, mm !== null && mm > 0 ? Math.round(mm) : null));
              } else if (mm !== null && mm > 0) p.onChange(setFixtureWidth(p.design, ed.id, mm));
            };
            if (editingDim.kind === "angle") {
              // An object's own angle, or how far to turn an outline (clockwise; minus turns back).
              if (!handle || handle.of.id !== editingDim.of.id) return null;
              const r = anglePill(handle.at, handle.label);
              return <DimInput at={{ x: r.x + DIM_INPUT_W / 2, y: r.y + r.h / 2 }} value={handle.label.replace(/[°+]/g, "")} onDone={done} />;
            }
            if (editingDim.kind === "edge") {
              const s = shown.sketch.shapes.find((x) => x.id === editingDim.shapeId);
              const e = s && s.kind !== "circle" ? shapeEdges(s)[editingDim.index] : undefined;
              if (!s || !e) return null;
              const len = edgeLength(s, editingDim.index);
              return <DimInput at={chipPos(e[0], e[1], vp, { shape: s, text: edgeChipText(s, editingDim.index, fmtChip) })} value={lengthFieldValue(len.mm, unit)} onDone={done} />;
            }
            const f = shown.sketch.fixtures.find((x) => x.id === editingDim.id);
            return f ? <DimInput at={fixtureWidthChipPos(f, vp)} value={lengthFieldValue(f.widthMm ?? 900, unit)} onDone={done} /> : null;
          })()}
        {draft && <DraftView draft={applyTyped(draft, typed, unit)} v={vp} />}
        {draft && typed && <TypedBox draft={applyTyped(draft, typed, unit)} typed={typed} v={vp} />}
        {p.tool === "scale" && <ScalePick points={p.scalePoints ?? []} hover={hover ? toWorld(hover, vp) : null} v={vp} />}
        {p.tool === "place" && hover && <circle cx={hover.x} cy={hover.y} r={Math.max(6, objectRadiusPx(vp.scale))} className="sk-ghost" />}
        {shownGuides.map((gd) =>
          gd.axis === "x" ? (
            <line key={gd.id} x1={gd.at * vp.scale + vp.tx} x2={gd.at * vp.scale + vp.tx} y1={0} y2="100%" className={`sk-ruler-guide x${guideCls(gd)}`} />
          ) : (
            <line key={gd.id} y1={gd.at * vp.scale + vp.ty} y2={gd.at * vp.scale + vp.ty} x1={0} x2="100%" className={`sk-ruler-guide y${guideCls(gd)}`} />
          ),
        )}
        {/* A selected picture's frame and handles, above everything so they can always be grabbed. */}
        <g ref={setImageTop} />
      </svg>
      {menuAt && (
        <SelectionMenu at={menuAt} canvas={{ w: size.w, inset: p.rulers ? RULER_PX : 0 }} hidden={!!live || !!turning || !!marquee} onEnter={() => setHoverItem(null)}>
          {p.menu}
        </SelectionMenu>
      )}
      {marquee && <div className="marquee" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }} />}
      {p.rulers && <Rulers v={vp} size={size} unit={unit} sel={selBox} />}
      {guideDrag?.deleting && (
        // Dropping a guide on its ruler deletes it.
        <span className="sk-guide-delete" style={{ left: guideDrag.at.x + space[4], top: guideDrag.at.y + space[4] }}>
          <Icon name="close" size="xs" />
        </span>
      )}
    </div>
  );
}

type Handle = { of: Turnable; centre: Point; at: Point; /** Where the line to it starts. */ from: Point; label: string };

/** The selected item's rotate handle on screen: below an object's ring or an outline's bottom edge. Locked objects have none. */
function turnHandle(d: RoomDesign, sel: SurveySelection, v: Viewport, turning?: Turning | null): Handle | null {
  if (sel?.kind === "shape") {
    const shape = d.sketch.shapes.find((s) => s.id === sel.id);
    if (!shape) return null;
    const { pivot, reach } = turning?.pivot ? { pivot: toScreen(turning.pivot, v), reach: turning.reach! } : shapeHandle(shape, v);
    const deg = turning?.deg ?? 0;
    return { of: { kind: "shape", id: sel.id }, centre: pivot, at: polar(pivot, reach, deg + HANDLE_DEG), from: polar(pivot, reach - ROTATE_HANDLE_GAP, deg + HANDLE_DEG), label: formatTurn(deg) };
  }
  if (sel?.kind !== "object") return null;
  const o = d.objects.find((x) => x.id === sel.id);
  const pos = o && !o.locked && objectPosition(o);
  if (!pos) return null;
  const centre = toScreen(pos, v);
  const ring = selectionRing(objectRadiusPx(v.scale));
  const deg = (turning ? turning.deg - turning.from : 0) + HANDLE_DEG;
  return { of: { kind: "object", id: sel.id }, centre, at: polar(centre, ring + OBJECT_HANDLE_GAP, deg), from: polar(centre, ring, deg), label: formatRotation(o.rotationDeg ?? 0) };
}

/** The green disc held to turn the selection, the line to it, its angle, and while turning the axis across the plan. */
function TurnHandle({ handle: { of, centre, at, from, label }, turning }: { handle: Handle; turning: boolean }) {
  const pill = anglePill(at, label, turning);
  // While turning, an object's axis is the way it faces, an outline's the way the handle points.
  const axis = of.kind === "object" ? parseFloat(label) : bearing(centre, at);
  const [a, b] = [polar(centre, AXIS_PX, axis), polar(centre, -AXIS_PX, axis)];
  return (
    <g className={`sk-turn${turning ? " on" : ""}`}>
      {turning && <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="sk-turn-axis" />}
      <line x1={from.x} y1={from.y} x2={at.x} y2={at.y} className="sk-turn-line" strokeDasharray={of.kind === "object" ? AREA_DASH_ATTR : undefined} />
      <circle cx={at.x} cy={at.y} r={ROTATE_HANDLE_R} className="sk-turn-disc" />
      <path d={`M${at.x + 6},${at.y} a6,6 0 1 1 -1.8,-4.3 M${at.x + 4.6},${at.y - 7} v3.4 h-3.4`} className="sk-turn-arrow" />
      <rect x={pill.x} y={pill.y} width={pill.w} height={pill.h} rx={pill.h / 2} className="sk-turn-pill" />
      <text x={pill.x + pill.w / 2} y={pill.y + pill.h / 2} className="sk-turn-label">
        {label}
      </text>
    </g>
  );
}

/** What the selected item's menu sits above, on screen: its middle, and how far up and down it reaches with its labels and handle. */
function menuAnchor(d: RoomDesign, sel: SurveySelection, v: Viewport): { x: number; top: number; bottom: number } | null {
  if (!sel || sel.kind === "background") return null;
  if (sel.kind === "shape") {
    const s = d.sketch.shapes.find((x) => x.id === sel.id);
    if (!s) return null;
    const b = shapeBounds(s);
    const lo = toScreen({ x: b.minX, y: b.minY }, v);
    const hi = toScreen({ x: b.maxX, y: b.maxY }, v);
    // Above the length label of its top edge, and below its rotate handle.
    return { x: (lo.x + hi.x) / 2, top: lo.y - CHIP_H - space[3], bottom: hi.y + 2 * ROTATE_HANDLE_GAP + ROTATE_HANDLE_R };
  }
  if (sel.kind === "object") {
    const o = d.objects.find((x) => x.id === sel.id);
    const pos = o && objectPosition(o);
    if (!pos) return null;
    const c = toScreen(pos, v);
    const ring = selectionRing(objectRadiusPx(v.scale));
    return { x: c.x, top: c.y - ring, bottom: c.y + ring + (o.locked ? 0 : OBJECT_HANDLE_GAP + ROTATE_HANDLE_R) };
  }
  if (sel.kind === "fixture") {
    const f = d.sketch.fixtures.find((x) => x.id === sel.id);
    if (!f) return null;
    // Its opening, the end of a door's leaf, and its width label.
    const pts = fixtureOpening(f).map((w) => toScreen(w, v));
    const chip = fixtureWidthChipPos(f, v);
    if (f.kind === "door") {
      const [a, b] = pts as [Point, Point];
      const away = { x: (a.x + b.x) / 2 - chip.x, y: (a.y + b.y) / 2 - chip.y };
      const k = distance(a, b) / (Math.hypot(away.x, away.y) || 1);
      pts.push({ x: a.x + away.x * k, y: a.y + away.y * k });
    }
    const ys = [...pts.map((q) => q.y), chip.y - CHIP_H / 2, chip.y + CHIP_H / 2];
    const xs = pts.map((q) => q.x);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, top: Math.min(...ys), bottom: Math.max(...ys) };
  }
  const a = d.sketch.annotations.find((x) => x.id === sel.id);
  if (!a) return null;
  const c = toScreen(a.position, v);
  return a.kind === "info" ? { x: c.x, top: c.y - 10, bottom: c.y + 10 } : { x: c.x + (a.text.length * 7) / 2, top: c.y - 14, bottom: c.y + 6 };
}

/** The selected item's buttons, floating above it; out of the way while it is dragged or turned. */
function SelectionMenu({ at, canvas, hidden, onEnter, children }: { at: { x: number; top: number; bottom: number }; canvas: { w: number; inset: number }; hidden: boolean; onEnter: () => void; children: React.ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = el.current!;
    setBox((b) => (b.w === w && b.h === h ? b : { w, h }));
  }, [children]);
  const pos = menuPosition(at, box, canvas);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <div
      ref={el}
      className={`sk-menu${hidden ? " hidden" : ""}`}
      role="toolbar"
      aria-label="Selected item"
      style={{ left: pos.x, top: pos.y }}
      onPointerDown={stop}
      onPointerMove={stop}
      onPointerUp={stop}
      onDoubleClick={stop}
      onPointerEnter={onEnter}
    >
      {children}
    </div>
  );
}

/** The two points picked to set the plan's scale, joined by a line (to the cursor while picking the second). */
function ScalePick({ points, hover, v }: { points: Point[]; hover: Point | null; v: Viewport }) {
  const pts = points.length === 1 && hover ? [points[0]!, hover] : points;
  const s = pts.map((x) => toScreen(x, v));
  return (
    <g className="sk-scale">
      {s.length === 2 && <line x1={s[0]!.x} y1={s[0]!.y} x2={s[1]!.x} y2={s[1]!.y} className={points.length === 2 ? "done" : ""} />}
      {s.slice(0, points.length).map((x, i) => (
        <g key={i}>
          <circle cx={x.x} cy={x.y} r={5} />
          <path d={`M${x.x - 10},${x.y} h20 M${x.x},${x.y - 10} v20`} />
        </g>
      ))}
    </g>
  );
}

/** The typed length (and angle or height) by the point it places, the field being typed into marked. */
function TypedBox({ draft, typed, v }: { draft: Draft; typed: Typed; v: Viewport }) {
  const end = draft.kind === "polygon" ? draft.cursor : draft.points[1];
  if (!end) return null;
  const at = toScreen(end, v);
  const labels = TYPED_LABELS[draft.kind];
  let x = at.x + 16;
  return (
    <g className="sk-typed">
      {labels.map((label, i) => {
        const text = `${label} ${typed.fields[i] || "–"}${i === typed.active ? "▏" : ""}${label === "Angle" && typed.fields[i] ? "°" : ""}`;
        const w = text.length * 6.8 + 12;
        const g = (
          <g key={label} className={i === typed.active ? "on" : ""}>
            <rect x={x} y={at.y + 14} width={w} height={20} rx={4} />
            <text x={x + 6} y={at.y + 28}>
              {text}
            </text>
          </g>
        );
        x += w + 4;
        return g;
      })}
    </g>
  );
}

function Chip({ at, text, live }: { at: Point; text: string; live?: boolean }) {
  const w = chipWidth(text);
  return (
    <g className={`sk-chip${live ? " live" : ""}`}>
      <rect x={at.x - w / 2} y={at.y - CHIP_H / 2} width={w} height={CHIP_H} rx={4} />
      <text x={at.x} y={at.y + 4}>
        {text}
      </text>
    </g>
  );
}

/** The dashes of an area's outline: the same as the flowmap's area cards (see Canvas AreaOutline). */
const AREA_DASH_ATTR = AREA_DASH.join(" ");

/** A drawn outline. Areas look like the flowmap's areas (dashed outline, faint fill); a plain object (a table, a pillar) is just its outline. */
function ShapeView({ shape, v, selected, hovered, area = true }: { shape: Shape; v: Viewport; selected: boolean; hovered?: boolean; area?: boolean }) {
  const isArea = area && (isClosedShape(shape) || shape.kind === "circle");
  const cls = `sk-shape${selected ? " sel" : hovered ? " hov" : ""}${isArea ? " closed" : ""}`;
  const dash = isArea ? AREA_DASH_ATTR : undefined;
  const areaSw = isArea ? { strokeWidth: selected || hovered ? AREA_STROKE * 2 : AREA_STROKE } : undefined;
  if (shape.kind === "circle") {
    const [c, e] = shape.points as [Point, Point];
    const sc = toScreen(c, v);
    return <circle cx={sc.x} cy={sc.y} r={distance(c, e) * v.scale} className={cls} strokeDasharray={dash} style={areaSw} />;
  }
  const pts = shapeVertices(shape).map((p) => toScreen(p, v));
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ") + (isClosedShape(shape) ? " Z" : "");
  return <path d={d} className={cls} strokeDasharray={dash} style={areaSw} />;
}

/** A selected (or resizing) door's or window's width, along its opening, like an edge's length. */
function FixtureWidth({ fixture, v }: { fixture: Fixture; v: Viewport }) {
  const fmt = useChipLength();
  return <Chip at={fixtureWidthChipPos(fixture, v)} text={fmt(fixture.widthMm ?? 900)} />;
}

/** Where a door's or window's width label sits: beside its opening, on the side away from a door's swing. */
function fixtureWidthChipPos(fixture: Fixture, v: Viewport): Point {
  const [a, b] = fixtureOpening(fixture);
  return fixture.kind === "door" && !fixture.flipY ? chipPos(b, a, v) : chipPos(a, b, v);
}

/** A dimension label turned into a field (double-click): Enter applies, Esc cancels. */
function DimInput({ at, value, onDone }: { at: Point; value: string; onDone: (text: string | null) => void }) {
  return (
    <foreignObject x={at.x - DIM_INPUT_W / 2} y={at.y - 11} width={DIM_INPUT_W} height={22}>
      <input
        className="sk-tag-input sk-dim-input"
        defaultValue={value}
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            e.currentTarget.dataset.cancel = "1";
            e.currentTarget.blur();
          }
        }}
        onBlur={(e) => onDone(e.currentTarget.dataset.cancel ? null : e.currentTarget.value)}
      />
    </foreignObject>
  );
}

function SelectionHandles({ shape, v, turning }: { shape: Shape; v: Viewport; turning: boolean }) {
  const pts = shape.kind === "circle" ? [shape.points[1]!] : shapeVertices(shape);
  const b = shapeBounds(shape);
  const lo = toScreen({ x: b.minX, y: b.minY }, v);
  const hi = toScreen({ x: b.maxX, y: b.maxY }, v);
  // A rectangle's corners are its own handles; any other shape gets its box's corners to scale by.
  const box = shape.kind !== "rectangle" && !turning;
  const corners = [lo, { x: hi.x, y: lo.y }, hi, { x: lo.x, y: hi.y }];
  return (
    <g className="sk-handles">
      {box && <rect x={lo.x} y={lo.y} width={hi.x - lo.x} height={hi.y - lo.y} className="sk-scale-box" />}
      {box && corners.map((c, i) => <rect key={`c${i}`} x={c.x - 4} y={c.y - 4} width={8} height={8} className="sk-scale-corner" />)}
      {pts.map((p, i) => {
        const s = toScreen(p, v);
        return <circle key={i} cx={s.x} cy={s.y} r={CORNER_HANDLE_R} />;
      })}
    </g>
  );
}

function Measurements({ shape, v }: { shape: Shape; v: Viewport }) {
  const fmt = useChipLength();
  if (shape.kind === "circle") {
    const [c, e] = shape.points as [Point, Point];
    const at = toScreen(e, v);
    return <Chip at={{ x: at.x, y: at.y - 18 }} text={`⌀ ${fmt(distance(c, e) * 2)}`} />;
  }
  return (
    <g className="sk-measure">
      {shapeEdges(shape).map(([a, b], i) => {
        const text = edgeChipText(shape, i, fmt);
        return <Chip key={i} at={chipPos(a, b, v, { shape, text })} text={text} />;
      })}
    </g>
  );
}

function DraftView({ draft, v }: { draft: Draft; v: Viewport }) {
  const fmt = useChipLength();
  const pts = draft.points;
  if (draft.kind === "polygon") {
    const all = draft.cursor && pts.length ? [...pts, draft.cursor] : pts;
    const s = all.map((p) => toScreen(p, v));
    const fixed = pts.map((p) => toScreen(p, v));
    const angle = all.length >= 3 ? angleAt(all[all.length - 3]!, all[all.length - 2]!, all[all.length - 1]!) : null;
    const corner = all.length >= 3 ? s[s.length - 2]! : null;
    return (
      <g className="sk-draft">
        {fixed.length > 1 && <path d={fixed.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ")} className="sk-draft-line" />}
        {draft.cursor && fixed.length > 0 && <line x1={fixed[fixed.length - 1]!.x} y1={fixed[fixed.length - 1]!.y} x2={s[s.length - 1]!.x} y2={s[s.length - 1]!.y} className="sk-draft-line dashed" />}
        {all.slice(1).map((p, i) => (
          <Chip key={i} at={chipPos(all[i]!, p, v)} text={fmt(distance(all[i]!, p))} live={!!draft.cursor && i === all.length - 2} />
        ))}
        {fixed.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={i === 0 && pts.length >= 3 ? 7 : 3.5} className={i === 0 && pts.length >= 3 ? `sk-draft-start${draft.closes ? " closing" : ""}` : "sk-draft-pt"} />
        ))}
        {corner && angle !== null && (
          <text x={corner.x + 10} y={corner.y + 18} className="sk-angle">
            {`${Math.round(angle)}°`}
          </text>
        )}
      </g>
    );
  }
  const [a, b] = pts as [Point, Point];
  const shape: Shape = { id: "draft", kind: draft.kind, points: draft.kind === "rectangle" ? normaliseRect(a, b) : [a, b], closed: false, edgeLengthsMm: {} };
  if (draft.kind === "rectangle") {
    const [tl, br] = shape.points as [Point, Point];
    const at = toScreen({ x: (tl.x + br.x) / 2, y: br.y }, v);
    return (
      <g>
        <ShapeView shape={shape} v={v} selected={false} />
        <Chip at={{ x: at.x, y: at.y + 16 }} text={`${fmt(br.x - tl.x)} × ${fmt(br.y - tl.y)}`} live />
      </g>
    );
  }
  const sb = toScreen(b, v);
  return (
    <g>
      <ShapeView shape={shape} v={v} selected={false} />
      <Chip at={{ x: sb.x, y: sb.y - 20 }} text={draft.kind === "circle" ? `⌀ ${fmt(distance(a, b) * 2)}` : fmt(distance(a, b))} live />
    </g>
  );
}

/** Figma-style rulers along the canvas's top and left, in the sketch's unit; drag out of one for a guide. */
function Rulers({ v, size, unit, sel }: { v: Viewport; size: { w: number; h: number }; unit: LengthUnit; sel: SnapBox | null }) {
  const R = RULER_PX;
  const top = rulerTicks((R - v.tx) / v.scale, (size.w - v.tx) / v.scale, v.scale);
  const left = rulerTicks((R - v.ty) / v.scale, (size.h - v.ty) / v.scale, v.scale);
  const label = (mm: number) => formatLength(mm, unit, { suffix: false });
  return (
    <svg className="sk-rulers" width={size.w} height={size.h}>
      <rect x={0} y={0} width={size.w} height={R} className="sk-ruler" />
      <rect x={0} y={0} width={R} height={size.h} className="sk-ruler" />
      {sel && (
        <>
          <rect x={sel.x * v.scale + v.tx} y={0} width={Math.max(1, sel.w * v.scale)} height={R} className="sk-ruler-sel" />
          <rect x={0} y={sel.y * v.scale + v.ty} width={R} height={Math.max(1, sel.h * v.scale)} className="sk-ruler-sel" />
        </>
      )}
      {top.minor.map((mm) => {
        const x = mm * v.scale + v.tx;
        return <line key={`tm${mm}`} x1={x} x2={x} y1={R - space[2]} y2={R} className="sk-ruler-tick minor" />;
      })}
      {top.major.map((mm) => {
        const x = mm * v.scale + v.tx;
        return (
          <g key={`tM${mm}`}>
            <line x1={x} x2={x} y1={R - space[2] - space[1]} y2={R} className="sk-ruler-tick" />
            <text x={x + space[1]} y={R - space[3]} className="sk-ruler-label">
              {label(mm)}
            </text>
          </g>
        );
      })}
      {left.minor.map((mm) => {
        const y = mm * v.scale + v.ty;
        return <line key={`lm${mm}`} y1={y} y2={y} x1={R - space[2]} x2={R} className="sk-ruler-tick minor" />;
      })}
      {left.major.map((mm) => {
        const y = mm * v.scale + v.ty;
        return (
          <g key={`lM${mm}`}>
            <line y1={y} y2={y} x1={R - space[2] - space[1]} x2={R} className="sk-ruler-tick" />
            <text x={R - space[3]} y={y + space[1]} transform={`rotate(-90 ${R - space[3]} ${y + space[1]})`} className="sk-ruler-label">
              {label(mm)}
            </text>
          </g>
        );
      })}
      <rect x={0} y={0} width={R} height={R} className="sk-ruler corner" />
    </svg>
  );
}
