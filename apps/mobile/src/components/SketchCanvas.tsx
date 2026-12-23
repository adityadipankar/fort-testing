import { clampObjectStroke, doorGaps, fixtureOpening, fixtureTransform, angleAt, areaKindLabel, snapBox, sketchSnapTargets, type SnapGuide, distance, edgeLength, getObjectType, type LengthUnit, isClosedShape, nearShapeOutline, normaliseRect, objectPosition, type Point, pointInShape, pointOnFixture, type RoomDesign, type Shape, shapeBounds, shapeEdges, type ShapeKind, shapeVertices, snapOrthogonal, toScreen, toWorld, type Viewport, zoomAt } from "@signal/core";
import { useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { PanResponder, Platform, StyleSheet, useWindowDimensions, View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Defs, G, Line, Mask, Path, Pattern, Rect, Text as SvgText } from "react-native-svg";
import { fitAreaCorner, formatRotation, formatTurn, moveFixture, moveFixtureSnapped, moveObject, moveShape, rotateShape, setObjectRotation, shapePivot, snapRotation } from "../lib/surveyOps";
import { chipLength } from "../lib/units";
import { colors, mono, opacity, sans, space, tracking, type, weight } from "../theme";
import { PHOSPHOR } from "./phosphor";

export type Selection = { kind: "object" | "shape" | "fixture" | "annotation"; id: string } | null;
export type Tool = "select" | "draw" | "place";

/** Two taps on the same handle within this long make a double-tap. */
const DOUBLE_TAP_MS = 350;
/** How near (screen px) a dragged or placed door or window has to come to a wall to snap onto it. */
export const FIXTURE_SNAP_PX = space[8];

export interface SketchCanvasProps {
  design: RoomDesign;
  /** The unit measurement chips read in. */
  unit: LengthUnit;
  viewport: Viewport;
  onViewport: (v: Viewport) => void;
  tool: Tool;
  drawTool: Exclude<ShapeKind, never>;
  selection: Selection;
  onSelect: (s: Selection) => void;
  /** A finished edit (drag, vertex move). */
  onChange: (d: RoomDesign) => void;
  /** A new shape was drawn. */
  onShapeDrawn: (shape: Shape) => void;
  /** A tap while placing an object, fixture or note. */
  onPlace: (world: Point) => void;
  /** A measurement chip of the selected shape was tapped. */
  onEdgeTap: (shapeId: string, edgeIndex: number) => void;
  newId: () => string;
  /** The angle label beside a selected object's or area's rotate handle was tapped. */
  onAngleTap?: (s: NonNullable<Selection>) => void;
  /** True while an object is being turned or dragged or a shape reshaped, so the screen can hide its menus. */
  onBusy?: (busy: boolean) => void;
  /** Where the finger is (page coordinates) while an item is dragged; null when the drag ends. */
  onItemDrag?: (item: NonNullable<Selection>, at: Point | null) => void;
  /** An item was dropped at this page point: return true if the screen handled it (dropped on the delete zone). */
  onItemDrop?: (item: NonNullable<Selection>, at: Point) => boolean;
}

const TAP_SLOP = 6;
const HIT = 22;

/**
 * Object symbols have a real size on the plan (a 640 mm circle or square), so
 * they grow and shrink with zoom like the areas do. Area outlines keep a fixed
 * line width. Below a few pixels the symbol stays a visible dot.
 */
const OBJECT_RADIUS_MM = 320;
export function objectRadiusPx(scale: number): number {
  return Math.max(3, OBJECT_RADIUS_MM * scale);
}

interface Gesture {
  mode: "none" | "pan" | "pinch" | "drag-item" | "drag-vertex" | "draw" | "polygon" | "rotate";
  start: Point; // screen
  last: Point; // screen
  moved: boolean;
  startViewport: Viewport;
  pinchStartDist?: number;
  pinchStartMid?: Point;
  item?: Selection;
  vertex?: { shapeId: string; index: number };
  /** Turning an area: the plan as it was and the point it turns about. */
  turn?: { from: RoomDesign; pivot: Point; reach: number };
  /** A touch that began on the angle label: a tap on it edits the angle. */
  angleTap?: NonNullable<Selection>;
  /** The wall a dragged door or window is snapped to, so a new snap ticks once. */
  wall?: string | null;
}

/**
 * The angle label by a rotate handle: fixed size on screen at every zoom, up and to the right of the
 * handle at 45°, so the finger turning it never covers it (Aditya, 2026-12-21).
 */
function anglePill(handle: Point, label: string, big = false) {
  // While turning it grows (Aditya, 2026-12-21): bigger type, taller pill.
  const w = big ? label.length * 10 + 20 : label.length * 7 + 12;
  const h = big ? 32 : 22;
  const d = (ROTATE_HANDLE_R + space[5]) * Math.SQRT1_2;
  return { x: handle.x + d, y: handle.y - d - h, w, h };
}

/** An area's rotate handle sits straight below its middle, under its bottom edge, clear of its menu above. */
const SHAPE_HANDLE_DEG = 180;
function shapeHandle(shape: Shape, view: Viewport): { pivot: Point; reach: number } {
  const pivot = toScreen(shapePivot(shape), view);
  const bottom = toScreen({ x: 0, y: shapeBounds(shape).maxY }, view).y;
  return { pivot, reach: Math.max(bottom - pivot.y, 0) + ROTATE_HANDLE_GAP * 2 };
}

/** A point `reach` from `c` at `deg` clockwise from up. */
function polar(c: Point, reach: number, deg: number): Point {
  const a = (deg * Math.PI) / 180;
  return { x: c.x + reach * Math.sin(a), y: c.y - reach * Math.cos(a) };
}

/** The rotate handle sits this far out from the selection ring, on the side the object faces. */
const ROTATE_HANDLE_GAP = 22;
/** How far an object's rotate handle sits out from its selection ring: three times an area's (Aditya, 2026-12-21). */
const OBJECT_HANDLE_GAP = ROTATE_HANDLE_GAP * 3;
const ROTATE_HANDLE_R = 14;
/** How much room above a selection its rotate handle takes, for menus placed over it. */
export const ROTATE_HANDLE_CLEARANCE = OBJECT_HANDLE_GAP + ROTATE_HANDLE_R * 2 + space[3];
/** The object shadow: many very faint layers spreading out to space[4], so its edge fades softly. */
const SHADOW_LAYERS = [space[1], space[2], space[2] + space[1], space[3], space[3] + space[1], space[4]] as const;
const SHADOW_OPACITY = opacity.faint / 15;

/** Snap ticks. Loaded lazily so a build without the haptics module still runs (it just doesn't tick). */
type HapticsModule = typeof import("expo-haptics");
let haptics: HapticsModule | null | undefined;
function tick(strong: boolean | "medium") {
  if (haptics === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      haptics = require("expo-haptics") as HapticsModule;
    } catch {
      haptics = null;
    }
  }
  try {
    if (strong === "medium") void haptics?.impactAsync(haptics.ImpactFeedbackStyle.Medium);
    else if (strong) void haptics?.impactAsync(haptics.ImpactFeedbackStyle.Light);
    else void haptics?.selectionAsync();
  } catch {
    haptics = null;
  }
}

