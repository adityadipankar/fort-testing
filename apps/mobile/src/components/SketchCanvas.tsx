import { angleAt, areaKindLabel, distance, edgeLength, formatMetres, getObjectType, isClosedShape, nearShapeOutline, normaliseRect, objectPosition, type Point, pointInShape, pointOnFixture, type RoomDesign, type Shape, shapeBounds, shapeEdges, type ShapeKind, shapeVertices, snapOrthogonal, toScreen, toWorld, type Viewport, zoomAt } from "@signal/core";
import { useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { PanResponder, Platform, StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Defs, G, Line, Path, Pattern, Rect, Text as SvgText } from "react-native-svg";
import { fitAreaCorner, moveFixture, moveObject, moveShape } from "../lib/surveyOps";
import { colors, mono } from "../theme";

export type Selection = { kind: "object" | "shape" | "fixture" | "annotation"; id: string } | null;
export type Tool = "select" | "draw" | "place";

/** Two taps on the same handle within this long make a double-tap. */
const DOUBLE_TAP_MS = 350;

export interface SketchCanvasProps {
  design: RoomDesign;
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
  mode: "none" | "pan" | "pinch" | "drag-item" | "drag-vertex" | "draw" | "polygon";
  start: Point; // screen
  last: Point; // screen
  moved: boolean;
  startViewport: Viewport;
  pinchStartDist?: number;
  pinchStartMid?: Point;
  item?: Selection;
  vertex?: { shapeId: string; index: number };
}

function edgeMid(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function SketchCanvas(p: SketchCanvasProps) {
  const { design, viewport: v, selection } = p;
  const origin = useRef<Point>({ x: 0, y: 0 });
  const viewRef = useRef<ComponentRef<typeof View>>(null);
  const g = useRef<Gesture | null>(null);
  const [live, setLive] = useState<RoomDesign | null>(null);
  const [draft, setDraft] = useState<{ kind: ShapeKind; points: Point[]; cursor?: Point } | null>(null);
  const [liveViewport, setLiveViewport] = useState<Viewport | null>(null);

  const shown = live ?? design;
  const vp = liveViewport ?? v;
  // Latest props and view state for the gesture handlers, updated after render.
  const latest = useRef(p);
  const state = useRef({ shown, vp, draft });
  useLayoutEffect(() => {
    latest.current = p;
    state.current = { shown, vp, draft };
  });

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
      if (near(f.position) || pointOnFixture(pt, toScreen(f.position, view), f.rotationDeg, f.kind, Math.max(14, (f.widthMm ?? 900) * view.scale), 14))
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
    const i = shapeEdges(s).findIndex(([a, b]) => distance(chipPos(a, b, state.current.vp), pt) <= 18);
    return i >= 0 ? i : undefined;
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
          if (props.tool === "select") {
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
              if (it.kind === "object") {
                const o = d.objects.find((x) => x.id === it.id);
                const at = o && objectPosition(o);
                if (at)
                  setLive(moveObject(d, it.id, { x: at.x + dx, y: at.y + dy }));
              } else if (it.kind === "fixture") {
                const f = d.sketch.fixtures.find((x) => x.id === it.id)!;
                setLive(moveFixture(d, it.id, { x: f.position.x + dx, y: f.position.y + dy }));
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
            case "drag-vertex":
              setLive(applyVertex(props.design, cur.vertex!, toWorld(pt, view)));
              break;
            case "draw":
              setDraft((dr) => (dr ? { ...dr, points: [dr.points[0]!, toWorld(pt, view)] } : dr));
              break;
            case "polygon":
              setDraft((dr) => {
                const w = toWorld(pt, view);
                const prev = dr?.points[dr.points.length - 1];
                const cursor = prev ? snapOrthogonal(prev, w).point : w;
                return { kind: "polygon", points: dr?.points ?? [], cursor };
              });
              break;
          }
        },
        onPanResponderRelease: (e) => {
          const cur = g.current;
          g.current = null;
          if (!cur) return;
          const props = latest.current;
          const view = state.current.vp;
          const pt = cur.moved ? cur.last : cur.start;
          if (cur.mode === "pinch" || cur.mode === "pan") {
            if (liveViewportRef.current) props.onViewport(liveViewportRef.current);
            setLiveViewport(null);
            if (!cur.moved) {
              if (props.tool === "place") props.onPlace(toWorld(pt, view));
              else if (props.tool === "select") props.onSelect(cur.item ?? null);
            }
            return;
          }
          if (cur.mode === "drag-item" || cur.mode === "drag-vertex") {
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
              // A tap: a measurement chip of the selected shape edits its length; otherwise select.
              const chip = chipAt(pt);
              const sel = props.selection;
              if (chip !== undefined && sel?.kind === "shape") props.onEdgeTap(sel.id, chip);
              else props.onSelect(cur.item ?? null);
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
            const prev = dr.points[dr.points.length - 1];
            const next = prev ? snapOrthogonal(prev, w).point : w;
            setDraft({ kind: "polygon", points: [...dr.points, next] });
          }
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const liveRef = useRef(live);

  const lastVertexTap = useRef<{ shapeId: string; index: number; at: number } | null>(null);
  const draftRef = useRef(draft);
  const liveViewportRef = useRef(liveViewport);
  useLayoutEffect(() => {
    liveRef.current = live;
    draftRef.current = draft;
    liveViewportRef.current = liveViewport;
  });

  const onLayout = (_: LayoutChangeEvent) => {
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

  return (
    <View ref={viewRef} style={StyleSheet.absoluteFill} onLayout={onLayout} {...responder.panHandlers} {...webProps}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="hatch" width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <Line x1={0} y1={0} x2={0} y2={7} stroke={colors.hatch} strokeWidth={1} />
          </Pattern>
        </Defs>

        {shown.sketch.shapes.map((s) => (
          <ShapeView key={s.id} shape={s} v={vp} selected={s.id === selShape?.id} />
        ))}
        {shown.areas.map((a) => {
          const s = shown.sketch.shapes.find((x) => x.id === a.shapeId);
          if (!s) return null;
          const b = shapeBounds(s);
          const pos = toScreen({ x: b.minX, y: b.minY }, vp);
          const kind = areaKindLabel(a.kind);
          const label = (a.name.trim().toLowerCase() === kind.toLowerCase() || !a.name.trim() ? kind : a.name).toUpperCase();
          const w = label.length * 7 + 24;
          return (
            <G key={a.id} opacity={s.id === selShape?.id ? 0.45 : 1}>
              <Rect x={pos.x - 1} y={pos.y - 19} width={w} height={18} fill={colors.ink} />
              <Rect x={pos.x + 5} y={pos.y - 13.5} width={7} height={7} fill="none" stroke={colors.onInk} strokeWidth={1} />
              <SvgText x={pos.x + 17} y={pos.y - 6} fontSize={10} fill={colors.onInk} fontWeight="600">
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
            <G key={f.id} transform={`rotate(${f.rotationDeg} ${c.x} ${c.y})`}>
              {f.kind === "door" ? (
                <Path d={`M${c.x},${c.y} h${w} M${c.x},${c.y} m${w},0 a${w},${w} 0 0,1 ${-w},${w}`} stroke={sel ? colors.brand : colors.text} strokeWidth={1.2} strokeDasharray="3 2" fill="none" />
              ) : (
                <Rect x={c.x - w / 2} y={c.y - 4} width={w} height={8} rx={2} fill={colors.surface} stroke={sel ? colors.brand : colors.text} strokeWidth={1.2} />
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
          return (
            <G key={o.id}>
              {sel && <Circle cx={c.x} cy={c.y} r={r + Math.max(4, 7 * k)} fill="none" stroke={colors.brand} strokeWidth={1.5} />}
              {square ? (
                <Rect x={c.x - r} y={c.y - r} width={r * 2} height={r * 2} fill={colors.symbolFill} stroke={sel ? colors.brand : colors.text} strokeWidth={1} />
              ) : (
                <Circle cx={c.x} cy={c.y} r={r} fill={colors.symbolFill} stroke={sel ? colors.brand : colors.text} strokeWidth={1} />
              )}
              {wall && <Path d={`M${c.x + r},${c.y} h${5 * k} M${c.x + r + 5 * k},${c.y - 6 * k} v${12 * k}`} stroke={colors.text} strokeWidth={1} />}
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
                <SvgText x={c.x} y={c.y + r + Math.max(4, 7 * k) + 13} fontSize={10} fontFamily={mono} textAnchor="middle" fill={colors.brand}>
                  {o.ref}
                </SvgText>
              )}
            </G>
          );
        })}

        {selShape && <SelectionHandles shape={selShape} v={vp} />}
        {selShape && <Measurements shape={selShape} v={vp} />}
        {draft && <DraftView draft={draft} v={vp} />}
      </Svg>
    </View>
  );
}

function chipPos(a: Point, b: Point, v: Viewport): Point {
  const sa = toScreen(a, v);
  const sb = toScreen(b, v);
  const m = edgeMid(sa, sb);
  // Nudge the chip off the line, away from the edge's left-hand normal.
  const len = Math.max(1, distance(sa, sb));
  return { x: m.x + ((sb.y - sa.y) / len) * -14, y: m.y + ((sa.x - sb.x) / len) * -14 };
}

function ChipSvg({ at, text, live }: { at: Point; text: string; live?: boolean }) {
  const w = text.length * 6.8 + 10;
  return (
    <G>
      <Rect x={at.x - w / 2} y={at.y - 9} width={w} height={18} rx={4} fill={live ? colors.dark : colors.inkSoft} />
      <SvgText x={at.x} y={at.y + 4} fontSize={11} fontFamily={mono} textAnchor="middle" fill={live ? colors.onBrand : colors.ink}>
        {text}
      </SvgText>
    </G>
  );
}

function ShapeView({ shape, v, selected }: { shape: Shape; v: Viewport; selected: boolean }) {
  const stroke = colors.ink;
  if (shape.kind === "circle") {
    const [c, e] = shape.points as [Point, Point];
    const sc = toScreen(c, v);
    return <Circle cx={sc.x} cy={sc.y} r={distance(c, e) * v.scale} fill="url(#hatch)" stroke={stroke} strokeWidth={selected ? 2.5 : 1.5} />;
  }
  const pts = shapeVertices(shape).map((p) => toScreen(p, v));
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ") + (isClosedShape(shape) ? " Z" : "");
  return <Path d={d} fill={isClosedShape(shape) ? "url(#hatch)" : "none"} stroke={stroke} strokeWidth={selected ? 2.5 : 1.5} />;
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

function Measurements({ shape, v }: { shape: Shape; v: Viewport }) {
  if (shape.kind === "circle") {
    const [c, e] = shape.points as [Point, Point];
    const at = toScreen(e, v);
    return <ChipSvg at={{ x: at.x, y: at.y - 18 }} text={`⌀ ${formatMetres(distance(c, e) * 2)}`} />;
  }
  return (
    <G>
      {shapeEdges(shape).map(([a, b], i) => {
        const len = edgeLength(shape, i);
        return <ChipSvg key={i} at={chipPos(a, b, v)} text={`${formatMetres(len.mm)}${len.measured ? "" : "~"}`} />;
      })}
    </G>
  );
}

function DraftView({ draft, v }: { draft: { kind: ShapeKind; points: Point[]; cursor?: Point }; v: Viewport }) {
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
          <ChipSvg key={i} at={chipPos(all[i]!, p, v)} text={formatMetres(distance(all[i]!, p))} live={!!draft.cursor && i === all.length - 2} />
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
    const w = formatMetres(br.x - tl.x);
    const h = formatMetres(br.y - tl.y);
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
      <ChipSvg at={{ x: sb.x, y: sb.y - 20 }} text={draft.kind === "circle" ? `⌀ ${formatMetres(distance(a, b) * 2)}` : formatMetres(distance(a, b))} live />
    </G>
  );
}