/** Areas, the same as the web sketch and flowmap (web ui/areaStyle.ts): dash, hatch and outline width in screen px. */
const AREA_DASH = [space[2], space[1] * 1.25];
const AREA_HATCH = { spacing: space[3], stroke: space[1] * 1.5 } as const;
/**
 * One square of the 45° hatch, repeated straight across and down. The web turns a tile of upright
 * lines with patternTransform, but iOS turns only what is inside each tile, which leaves triangles,
 * so the slant is drawn here. Whole points, so tiles meet without a seam. The web's tile clips half
 * of its line, hence half the stroke.
 */
const HATCH_TILE = Math.round(AREA_HATCH.spacing * Math.SQRT2);
const HATCH_PATH = [-HATCH_TILE, 0, HATCH_TILE].map((x) => `M${x},${HATCH_TILE * 1.5}L${x + HATCH_TILE * 2},${-HATCH_TILE / 2}`).join("");
const AREA_STROKE = 1;
/** The area icon beside an area's name. */
const AREA_TAG_ICON = space[5];
/** How far from a wall a door or window still breaks it, in screen px (as on the web). */
const DOOR_ON_EDGE_PX = space[3];

/** The selected object's dashed outline: the same 4 / 2.5 dash as an area's outline. */
const SELECTION_DASH = AREA_DASH;

/** The radius of a selected object's dashed ring: clear of the symbol by a few points (Aditya, 2026-12-21). */
function selectionRing(r: number): number {
  return r + Math.max(4, 7 * (r / 12)) + space[3];
}

/** The selected object's dashed ring radius on screen at this zoom, so the screen can sit its menu just above. */
export function objectSelectionRadius(scale: number): number {
  return selectionRing(objectRadiusPx(scale));
}

/**
 * An object's rotate handle hangs straight below it on screen, like an area's (Aditya, 2026-12-21),
 * whichever way the object faces: a wall object turned 270° would otherwise push it sideways into
 * its neighbours. While turning, it follows the finger round from there.
 */
const OBJECT_HANDLE_DEG = 180;

/** Where a selected object's rotate handle is, on screen; `turn` is how far the current drag has turned it. */
function rotateHandleAt(c: Point, scale: number, turn = 0): Point {
  const r = objectRadiusPx(scale);
  const reach = selectionRing(r) + OBJECT_HANDLE_GAP;
  const a = ((turn + OBJECT_HANDLE_DEG) * Math.PI) / 180;
  return { x: c.x + reach * Math.sin(a), y: c.y - reach * Math.cos(a) };
}

/** Clockwise-from-up angle from a centre to a point, in degrees. */
function bearing(c: Point, pt: Point): number {
  return (Math.atan2(pt.x - c.x, -(pt.y - c.y)) * 180) / Math.PI;
}

/** A shape being drawn; a polygon also carries the alignment guides its next point is on. */
type Draft = { kind: ShapeKind; points: Point[]; cursor?: Point; guides?: SnapGuide[] };

/** How close (screen px) the next polygon point has to come to a line to snap onto it. */
const GUIDE_SNAP_PX = 12;

function edgeMid(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function SketchCanvas(p: SketchCanvasProps) {
  const { design, viewport: v, selection } = p;
  const origin = useRef<Point>({ x: 0, y: 0 });
  const viewRef = useRef<ComponentRef<typeof View>>(null);
  const g = useRef<Gesture | null>(null);
  const [live, setLive] = useState<RoomDesign | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [liveViewport, setLiveViewport] = useState<Viewport | null>(null);
  /** The object being turned by its handle, and the angle it is at, for the readout and the axis. */
  /** Alignment guides for a corner being dragged. */
  const [guides, setGuides] = useState<SnapGuide[]>([]);
  const [rotating, setRotating] = useState<{ id: string; deg: number; from?: number; pivot?: Point; reach?: number } | null>(null);

  const shown = live ?? design;
  const vp = liveViewport ?? v;
  // Latest props and view state for the gesture handlers, updated after render.
  const latest = useRef(p);
  const state = useRef({ shown, vp, draft });
  const { width } = useWindowDimensions();
  const screenW = useRef(width);
  useLayoutEffect(() => {
    latest.current = p;
    state.current = { shown, vp, draft };
    screenW.current = width;
  });

  const props0 = () => latest.current;
  const local = (e: GestureResponderEvent, i = 0): Point => {
    const t = e.nativeEvent.touches[i] ?? e.nativeEvent;
    return { x: t.pageX - origin.current.x, y: t.pageY - origin.current.y };
  };

  /** Topmost thing under a screen point, for the select tool. */
  const hitTest = (pt: Point): Selection => {
    const { shown: d, vp: view } = state.current;
    const near = (w: Point, r = HIT) => distance(toScreen(w, view), pt) <= r;
    const objectHit = Math.max(HIT, objectRadiusPx(view.scale) + 6);
    for (const o of [...d.objects].reverse())
      if (objectPosition(o) && near(objectPosition(o)!, objectHit)) return { kind: "object", id: o.id };
    // The whole door (leaf and swing) or window is clickable, not just its anchor point.
    for (const f of d.sketch.fixtures)
      if (near(f.position) || pointOnFixture(pt, toScreen(f.position, view), f.rotationDeg, f.kind, Math.max(14, (f.widthMm ?? 900) * view.scale), 14, f))
        return { kind: "fixture", id: f.id };
    for (const a of d.sketch.annotations) if (near(a.position)) return { kind: "annotation", id: a.id };
    const w = toWorld(pt, view);
    const tol = 12 / view.scale;
    let best: { id: string; size: number } | null = null;
    for (const s of d.sketch.shapes) {
      if (!pointInShape(w, s) && !nearShapeOutline(w, s, tol)) continue;
      const b = shapeBounds(s);
      const size = (b.maxX - b.minX) * (b.maxY - b.minY);
      if (!best || size < best.size) best = { id: s.id, size };
    }
    return best ? { kind: "shape", id: best.id } : null;
  };

  const selectedShape = (): Shape | undefined => {
    const sel = latest.current.selection;
    return sel?.kind === "shape" ? state.current.shown.sketch.shapes.find((s) => s.id === sel.id) : undefined;
  };

  /**
   * Where the next polygon point goes: onto the horizontal or vertical line of
   * a point already dropped (or of anything else on the sketch) when it comes
   * close, else square to the last point when nearly so.
   */
  const snapPolygonPoint = (w: Point, points: Point[]): { point: Point; guides: SnapGuide[] } => {
    const { shown: d, vp: view } = state.current;
    const targets = [...points.map((pt) => ({ x: pt.x, y: pt.y, w: 0, h: 0 })), ...sketchSnapTargets(d, null)];
    const snap = snapBox({ x: w.x, y: w.y, w: 0, h: 0 }, targets, GUIDE_SNAP_PX / view.scale);
    if (snap.guides.length) return { point: { x: w.x + snap.dx, y: w.y + snap.dy }, guides: snap.guides };
    const prev = points[points.length - 1];
    if (!prev) return { point: w, guides: [] };
    const o = snapOrthogonal(prev, w);
    if (!o.snapped) return { point: w, guides: [] };
    const horiz = o.point.y === prev.y;
    const guide: SnapGuide = horiz
      ? { axis: "y", at: prev.y, from: Math.min(prev.x, o.point.x), to: Math.max(prev.x, o.point.x) }
      : { axis: "x", at: prev.x, from: Math.min(prev.y, o.point.y), to: Math.max(prev.y, o.point.y) };
    return { point: o.point, guides: [guide] };
  };

  /** The selection whose angle label is under a screen point (with a little slop, it is small). */
  const anglePillHit = (pt: Point): NonNullable<Selection> | undefined => {
    const sel = latest.current.selection;
    const view = state.current.vp;
    let handle: Point | undefined;
    let label = "";
    if (sel?.kind === "shape") {
      const shape = state.current.shown.sketch.shapes.find((x) => x.id === sel.id);
      if (!shape) return;
      const h = shapeHandle(shape, view);
      handle = polar(h.pivot, h.reach, SHAPE_HANDLE_DEG);
      label = formatTurn(0);
    } else if (sel?.kind === "object") {
      const o = state.current.shown.objects.find((x) => x.id === sel.id);
      const at = o && !o.locked && objectPosition(o);
      if (!at) return;
      handle = rotateHandleAt(toScreen(at, view), view.scale);
      label = formatRotation(o.rotationDeg ?? 0);
    }
    if (!handle || !sel) return;
    const r = anglePill(handle, label);
    const slop = space[3];
    return pt.x >= r.x - slop && pt.x <= r.x + r.w + slop && pt.y >= r.y - slop && pt.y <= r.y + r.h + slop ? sel : undefined;
  };

  /** The selected, unlocked object whose rotate handle is under a screen point. */
  const rotateHandleHit = (pt: Point): string | undefined => {
    const sel = latest.current.selection;
    if (sel?.kind === "shape") {
      const shape = state.current.shown.sketch.shapes.find((x) => x.id === sel.id);
      if (!shape) return;
      const h = shapeHandle(shape, state.current.vp);
      return distance(polar(h.pivot, h.reach, SHAPE_HANDLE_DEG), pt) <= HIT ? shape.id : undefined;
    }
    if (sel?.kind !== "object") return;
    const o = state.current.shown.objects.find((x) => x.id === sel.id);
    const at = o && !o.locked && objectPosition(o);
    if (!at) return;
    const view = state.current.vp;
    const h = rotateHandleAt(toScreen(at, view), view.scale);
    return distance(h, pt) <= HIT ? o.id : undefined;
  };

  const vertexAt = (pt: Point): { shapeId: string; index: number } | undefined => {
    const s = selectedShape();
    if (!s) return;
    const pts = s.kind === "circle" ? [s.points[1]!] : shapeVertices(s);
    const i = pts.findIndex((w) => distance(toScreen(w, state.current.vp), pt) <= 18);
    if (i < 0) return;
    return { shapeId: s.id, index: s.kind === "circle" ? 1 : i };
  };

  const chipAt = (pt: Point): number | undefined => {
    const s = selectedShape();
    if (!s) return;
    // The whole label is the target: "19'-8 1/4\"" is much wider than "6.00 m".
    const i = shapeEdges(s).findIndex(([a, b], k) => {
      const text = edgeChipText(s, k, props0().unit);
      const at = chipPos(a, b, state.current.vp, text, s, screenW.current);
      return Math.abs(at.x - pt.x) <= Math.max(CHIP_H, chipWidth(text) / 2) && Math.abs(at.y - pt.y) <= CHIP_H;
    });
    return i >= 0 ? i : undefined;
  };

  /** A tap: a measurement chip of the selected shape edits its length, even outside the shape; otherwise select. */
  const tapSelect = (pt: Point, item?: Selection) => {
    const { selection: sel, onEdgeTap, onSelect } = props0();
    const chip = chipAt(pt);
    if (chip !== undefined && sel?.kind === "shape") onEdgeTap(sel.id, chip);
    else onSelect(item ?? null);
  };

  const applyVertex = (d: RoomDesign, vx: { shapeId: string; index: number }, w: Point): RoomDesign => ({
    ...d,
    sketch: {
      ...d.sketch,
      shapes: d.sketch.shapes.map((s) => {
        if (s.id !== vx.shapeId) return s;
        if (s.kind === "rectangle") {
          // Corners 0..3 = TL, TR, BR, BL; move the dragged corner, keep the opposite one.
          const c = shapeVertices(s);
          const opposite = c[(vx.index + 2) % 4]!;
          return { ...s, points: normaliseRect(opposite, w) };
        }
        return { ...s, points: s.points.map((pt, i) => (i === vx.index ? w : pt)) };
      }),
    },
  });

  // PanResponder handlers run only on touch events, never during render, so
  // reading refs in them is safe; the compiler can't see that through create().
  const responder = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          const pt = local(e);
          const props = latest.current;
          const base: Gesture = { mode: "none", start: pt, last: pt, moved: false, startViewport: state.current.vp };
          const pill = props.tool === "select" ? anglePillHit(pt) : undefined;
          const turning = props.tool === "select" && !pill ? rotateHandleHit(pt) : undefined;
          if (pill) {
            base.mode = "none";
            base.angleTap = pill;
          } else if (turning && props.selection?.kind === "shape") {
            const shape = state.current.shown.sketch.shapes.find((x) => x.id === turning)!;
            const h = shapeHandle(shape, state.current.vp);
            base.mode = "rotate";
            base.item = { kind: "shape", id: turning };
            base.turn = { from: props.design, pivot: shapePivot(shape), reach: h.reach };
            setRotating({ id: turning, deg: 0, pivot: shapePivot(shape), reach: h.reach });
            props.onBusy?.(true);
          } else if (turning) {
            base.mode = "rotate";
            base.item = { kind: "object", id: turning };
            const o = state.current.shown.objects.find((x) => x.id === turning);
            setRotating({ id: turning, deg: o?.rotationDeg ?? 0, from: o?.rotationDeg ?? 0 });
            props.onBusy?.(true);
          } else if (props.tool === "select") {
            const vx = vertexAt(pt);
            if (vx) {
              base.mode = "drag-vertex";
              base.vertex = vx;
            }
            else {
              const hit = hitTest(pt);
              const locked = hit?.kind === "object" && state.current.shown.objects.find((o) => o.id === hit.id)?.locked;
              if (hit && locked) {
                // A locked object can be tapped to select it, but a drag on it pans the plan.
                base.mode = "pan";
                base.item = hit;
              } else if (hit) {
                base.mode = "drag-item";
                base.item = hit;
              } else base.mode = "pan";
            }
          } else if (props.tool === "draw") {
            if (props.drawTool === "polygon") base.mode = "polygon";
            else {
              base.mode = "draw";
              const w = toWorld(pt, state.current.vp);
              setDraft({ kind: props.drawTool, points: [w, w] });
            }
          } else {
            base.mode = "pan"; // placing: a tap places, a drag pans
          }
          g.current = base;
        },
        onPanResponderMove: (e) => {
          const cur = g.current;
          if (!cur) return;
          const touches = e.nativeEvent.touches;
          if (touches.length >= 2) {
            const a = local(e, 0);
            const b = local(e, 1);
            const mid = edgeMid(a, b);
            const dist = distance(a, b);
            if (cur.mode !== "pinch") {
              // A second finger ends a drag or a turn: nothing is being moved any more.
              if (cur.mode === "rotate" || ((cur.mode === "drag-item" || cur.mode === "drag-vertex") && cur.moved)) latest.current.onBusy?.(false);
              if (cur.mode === "drag-item" && cur.item && cur.moved) latest.current.onItemDrag?.(cur.item, null);
              setRotating(null);
              setLive(null);
              if (cur.mode === "draw") setDraft(null);
              cur.mode = "pinch";
              cur.pinchStartDist = dist;
              cur.pinchStartMid = mid;
              cur.startViewport = state.current.vp;
              cur.moved = true;
            }
            const zoomed = zoomAt(cur.startViewport, cur.pinchStartMid!, dist / (cur.pinchStartDist || dist));
            setLiveViewport({ ...zoomed, tx: zoomed.tx + mid.x - cur.pinchStartMid!.x, ty: zoomed.ty + mid.y - cur.pinchStartMid!.y });
            return;
          }
          const pt = local(e);
          if (!cur.moved && distance(pt, cur.start) < TAP_SLOP) return;
          if (!cur.moved && (cur.mode === "drag-item" || cur.mode === "drag-vertex")) props0().onBusy?.(true);
          cur.moved = true;
          cur.last = pt;
          const view = state.current.vp;
          const props = latest.current;
          const dx = (pt.x - cur.start.x) / view.scale;
          const dy = (pt.y - cur.start.y) / view.scale;
          switch (cur.mode) {
            case "pan":
              setLiveViewport({ ...cur.startViewport, tx: cur.startViewport.tx + pt.x - cur.start.x, ty: cur.startViewport.ty + pt.y - cur.start.y });
              break;
            case "drag-item": {
              const it = cur.item!;
              const d = props.design;
              const t = e.nativeEvent.touches[0] ?? e.nativeEvent;
              props.onItemDrag?.(it, { x: t.pageX, y: t.pageY });
              if (it.kind === "object") {
                const o = d.objects.find((x) => x.id === it.id);
                const at = o && objectPosition(o);
                if (at)
                  setLive(moveObject(d, it.id, { x: at.x + dx, y: at.y + dy }));
              } else if (it.kind === "fixture") {
                // Doors and windows snap onto the nearest wall and run along it (Aditya, 2026-12-21).
                const f = d.sketch.fixtures.find((x) => x.id === it.id)!;
                const [oa, ob] = fixtureOpening(f);
                const r = moveFixtureSnapped(d, it.id, { x: (oa.x + ob.x) / 2 + dx, y: (oa.y + ob.y) / 2 + dy }, FIXTURE_SNAP_PX / view.scale);
                if (r.wall && r.wall !== cur.wall) tick("medium"); // Medium, Aditya 2026-12-21
                cur.wall = r.wall;
                setLive(r.design);
              } else if (it.kind === "annotation") {
                const a = d.sketch.annotations.find((x) => x.id === it.id)!;
                setLive({
                  ...d,
                  sketch: { ...d.sketch, annotations: d.sketch.annotations.map((x) => (x.id === it.id ? { ...x, position: { x: a.position.x + dx, y: a.position.y + dy } } : x)) },
                });
              } else if (it.kind === "shape") {
                setLive(moveShape(d, it.id, dx, dy));
              }
              break;
            }
            case "rotate": {
              const id = cur.item!.id;
              if (cur.turn) {
                const deg = snapRotation(bearing(toScreen(cur.turn.pivot, view), pt) - SHAPE_HANDLE_DEG);
                if (deg !== rotatingRef.current?.deg) {
                  tick(deg % 45 === 0);
                  setRotating({ id, deg, pivot: cur.turn.pivot, reach: cur.turn.reach });
                  setLive(rotateShape(cur.turn.from, id, deg));
                }
                break;
              }
              const o = props.design.objects.find((x) => x.id === id);
              const at = o && objectPosition(o);
              if (!at) break;
              // Relative to where the turn began: the handle starts below the object whichever way it faces.
              const from = rotatingRef.current?.from ?? o.rotationDeg ?? 0;
              const deg = snapRotation(from + bearing(toScreen(at, view), pt) - OBJECT_HANDLE_DEG);
              if (deg !== rotatingRef.current?.deg) {
                // A firmer tick on right angles and diagonals, a light one on each step.
                tick(deg % 45 === 0);
                setRotating({ id, deg, from });
                setLive(setObjectRotation(props.design, id, deg));
              }
              break;
            }
            case "drag-vertex": {
              // A dragged corner lines up with the other corners and with what else is on the sketch.
              const w = toWorld(pt, view);
              const snap = snapBox({ x: w.x, y: w.y, w: 0, h: 0 }, sketchSnapTargets(props.design, null, cur.vertex), GUIDE_SNAP_PX / view.scale);
              const key = snap.guides.map((gd) => `${gd.axis}${gd.at}`).join();
              if (key && key !== guideKey.current) tick(false);
              guideKey.current = key;
              setGuides(snap.guides);
              setLive(applyVertex(props.design, cur.vertex!, { x: w.x + snap.dx, y: w.y + snap.dy }));
              break;
            }
            case "draw":
              setDraft((dr) => (dr ? { ...dr, points: [dr.points[0]!, toWorld(pt, view)] } : dr));
              break;
            case "polygon":
              {
                const pts = draftRef.current?.points ?? [];
                const snapped = snapPolygonPoint(toWorld(pt, view), pts);
                const key = snapped.guides.map((gd) => `${gd.axis}${gd.at}`).join();
                if (key && key !== guideKey.current) tick(false);
                guideKey.current = key;
                setDraft({ kind: "polygon", points: pts, cursor: snapped.point, guides: snapped.guides });
              }
              break;
          }
        },
        onPanResponderRelease: (e) => {
          const cur = g.current;
          g.current = null;
          if (!cur) return;
          if (cur.mode === "rotate" || ((cur.mode === "drag-item" || cur.mode === "drag-vertex") && cur.moved)) latest.current.onBusy?.(false);
          const props = latest.current;
          const view = state.current.vp;
          const pt = cur.moved ? cur.last : cur.start;
          if (cur.mode === "pinch" || cur.mode === "pan") {
            if (liveViewportRef.current) props.onViewport(liveViewportRef.current);
            setLiveViewport(null);
            if (!cur.moved) {
              if (props.tool === "place") props.onPlace(toWorld(pt, view));
              else if (props.tool === "select") tapSelect(pt, cur.item);
            }
            return;
          }
          if (cur.angleTap) {
            if (!cur.moved) props.onAngleTap?.(cur.angleTap);
            return;
          }
          if (cur.mode === "rotate") {
            if (liveRef.current) props.onChange(liveRef.current);
            setLive(null);
            setRotating(null);
            return;
          }
          if (cur.mode === "drag-item" || cur.mode === "drag-vertex") {
            setGuides([]);
            guideKey.current = "";
            if (cur.mode === "drag-item" && cur.moved && cur.item) {
              props.onItemDrag?.(cur.item, null);
              if (props.onItemDrop?.(cur.item, { x: cur.last.x + origin.current.x, y: cur.last.y + origin.current.y })) {
                setLive(null);
                return;
              }
            }
            if (cur.moved && liveRef.current) props.onChange(liveRef.current);
            else if (cur.mode === "drag-vertex" && cur.vertex) {
              // A double-tap on a corner handle of a rectangle area snaps that corner to the objects inside.
              const vx = cur.vertex;
              const prev = lastVertexTap.current;
              const now = e.nativeEvent.timestamp;
              if (prev && prev.shapeId === vx.shapeId && prev.index === vx.index && now - prev.at < DOUBLE_TAP_MS) {
                lastVertexTap.current = null;
                const next = fitAreaCorner(props.design, vx.shapeId, vx.index);
                if (next !== props.design) props.onChange(next);
              } else lastVertexTap.current = { ...vx, at: now };
            } else if (cur.mode === "drag-item") {
              tapSelect(pt, cur.item);
            }
            setLive(null);
            return;
          }
          if (cur.mode === "draw") {
            const dr = draftRef.current;
            setDraft(null);
            if (!dr || !cur.moved) return;
            const [a, b] = dr.points as [Point, Point];
            if (distance(toScreen(a, view), toScreen(b, view)) < 12) return;
            const points = dr.kind === "rectangle" ? normaliseRect(a, b) : [a, b];
            props.onShapeDrawn({ id: props.newId(), kind: dr.kind, points, closed: false, edgeLengthsMm: {} });
            return;
          }
          if (cur.mode === "polygon") {
            const dr = draftRef.current ?? { kind: "polygon" as const, points: [] };
            const w = toWorld(pt, view);
            const first = dr.points[0];
            if (first && dr.points.length >= 3 && distance(toScreen(first, view), pt) <= HIT) {
              setDraft(null);
              props.onShapeDrawn({ id: props.newId(), kind: "polygon", points: dr.points, closed: true, edgeLengthsMm: {} });
              return;
            }
            const next = snapPolygonPoint(w, dr.points).point;
            guideKey.current = "";
            setDraft({ kind: "polygon", points: [...dr.points, next] });
          }
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const liveRef = useRef(live);
  const rotatingRef = useRef(rotating);

  const lastVertexTap = useRef<{ shapeId: string; index: number; at: number } | null>(null);
  const draftRef = useRef(draft);
  const guideKey = useRef("");
  const liveViewportRef = useRef(liveViewport);
  useLayoutEffect(() => {
    liveRef.current = live;
    rotatingRef.current = rotating;
    draftRef.current = draft;
    liveViewportRef.current = liveViewport;
  });

  // The drawing is sized in numbers, not "100%": on iOS a percentage kept the first (portrait)
  // size after the sketch turned to landscape, so the dot grid stopped halfway across.
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    setBox((b) => (b && b.w === w && b.h === h ? b : { w, h }));
    viewRef.current?.measureInWindow((x, y) => (origin.current = { x, y }));
  };

  // Mouse wheel zoom for the web preview.
  const webProps =
    Platform.OS === "web"
      ? {
          onWheel: (e: { deltaY: number; nativeEvent: { offsetX?: number; offsetY?: number }; preventDefault?: () => void }) => {
            const focus = { x: e.nativeEvent.offsetX ?? 0, y: e.nativeEvent.offsetY ?? 0 };
            latest.current.onViewport(zoomAt(latest.current.viewport, focus, e.deltaY < 0 ? 1.1 : 1 / 1.1));
          },
        }
      : {};

  const selShape = selection?.kind === "shape" ? shown.sketch.shapes.find((s) => s.id === selection.id) : undefined;
  const doorGapLines = doorGaps(shown.sketch, DOOR_ON_EDGE_PX / vp.scale).map(([a, b]) => [toScreen(a, vp), toScreen(b, vp)] as const);

  return (
    <View ref={viewRef} style={StyleSheet.absoluteFill} onLayout={onLayout} {...responder.panHandlers} {...webProps}>
      <Svg width={box?.w ?? "100%"} height={box?.h ?? "100%"}>
        <Defs>
          {/* An area's faint fill and 45° hatch, the same as the web sketch and flowmap (web ui/areaStyle.ts). */}
          <Pattern id="hatch" width={HATCH_TILE} height={HATCH_TILE} patternUnits="userSpaceOnUse">
            <Rect width={HATCH_TILE} height={HATCH_TILE} fill={colors.borderStrong} fillOpacity={opacity.faint} />
            <Path d={HATCH_PATH} fill="none" stroke={colors.borderStrong} strokeOpacity={opacity.faint} strokeWidth={AREA_HATCH.stroke / 2} />
          </Pattern>
          {/* Walls break under doors and windows, as on an architect's plan. */}
          {doorGapLines.length > 0 && (
            <Mask id="doorGaps" maskUnits="userSpaceOnUse" x={-1e5} y={-1e5} width={2e5} height={2e5}>
              <Rect x={-1e5} y={-1e5} width={2e5} height={2e5} fill="white" />
              {doorGapLines.map(([a, b], i) => (
                <Line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="black" strokeWidth={space[3]} strokeLinecap="butt" />
              ))}
            </Mask>
          )}
          {/* The dot grid behind the plan, the same as the web canvases: fixed to the screen. */}
          <Pattern id="dots" width={space[5]} height={space[5]} patternUnits="userSpaceOnUse">
            <Circle cx={space[5] / 2} cy={space[5] / 2} r={1} fill={colors.mapGrid} />
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width={box?.w ?? "100%"} height={box?.h ?? "100%"} fill="url(#dots)" />

        <G mask={doorGapLines.length ? "url(#doorGaps)" : undefined}>
          {shown.sketch.shapes.map((s) => (
            <ShapeView key={s.id} shape={s} v={vp} area={shown.areas.some((a) => a.shapeId === s.id)} selected={s.id === selShape?.id} />
          ))}
        </G>
        {shown.areas.map((a) => {
          const s = shown.sketch.shapes.find((x) => x.id === a.shapeId);
          if (!s) return null;
          const b = shapeBounds(s);
          const pos = toScreen({ x: b.minX, y: b.minY }, vp);
          const kind = areaKindLabel(a.kind);
          const label = (a.name.trim().toLowerCase() === kind.toLowerCase() || !a.name.trim() ? kind : a.name).toUpperCase();
          // As on the web: the area icon and its name in caption caps, no fill; green when selected.
          const tone = s.id === selShape?.id ? colors.brand : colors.text;
          const icon = AREA_TAG_ICON / 256;
          return (
            <G key={a.id}>
              <Path d={PHOSPHOR.room} fill={tone} transform={`translate(${pos.x} ${pos.y - AREA_TAG_ICON - space[2]}) scale(${icon})`} />
              <SvgText x={pos.x + AREA_TAG_ICON + space[2]} y={pos.y - space[2] - space[1]} fontSize={type.caption} fontFamily={sans} letterSpacing={tracking.wide} fontWeight={weight.semibold} fill={tone}>
                {label}
              </SvgText>
            </G>
          );
        })}

        {shown.sketch.fixtures.map((f) => {
          const c = toScreen(f.position, vp);
          const w = Math.max(14, (f.widthMm ?? 900) * vp.scale);
          const sel = selection?.kind === "fixture" && selection.id === f.id;
          return (
            <G key={f.id} transform={fixtureTransform(f, c, w)}>
              {f.kind === "door" ? (
                <>
                  <Path d={`M${c.x},${c.y - 4} v8 M${c.x + w},${c.y - 4} v8`} stroke={sel ? colors.brand : colors.text} strokeWidth={2} fill="none" />
                  <Path d={`M${c.x + w},${c.y} a${w},${w} 0 0,1 ${-w},${w}`} stroke={sel ? colors.brand : colors.text} strokeWidth={1} fill="none" />
                  <Rect x={c.x - 4} y={c.y} width={4} height={w} fill={colors.surface} stroke={sel ? colors.brand : colors.text} strokeWidth={2} />
                </>
              ) : (
                <>
                  <Path d={`M${c.x - w / 2},${c.y - 4} v8 M${c.x + w / 2},${c.y - 4} v8`} stroke={sel ? colors.brand : colors.text} strokeWidth={2} fill="none" />
                  <Path d={`M${c.x - w / 2},${c.y - 4} h${w} M${c.x - w / 2},${c.y + 4} h${w} M${c.x - w / 2},${c.y} h${w}`} stroke={sel ? colors.brand : colors.text} strokeWidth={1} fill="none" />
                </>
              )}
            </G>
          );
        })}

        {shown.sketch.annotations.map((a) => {
          const c = toScreen(a.position, vp);
          const sel = selection?.kind === "annotation" && selection.id === a.id;
          return a.kind === "info" ? (
            <G key={a.id}>
              <Circle cx={c.x} cy={c.y} r={10} fill={colors.surface} stroke={sel ? colors.brand : colors.textMuted} strokeWidth={sel ? 2 : 1.2} />
              <SvgText x={c.x} y={c.y + 4} fontSize={12} fontWeight="700" textAnchor="middle" fill={colors.textMuted}>
                i
              </SvgText>
            </G>
          ) : (
            <G key={a.id}>
              {sel && <Rect x={c.x - 4} y={c.y - 14} width={a.text.length * 7 + 8} height={20} fill="none" stroke={colors.brand} strokeDasharray="3 2" />}
              <SvgText x={c.x} y={c.y} fontSize={13} fill={colors.text}>
                {a.text}
              </SvgText>
            </G>
          );
        })}

        {shown.objects.map((o) => {
          const at = objectPosition(o);
          if (!at) return null;
          const c = toScreen(at, vp);
          const sel = selection?.kind === "object" && selection.id === o.id;
          const type = getObjectType(o.objectType);
          const prefix = type?.refPrefix ?? o.ref.split("-")[0] ?? "";
          const square = o.mount === "floor";
          const wall = o.mount === "wall";
          const r = objectRadiusPx(vp.scale);
          const k = r / 12; // drawn at 12 px radius, scaled with zoom
          const showText = r >= 7;
          const deg = o.rotationDeg ?? 0;
          const turning = rotating?.id === o.id;
          const handle = sel && !o.locked ? rotateHandleAt(c, vp.scale, turning ? deg - (rotating?.from ?? deg) : 0) : null;
          const ring = selectionRing(r);
          // The outline thins as the plan zooms out and thickens as it zooms in, within 1–3 px, as on the web.
          const sw = clampObjectStroke(k * 2.5);
          return (
            <G key={o.id}>
              {turning && (
                // The axis it faces along, across the whole plan, so the angle reads against everything else.
                <Line
                  x1={c.x - 4000 * Math.sin((deg * Math.PI) / 180)}
                  y1={c.y + 4000 * Math.cos((deg * Math.PI) / 180)}
                  x2={c.x + 4000 * Math.sin((deg * Math.PI) / 180)}
                  y2={c.y - 4000 * Math.cos((deg * Math.PI) / 180)}
                  stroke={colors.brand}
                  strokeOpacity={opacity.muted}
                  strokeWidth={1}
                  strokeDasharray={[6, 4]}
                />
              )}
              {/* Dashed like an area's outline (Aditya, 2026-12-21), and so is the line to the rotate handle. */}
              {sel && <Circle cx={c.x} cy={c.y} r={ring} fill="none" stroke={colors.brand} strokeWidth={1.5} strokeDasharray={SELECTION_DASH} />}
              {/* A soft shadow under the symbol: the shadow token's offset, spread in a few faint layers. */}
              <G transform={`translate(0 ${space[1] * k}) rotate(${deg} ${c.x} ${c.y})`} pointerEvents="none">
                {SHADOW_LAYERS.map((grow) =>
                  square ? (
                    <Rect key={grow} x={c.x - r - grow * k} y={c.y - r - grow * k} width={(r + grow * k) * 2} height={(r + grow * k) * 2} rx={grow * k} fill={colors.shadow} fillOpacity={SHADOW_OPACITY} />
                  ) : (
                    <Circle key={grow} cx={c.x} cy={c.y} r={r + grow * k} fill={colors.shadow} fillOpacity={SHADOW_OPACITY} />
                  ),
                )}
              </G>
              {/* Always a transform, even at 0°: react-native-svg keeps a removed transform, so an object
                  turned and turned back drew its symbol rotated about its old centre once the plan moved. */}
              <G transform={`rotate(${deg} ${c.x} ${c.y})`}>
                {square ? (
                  <Rect x={c.x - r} y={c.y - r} width={r * 2} height={r * 2} fill={colors.surface} stroke={sel ? colors.brand : colors.text} strokeWidth={sw} />
                ) : (
                  <Circle cx={c.x} cy={c.y} r={r} fill={colors.surface} stroke={sel ? colors.brand : colors.text} strokeWidth={sw} />
                )}
                {wall && <Path d={`M${c.x + r},${c.y} h${5 * k} M${c.x + r + 5 * k},${c.y - 6 * k} v${12 * k}`} stroke={sel ? colors.brand : colors.text} strokeWidth={sw} />}
                {/* Which way it faces, once turned. */}
                {!!deg && !wall && <Path d={`M${c.x - 3 * k},${c.y - r - 1} L${c.x},${c.y - r - 5 * k} L${c.x + 3 * k},${c.y - r - 1} Z`} fill={sel ? colors.brand : colors.text} />}
              </G>
              {handle && (
                <G>
                  <Line x1={c.x + (ring / (ring + OBJECT_HANDLE_GAP)) * (handle.x - c.x)} y1={c.y + (ring / (ring + OBJECT_HANDLE_GAP)) * (handle.y - c.y)} x2={handle.x} y2={handle.y} stroke={colors.brand} strokeWidth={1} strokeDasharray={SELECTION_DASH} />
                  <RotateHandle at={handle} />
                </G>
              )}
              {handle && <AnglePill at={handle} label={formatRotation(deg)} active={turning} />}
              {showText && (
                <SvgText x={c.x} y={c.y + 3.5 * k} fontSize={9 * k} fontFamily={mono} textAnchor="middle" fill={colors.text}>
                  {prefix}
                </SvgText>
              )}
              {o.locked && (
                <G>
                  <Circle cx={c.x + r * 0.92} cy={c.y - r * 0.92} r={7} fill={colors.surface} stroke={colors.textMuted} strokeWidth={0.8} />
                  <Path
                    d={`M${c.x + r * 0.92 - 3},${c.y - r * 0.92} h6 v4 h-6 z M${c.x + r * 0.92 - 1.5},${c.y - r * 0.92} v-1.5 a1.5,1.5 0 0 1 3,0 v1.5`}
                    fill="none"
                    stroke={colors.text}
                    strokeWidth={0.9}
                  />
                </G>
              )}
              {sel && (
                // The reference sits to the right of the ring, leaving above it for the menu and below for the handle.
                <SvgText x={c.x + ring + space[3]} y={c.y + 3.5} fontSize={10} fontFamily={mono} textAnchor="start" fill={colors.brand}>
                  {o.ref}
                </SvgText>
              )}
            </G>
          );
        })}

        {guides.length > 0 && <GuideLines guides={guides} v={vp} />}
        {selShape && <SelectionHandles shape={selShape} v={vp} />}
        {selShape && (() => {
          // The area's rotate handle, and while turning, its axis across the screen and how far it has turned.
          const turningShape = rotating && rotating.id === selShape.id && rotating.pivot ? rotating : null;
          const h = turningShape ? { pivot: toScreen(turningShape.pivot!, vp), reach: turningShape.reach! } : shapeHandle(selShape, vp);
          const deg = turningShape?.deg ?? 0;
          const at = polar(h.pivot, h.reach, deg + SHAPE_HANDLE_DEG);
          const far = 4000;
          const a = polar(h.pivot, far, deg);
          const b = polar(h.pivot, -far, deg);
          const label = formatTurn(deg);
          return (
            <G pointerEvents="none">
              {turningShape && <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={colors.brand} strokeOpacity={opacity.muted} strokeWidth={1} strokeDasharray={[6, 4]} />}
              <Line x1={polar(h.pivot, h.reach - ROTATE_HANDLE_GAP, deg + SHAPE_HANDLE_DEG).x} y1={polar(h.pivot, h.reach - ROTATE_HANDLE_GAP, deg + SHAPE_HANDLE_DEG).y} x2={at.x} y2={at.y} stroke={colors.brand} strokeWidth={1} />
              <RotateHandle at={at} />
              <AnglePill at={at} label={label} active={!!turningShape} />
            </G>
          );
        })()}
        {selShape && <Measurements shape={selShape} v={vp} unit={p.unit} width={width} />}
        {draft?.kind === "polygon" && <PolygonGuides draft={draft} v={vp} />}
        {draft && <DraftView draft={draft} v={vp} unit={p.unit} />}
      </Svg>
    </View>
  );
}

/**
 * Where an edge's length label goes: off the middle of the edge, on the side
 * outside the shape when it is closed, and far enough out that
 * the whole label clears the line, whichever way the edge runs. A label that
 * would run off the side of the screen (width) goes on the inside instead.
 */
function chipPos(a: Point, b: Point, v: Viewport, text = "", shape?: Shape, width?: number): Point {
  const sa = toScreen(a, v);
  const sb = toScreen(b, v);
  const m = edgeMid(sa, sb);
  const len = Math.max(1, distance(sa, sb));
  let nx = -(sb.y - sa.y) / len;
  let ny = -(sa.x - sb.x) / len;
  if (shape && isClosedShape(shape)) {
    // Outward: a step off the edge's middle that lands inside the shape means the other side.
    if (pointInShape(toWorld({ x: m.x + nx * space[2], y: m.y + ny * space[2] }, v), shape)) {
      nx = -nx;
      ny = -ny;
    }
  }
  const off = Math.abs(nx) * (chipWidth(text) / 2) + Math.abs(ny) * (CHIP_H / 2) + space[3];
  const x = m.x + nx * off;
  const half = chipWidth(text) / 2;
  const onScreen = (cx: number) => cx - half >= 0 && cx + half <= (width ?? Infinity);
  const side = width !== undefined && !onScreen(x) && onScreen(m.x - nx * off) ? -1 : 1;
  return { x: m.x + nx * off * side, y: m.y + ny * off * side };
}

/** Length labels are a fixed size on screen, so they read the same at every zoom. */
const CHIP_H = 18;
function chipWidth(text: string): number {
  return text.length * 6.8 + 10;
}

function edgeChipText(shape: Shape, i: number, unit: LengthUnit): string {
  const len = edgeLength(shape, i);
  return `${chipLength(len.mm, unit)}${len.measured ? "" : "~"}`;
}

function ChipSvg({ at, text, live }: { at: Point; text: string; live?: boolean }) {
  const w = chipWidth(text);
  return (
    <G>
      <Rect x={at.x - w / 2} y={at.y - CHIP_H / 2} width={w} height={CHIP_H} rx={4} fill={live ? colors.dark : colors.inkSoft} />
      <SvgText x={at.x} y={at.y + 4} fontSize={11} fontFamily={mono} textAnchor="middle" fill={live ? colors.onBrand : colors.ink}>
        {text}
      </SvgText>
    </G>
  );
}

/** A drawn outline. Areas are hatched; a plain object (a table, a pillar) is just its outline. */
/**
 * A drawn outline, as on the web sketch: an area has a 1 px dashed outline, a faint fill and a hatch,
 * with square corners; a plain object (a table, a pillar) is just its solid outline. Green when selected.
 */
function ShapeView({ shape, v, selected, area = true }: { shape: Shape; v: Viewport; selected: boolean; area?: boolean }) {
  const isArea = area && (isClosedShape(shape) || shape.kind === "circle");
  const look = {
    fill: isArea ? "url(#hatch)" : "none",
    stroke: selected ? colors.brand : isArea ? colors.borderStrong : colors.text,
    strokeWidth: selected ? AREA_STROKE * 2 : AREA_STROKE,
    strokeDasharray: isArea ? AREA_DASH : undefined,
    strokeLinejoin: "miter" as const,
  };
  if (shape.kind === "circle") {
    const [c, e] = shape.points as [Point, Point];
    const sc = toScreen(c, v);
    return <Circle cx={sc.x} cy={sc.y} r={distance(c, e) * v.scale} {...look} />;
  }
  const pts = shapeVertices(shape).map((p) => toScreen(p, v));
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ") + (isClosedShape(shape) ? " Z" : "");
  return <Path d={d} {...look} fill={isClosedShape(shape) ? look.fill : "none"} />;
}

function SelectionHandles({ shape, v }: { shape: Shape; v: Viewport }) {
  const pts = shape.kind === "circle" ? [shape.points[1]!] : shapeVertices(shape);
  return (
    <G>
      {pts.map((p, i) => {
        const s = toScreen(p, v);
        return <Circle key={i} cx={s.x} cy={s.y} r={6} fill={colors.brand} stroke={colors.onBrand} strokeWidth={1.5} />;
      })}
    </G>
  );
}

function Measurements({ shape, v, unit, width }: { shape: Shape; v: Viewport; unit: LengthUnit; width: number }) {
  if (shape.kind === "circle") {
    const [c, e] = shape.points as [Point, Point];
    const at = toScreen(e, v);
    return <ChipSvg at={{ x: at.x, y: at.y - 18 }} text={`⌀ ${chipLength(distance(c, e) * 2, unit)}`} />;
  }
  return (
    <G>
      {shapeEdges(shape).map(([a, b], i) => {
        const text = edgeChipText(shape, i, unit);
        return <ChipSvg key={i} at={chipPos(a, b, v, text, shape, width)} text={text} />;
      })}
    </G>
  );
}

/** The angle beside a rotate handle; big and green while turning, light (and tappable to type an angle) otherwise. */
function AnglePill({ at, label, active }: { at: Point; label: string; active: boolean }) {
  const r = anglePill(at, label, active);
  return (
    <G pointerEvents="none">
      {/* While turning: green, bigger, so it stands out above the finger. */}
      <Rect x={r.x} y={r.y} width={r.w} height={r.h} rx={r.h / 2} fill={active ? colors.brand : colors.surface} stroke={active ? colors.brand : colors.border} strokeWidth={1} />
      <SvgText x={r.x + r.w / 2} y={r.y + r.h / 2 + (active ? 6 : 4)} fontSize={active ? 17 : 12} fontWeight={active ? "600" : undefined} fontFamily={mono} textAnchor="middle" fill={active ? colors.onBrand : colors.text}>
        {label}
      </SvgText>
    </G>
  );
}

/** The handle held to rotate: a solid brand-green disc, no outline, its turn arrow in the canvas colour (light and dark). */
function RotateHandle({ at }: { at: Point }) {
  return (
    <G pointerEvents="none">
      <Circle cx={at.x} cy={at.y + space[1]} r={ROTATE_HANDLE_R + 1} fill={colors.shadow} fillOpacity={opacity.faint} />
      <Circle cx={at.x} cy={at.y} r={ROTATE_HANDLE_R} fill={colors.brand} />
      <Path
        d={`M${at.x + 6},${at.y} a6,6 0 1 1 -1.8,-4.3 M${at.x + 4.6},${at.y - 7} v3.4 h-3.4`}
        fill="none"
        stroke={colors.canvas}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </G>
  );
}

/** Faint horizontal and vertical lines through every point dropped, and the ones the next point is on, stronger. */
function PolygonGuides({ draft, v }: { draft: Draft; v: Viewport }) {
  const far = 4000;
  return (
    <G pointerEvents="none">
      {draft.points.map((w, i) => {
        const s = toScreen(w, v);
        return (
          <G key={i}>
            <Line x1={s.x - far} y1={s.y} x2={s.x + far} y2={s.y} stroke={colors.brand} strokeOpacity={opacity.faint * 2} strokeWidth={1} />
            <Line x1={s.x} y1={s.y - far} x2={s.x} y2={s.y + far} stroke={colors.brand} strokeOpacity={opacity.faint * 2} strokeWidth={1} />
          </G>
        );
      })}
      <GuideLines guides={draft.guides ?? []} v={v} />
    </G>
  );
}

/** Alignment guides a point has snapped to, as dashed lines across the screen. */
function GuideLines({ guides, v }: { guides: SnapGuide[]; v: Viewport }) {
  const far = 4000;
  return (
    <G pointerEvents="none">
      {guides.map((gd, i) => {
        const a = toScreen(gd.axis === "x" ? { x: gd.at, y: 0 } : { x: 0, y: gd.at }, v);
        return gd.axis === "x" ? (
          <Line key={i} x1={a.x} y1={-far} x2={a.x} y2={far} stroke={colors.brand} strokeOpacity={opacity.soft} strokeWidth={1} strokeDasharray={[6, 4]} />
        ) : (
          <Line key={i} x1={-far} y1={a.y} x2={far} y2={a.y} stroke={colors.brand} strokeOpacity={opacity.soft} strokeWidth={1} strokeDasharray={[6, 4]} />
        );
      })}
    </G>
  );
}

function DraftView({ draft, v, unit }: { draft: Draft; v: Viewport; unit: LengthUnit }) {
  const pts = draft.points;
  if (draft.kind === "polygon") {
    const all = draft.cursor ? [...pts, draft.cursor] : pts;
    const s = all.map((p) => toScreen(p, v));
    const fixed = pts.map((p) => toScreen(p, v));
    const angle = all.length >= 3 ? angleAt(all[all.length - 3]!, all[all.length - 2]!, all[all.length - 1]!) : null;
    const corner = all.length >= 3 ? s[s.length - 2]! : null;
    return (
      <G>
        {fixed.length > 1 && <Path d={fixed.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ")} stroke={colors.ink} strokeWidth={1.5} fill="none" />}
        {draft.cursor && fixed.length > 0 && (
          <Line x1={fixed[fixed.length - 1]!.x} y1={fixed[fixed.length - 1]!.y} x2={s[s.length - 1]!.x} y2={s[s.length - 1]!.y} stroke={colors.ink} strokeWidth={1.5} strokeDasharray="4 3" />
        )}
        {all.slice(1).map((p, i) => (
          <ChipSvg key={i} at={chipPos(all[i]!, p, v)} text={chipLength(distance(all[i]!, p), unit)} live={!!draft.cursor && i === all.length - 2} />
        ))}
        {fixed.map((p, i) => (
          <Circle key={i} cx={p.x} cy={p.y} r={i === 0 && pts.length >= 3 ? 8 : 4} fill={i === 0 && pts.length >= 3 ? colors.surface : colors.ink} stroke={colors.ink} strokeWidth={1.5} />
        ))}
        {draft.cursor && <Circle cx={s[s.length - 1]!.x} cy={s[s.length - 1]!.y} r={22} fill={colors.ink} opacity={0.12} />}
        {corner && angle !== null && (
          <SvgText x={corner.x + 10} y={corner.y + 18} fontSize={11} fontFamily={mono} fill={colors.ink}>
            {`${Math.round(angle)}°`}
          </SvgText>
        )}
      </G>
    );
  }
  const [a, b] = pts as [Point, Point];
  const shape: Shape = { id: "draft", kind: draft.kind, points: draft.kind === "rectangle" ? normaliseRect(a, b) : [a, b], closed: false, edgeLengthsMm: {} };
  if (draft.kind === "rectangle") {
    const [tl, br] = shape.points as [Point, Point];
    const w = chipLength(br.x - tl.x, unit);
    const h = chipLength(br.y - tl.y, unit);
    const at = toScreen({ x: (tl.x + br.x) / 2, y: br.y }, v);
    return (
      <G>
        <ShapeView shape={shape} v={v} selected={false} />
        <ChipSvg at={{ x: at.x, y: at.y + 16 }} text={`${w} × ${h}`} live />
      </G>
    );
  }
  const sb = toScreen(b, v);
  return (
    <G>
      <ShapeView shape={shape} v={v} selected={false} />
      <ChipSvg at={{ x: sb.x, y: sb.y - 20 }} text={draft.kind === "circle" ? `⌀ ${chipLength(distance(a, b) * 2, unit)}` : chipLength(distance(a, b), unit)} live />
    </G>
  );
}
