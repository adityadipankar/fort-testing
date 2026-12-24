import {
  areaKindLabel,
  isMapLocked,
  cableLabel,
  candidatePorts,
  connectionsAt,
  otherEnd,
  rackSpanFree,
  rackUsage,
  isBlankPanel,
  designLoads,
  formatLoad,
  type RackLoad,
  commentThreads,
  isAttached,
  isPin,
  type Comment,
  type DeviceObject,
  type LayoutBox,
  type Port,
  type PortRef,
  type Product,
  type Rack,
  type RackBay,
  type RackSlot,
  type RoomDesign,
  arrangeBoxes,
  tidyCards,
  boxInside,
  boxesTouch,
  liveGroups,
  snapBox,
  unionBox,
  type ArrangeOp,
  type SnapBox,
  type SnapGuide,
  alongAxis,
  pullHandle,
  RESIZE_HANDLES,
  type CopySpot,
  type ResizeHandle,
  draggableSegments,
  snapSegment,
  roundedCablePath,
  fanOut,
  routeBundled,
  cableBundles,
  trunkText,
  type Connection,
  type RouteBox,
} from "@signal/core";
import { AREA_DASH, AREA_HATCH, AREA_STROKE } from "../ui/areaStyle";
import { useMapView } from "./mapView";
import { dragHasFiles, imageFiles } from "../ui/canvasImages";
import { revealed, stubs, type CableMode } from "./cableView";
import { gap, inset, palette, radius, size as sizes, space, textStyle } from "@signal/tokens";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as RMouseEvent, type ReactNode } from "react";
import { EditableName } from "../ui/EditableName";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";
import { PinBubble } from "./Comments";
import { pressOf } from "./press";
import { TypeSymbol } from "../ui/TypeSymbol";
import type { Anchor } from "../ui/Popover";
import { resizeCursor } from "../ui/resizeCursor";
import { snapKeys, useSnapTaps } from "../ui/snapTaps";
import { keyLabel } from "./shortcuts";
import { CHAT_MAX, type Peer } from "./live";
import type { CanvasChecks } from "./ChecksPanel";

/** A `bundle` is the cables of one trunk: its id is theirs, joined by spaces (bundleId). */
export type Selection = { kind: "object" | "connection" | "rack" | "area" | "bundle"; id: string } | null;
export const bundleId = (cables: string[]) => cables.join(" ");
export const bundleCables = (id: string) => id.split(" ");
/** Nothing under a drag box. */
const NONE_BOXED: ReadonlySet<string> = new Set();
/** Something on the map that can be one of several selected: an area, rack or object. */
export type MapItem = { kind: "object" | "rack" | "area"; id: string };

export interface CanvasActions {
  select: (s: Selection) => void;
  portClick: (ref: PortRef, at: Anchor) => void;
  /** A cable was dragged from one port and dropped on another. */
  connectPorts: (from: PortRef, to: PortRef) => void;
  /** Move the end of a cable that is in port `end` to port `to`. */
  moveCableEnd: (connectionId: string, end: PortRef, to: PortRef) => void;
  addProduct: (objectId: string, at: Anchor) => void;
  addPort: (objectId: string, direction: "in" | "out", at: Anchor) => void;
  /** Add a device in a free rack unit, full width or in `bay` of a split unit. */
  freeSlot: (rackId: string, topU: number, at: Anchor, bay?: RackBay) => void;
  /** Move a rack-mounted device so its top sits at `topU` of `rackId` (dragged on the map), full width or in `bay`. */
  moveRackDevice?: (objectId: string, rackId: string, topU: number, bay?: RackBay) => void;
  /** Split a free rack unit into two half-width bays, or join an empty one back. */
  splitRackUnit?: (rackId: string, u: number) => void;
  mergeRackUnit?: (rackId: string, u: number) => void;
  /** Rename an area or object in place (double-click its name on the map). */
  rename: (kind: "area" | "object", id: string, name: string) => void;
  /** A cable's segment was dragged: keep it on these points (port to port) from now on. */
  pinCable?: (connectionId: string, points: Point[]) => void;
}

interface Props extends CanvasActions {
  design: RoomDesign;
  /** The sketch drawing (an SVG string) of an area as it was surveyed, shown when its name is hovered; null when the sketch has no such area. */
  areaSketch?: (areaId: string) => string | null;
  /** Id of the area, rack or object hovered in the layers panel: outlined on the canvas too. */
  hoverId?: string | null;
  lookup: (id: string) => Product | undefined;
  /** `lookup` gives kinds of device rather than products: the budget is still open. */
  kinds?: boolean;
  selection: Selection;
  /** Several things selected at once (shift-click, a drag box or a group); empty otherwise. */
  multi?: MapItem[];
  /** Select these together (a drag box); one item becomes a plain selection. */
  selectMany?: (items: MapItem[]) => void;
  /** Shift-click: add this to the selection, or take it out. */
  toggleSelect?: (item: MapItem) => void;
  /** Rack devices showing all their ports, and how to open or collapse one. */
  openDevices?: { ids: readonly string[]; setOpen: (id: string, open: boolean) => void };
  /** Right-click: on a card, area, rack or cable (target), or on empty map (null). */
  onMenu?: (target: Selection, at: Anchor) => void;
  readOnly: boolean;
  picking: PortRef | null;
  /** What the design checks flag: cards, cables and (with the Checks panel open) ports. */
  checks: CanvasChecks;
  zoomRef: React.RefObject<CanvasControls | null>;
  onZoomChange?: (z: number) => void;
  /** select: click and drag things; hand: drag pans everywhere; comment: a click drops a pin. */
  tool: Tool;
  /** Save new map positions and sizes (`resized`: the area resized, as it was before); `moveTo` re-homes an object into another area, or out of every area (`null`). */
  onLayout: (layout: Record<string, LayoutBox>, moveTo?: { objectId: string; areaId: string | null }, resized?: Record<string, LayoutBox>) => void;
  /** An area's edge or corner was double-clicked: tidy it. */
  onTidyAreas?: (ids: string[]) => void;
  /** Copies dropped with ⌥/Alt: where each goes, how far it was dragged (null: into a rack), and `pins` for what's auto-placed now. */
  onDuplicate?: (spots: CopySpot[], pins: Record<string, LayoutBox>, by: Point | null) => void;
  /** A still picture of the whole map (gallery thumbnails): always fitted to the frame, no interaction. */
  snapshot?: boolean;
  /** Pictures on the map, drawn under everything; `origin` is where stored map positions start, `zoom` the map's zoom. */
  images?: (origin: Point, zoom: number, controls: Element | null) => ReactNode;
  /** Picture files dropped on the map, at a stored map position, with the screen-to-map scale. */
  onDropImages?: (files: File[], at: Point, mapPerScreenPx: number) => void;
  /** Teammates on this map: their cursors and selections are drawn on top. */
  peers?: Peer[];
  /** My pointer in map coordinates (null when it leaves the map), for teammates' screens. */
  onPointer?: (at: Point | null) => void;
  /** What part of the map is on my screen (centre and size, map coordinates), whenever it changes. */
  onView?: (area: ViewArea) => void;
  /** My cursor chat bubble (press /), at the spot it was opened, in map coordinates. */
  chat?: MyChat | null;
  /** Following a teammate: show the part of the map that is on their screen. */
  follow?: ViewArea | null;
  /** Comment pins on the map. */
  pins?: PinProps;
}

/** Where a pin sits: map layout coordinates, or relative to an area so it moves with it. */
/** How far outside a device card a comment dropped on it lands, in map px. */
const PIN_CLEAR = space[5];
export type PinTarget = { kind: "canvas"; pinned: true; position: Point; areaId?: string };

export interface PinProps {
  comments: Comment[];
  /** The thread open in a popover (its pin is shown even when resolved). */
  openId: string | null;
  /** The spot of a new comment being written. */
  draft: PinTarget | null;
  showResolved: boolean;
  open: (id: string, at: Anchor) => void;
  /** Comment tool: a click on the map. */
  place: (target: PinTarget, at: Anchor) => void;
  move: (id: string, target: PinTarget) => void;
  /** Where older comments attached to an object, cable or area belong on the map, by thread. */
  settle: (spots: Map<string, PinTarget>) => void;
}

/** select: click and drag things (drag from a port to draw a cable); hand: drag pans everywhere; comment: a click drops a pin. */
export type Tool = "select" | "hand" | "comment";
export type Point = { x: number; y: number };
/** My cursor chat: an input until done (Enter, Esc, click away); fades out when I go idle. */
export interface MyChat {
  at: Point;
  text: string;
  done: boolean;
  /** Fading out (no typing or mouse movement for a moment); activity brings it back. */
  fading: boolean;
  onText: (text: string) => void;
  onDone: () => void;
}

/** A visible part of the map: its centre and size in map coordinates. */
export type ViewArea = { x: number; y: number; w: number; h: number };

// Map geometry (unscaled px), all from the design tokens.
const CARD_W = sizes["map-card-w"];
/** Areas pad and space their cards 16px apart (Figma "Area", 7859:714). */
const PAD: number = inset.lg;
const GAP: number = gap.lg;
/** First card sits 24px down: the area label straddles the top edge above it. */
const HEAD: number = space[7];
/** Cards sit as far in from an area's sides as the first one sits below its top. */
const PAD_X: number = HEAD;
const AREA_MIN_W = CARD_W + 2 * PAD_X;
const RACK_W = sizes["map-rack-w"];
/** Racks can be widened up to twice their standard width. */
const RACK_MAX_W = 2 * RACK_W;
const rackWidth = (w: number) => Math.min(RACK_MAX_W, Math.max(RACK_W, Math.round(w)));
const MARGIN: number = space[11];
const COL_GAP: number = space[9];
const U = sizes["map-u"];
/** Cable labels: mono micro text; JetBrains Mono glyphs are 0.6em wide. */
const MICRO = textStyle["mono-micro"];
/** Cables bend with rounded corners. */
const CABLE_RADIUS = radius.md;
/** Screen px of a cable's stub in Hint mode (View › Cables on the map › Hint). */
const CABLE_STUB = space[10];
/** How cables route: lead out of a port, space from cards, space between parallel cables. */
const ROUTING = { lead: sizes["map-cable-lead"], clearance: sizes["map-cable-clear"], lane: sizes["map-cable-lane"], labelGap: sizes["map-cable-label-gap"] };
/** Dragged things snap into line when an edge or centre comes within this many screen px. */
const SNAP_PX = 6;
/** The Comment tool's cursor, like Figma's: a speech bubble whose square corner (bottom left) is the point that drops the pin. */
const COMMENT_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path d='M3 21V12a9 9 0 1 1 9 9Z' fill='${palette.neutral[0]}' stroke='${palette.neutral[950]}' stroke-width='1.5' stroke-linejoin='round'/></svg>`,
)}") 3 21, crosshair`;

interface Frame {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** An area: its smallest height, and the box its cards need (padding included, from its top-left corner). */
  minH?: number;
  hold?: SnapBox;
}

export interface CanvasControls {
  zoomBy: (f: number) => void;
  /** Set the zoom (1 = 100%), keeping the middle of the view where it is. */
  zoomTo: (z: number) => void;
  fit: () => void;
  /** Zoom and pan so one thing fills the view (Figma's Shift+2). */
  zoomToItem: (id: string) => void;
  reveal: (id: string) => void;
  /** Move a selected area, rack or card by (dx, dy) map px; a rack device moves by whole units (dy only). */
  nudge: (sel: NonNullable<Selection>, dx: number, dy: number) => void;
  /** Pan a comment pin into view if needed; returns where its thread should open on screen. */
  revealPin: (id: string) => Anchor | null;
  /** Line up or evenly space several areas, racks and cards. */
  arrange: (items: MapItem[], op: ArrangeOp) => void;
  /** What tidying these areas changes: their cards in even columns and each area fitted around them, with the cards that move. Null when they're tidy already. */
  tidyAreas: (ids: string[]) => { layout: Record<string, LayoutBox>; moved: string[]; areas: string[] } | null;
  /** Move several things by (dx, dy) map px. */
  nudgeMany: (items: MapItem[], dx: number, dy: number) => void;
  /**
   * Where a block of new things goes (below everything on the map, at the
   * left margin), in stored positions, with the sizes the map draws them at.
   * `pins` fixes what's auto-placed now, so adding things doesn't move it.
   */
  spotBelow: () => { pins: Record<string, LayoutBox>; at: Point; areaW: number; rackW: number; cardW: number; gap: number };
}

const key = (r: PortRef) => `${encodeURIComponent(r.objectId)}~${encodeURIComponent(r.portId)}`;
const at = (e: RMouseEvent): Anchor => ({ x: e.clientX + 8, y: e.clientY + 8 });

interface PortPoint {
  x: number;
  y: number;
  side: "l" | "r";
  /** The rack the port sits in, if any: its cables may cross that rack freely. */
  within?: string;
  /** The card the dot is on, and x of that card's edge on the dot's side. */
  owner?: string;
  edge?: number;
}

/**
 * A cable being drawn from a port. `armed`: the dot was clicked rather than
 * dragged, so the cable follows the pointer until the next click.
 */
interface Wire {
  from: PortRef;
  /** An existing cable being moved: `from` is the end that stays, `end` the port it was pulled out of. */
  moving?: { id: string; end: PortRef };
  /** The viewport's screen rectangle when the cable started. */
  rect: { left: number; top: number; right: number; bottom: number };
  client: Point;
  armed: boolean;
  /** The port the cable would land on now (a key), if any. */
  hover: string | null;
}
/** Something being dragged on the map, by (dx, dy) map px. */
interface Dragging {
  kind: string;
  id: string;
  dx: number;
  dy: number;
  /** Everything moving together when several things (or a group) are dragged. */
  ids?: string[];
  /** ⌥/Alt is held: what's dragged is a copy, and the original stays where it is. */
  copy?: boolean;
  /** Resizing an area or rack: the handle pulled, and the box as it is now. */
  handle?: ResizeHandle;
  box?: SnapBox;
}
/** A free cable end snaps to a highlighted port within this many screen px. */
const SNAP = 24;
/** Room kept free under the map when it is fitted: the two-row toolbar and its margin. */
const TOOLBAR_ROOM = 60 + sizes["dock-btn"];
/** Zoom limits (1 = 100%). */
const MIN_ZOOM = 0.25;
/** Area names grow on the map as you zoom out; cables leave them room down to this zoom. */
const NAME_ROOM_ZOOM = 0.5;
const MAX_ZOOM = 2.5;
/** Pointer this close (screen px) to the edge of the map pans it while drawing a cable. */
const EDGE = 40;

/** The map's extent in unscaled px: the content box, grown to take in cables routed round its outside. */
function cableBounds(c: HTMLElement) {
  const b = { x0: 0, y0: 0, x1: c.offsetWidth, y1: c.offsetHeight };
  const svg = c.querySelector<SVGSVGElement>("svg.cables:not(.draft)");
  try {
    const g = svg?.getBBox();
    if (g && g.width > 0) {
      b.x0 = Math.min(b.x0, g.x);
      b.y0 = Math.min(b.y0, g.y);
      b.x1 = Math.max(b.x1, g.x + g.width);
      b.y1 = Math.max(b.y1, g.y + g.height);
    }
  } catch {
    // Not rendered yet (getBBox throws on hidden SVG in some browsers).
  }
  return b;
}

/**
 * The signal flow map: each area is a column of object cards, the racks sit on
 * the right, and cables are drawn between the port dots. The view pans with a
 * the wheel, a middle-button drag or Space + drag (a drag on empty map selects with a box), and zooms with ctrl/⌘ + wheel.
 */
export function Canvas(p: Props) {
  const { design, lookup, selection, readOnly } = p;
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, z: 1 });
  const [points, setPoints] = useState<Record<string, PortPoint>>({});
  // Cards, rack devices (hard) and racks (soft) that cables route around, as drawn.
  const [boxes, setBoxes] = useState<RouteBox[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const drag = useRef<{ mode: "pan" | "item" | "wire" | "unplug" | "pin" | "marquee"; moving?: Wire["moving"]; kind?: string; id?: string; ids?: string[]; x: number; y: number; vx: number; vy: number; moved: boolean; grab?: number; add?: boolean; from?: Point; handle?: ResizeHandle } | null>(null);
  // While a rack device is dragged: the span it would land on, in its rack's slot column (unscaled px).
  const [rackDrop, setRackDrop] = useState<RackDrop | null>(null);
  const [dragging, setDragging] = useState<Dragging | null>(null);
  // Esc dropped the drag: the button is still down, so its release and click do nothing.
  const cancelled = useRef(false);
  // A drag box selecting several things (canvas px, as drawn).
  const [marquee, setMarquee] = useState<SnapBox | null>(null);
  // Was shift held for the click being handled (shift-click adds to the selection)?
  const shiftClick = useRef(false);
  const multi = p.multi ?? [];
  const multiIds = useMemo(() => new Set(multi.map((i) => i.id)), [multi]);
  // Alignment guides while a card, area or rack is dragged (canvas px, as drawn).
  const [guides, setGuides] = useState<SnapGuide[]>([]);
  // In the Mac app the trackpad taps as a drag snaps to a new guide, rack unit or port.
  const taps = useSnapTaps();
  const [heights, setHeights] = useState<Record<string, number>>({});
  const suppressClick = useRef(false);
  const fitted = useRef(false);
  const [wire, setWire] = useState<Wire | null>(null);

  const { onZoomChange } = p;
  useEffect(() => onZoomChange?.(view.z), [view.z, onZoomChange]);

  // Measure port dots after every layout change, in unscaled content coordinates.
  const measure = useCallback(() => {
    const c = content.current;
    if (!c) return;
    const base = c.getBoundingClientRect();
    const z = base.width / (c.offsetWidth || 1) || 1;
    // Screen rects divided back by the zoom carry tiny float errors that change
    // with every zoom step; snapping them to a fixed grid keeps the numbers (and
    // so the routes and cable labels) identical while zooming. A third of a px
    // never lands on the browser's layout grid, so values don't flip between steps.
    const q = (v: number) => Math.round(v * 3) / 3;
    const next: Record<string, PortPoint> = {};
    c.querySelectorAll<HTMLElement>("[data-ports]").forEach((el) => {
      const r = el.getBoundingClientRect();
      const side = (el.dataset.side as "l" | "r") ?? "r";
      const within = el.closest<HTMLElement>("[data-route-soft]")?.dataset.routeBox;
      const card = el.closest<HTMLElement>("[data-route-box]:not([data-route-soft])");
      const cr = card?.getBoundingClientRect();
      const pt: PortPoint = {
        x: q((r.left + r.width / 2 - base.left) / z),
        y: q((r.top + r.height / 2 - base.top) / z),
        side,
        ...(within ? { within } : {}),
        ...(card && cr ? { owner: card.dataset.routeBox, edge: q(((side === "r" ? cr.right : cr.left) - base.left) / z) } : {}),
      };
      for (const k of el.dataset.ports!.split("|")) if (!next[k]) next[k] = pt;
    });
    setPoints((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    const bs: RouteBox[] = [];
    c.querySelectorAll<HTMLElement>("[data-route-box]").forEach((el) => {
      let box: RouteBox;
      if (el.dataset.routeFixed) {
        // Area names keep their size on screen, so on the map they grow as you
        // zoom out. Route round fixed sizes instead, or every zoom step would
        // move the cables beside them: always round the size at 100%, and
        // wherever there's room, round the size they grow to zoomed out.
        const pr = (el.offsetParent as HTMLElement | null)?.getBoundingClientRect() ?? base;
        const px = (pr.left - base.left) / z;
        const py = (pr.top - base.top) / z;
        const room = (el.offsetParent as HTMLElement | null)?.offsetWidth ?? el.scrollWidth;
        const name = el.querySelector<HTMLElement>(".map-name");
        const cut = name ? Math.max(0, name.scrollWidth - name.clientWidth) : 0; // truncated when zoomed far out
        const most = Math.max(0, room - 2 * el.offsetLeft);
        const w = Math.min(el.offsetWidth + cut, most);
        const grown = { w: Math.min((el.offsetWidth + cut) / NAME_ROOM_ZOOM, most), h: el.offsetHeight / NAME_ROOM_ZOOM };
        // The name grows up and to the right, from its bottom left corner.
        bs.push({ id: `${el.dataset.routeBox!}:grown`, x: q(px + el.offsetLeft), y: q(py + el.offsetTop + el.offsetHeight - grown.h), w: q(grown.w), h: q(grown.h), name: true });
        box = { id: el.dataset.routeBox!, x: q(px + el.offsetLeft), y: q(py + el.offsetTop), w: q(w), h: q(el.offsetHeight) };
      } else {
        const r = el.getBoundingClientRect();
        box = { id: el.dataset.routeBox!, x: q((r.left - base.left) / z), y: q((r.top - base.top) / z), w: q(r.width / z), h: q(r.height / z) };
      }
      if (el.dataset.routeSoft) box.soft = true;
      bs.push(box);
    });
    setBoxes((prev) => (JSON.stringify(prev) === JSON.stringify(bs) ? prev : bs));
    const hs: Record<string, number> = {};
    c.querySelectorAll<HTMLElement>("[data-card]").forEach((el) => (hs[el.dataset.card!] = el.offsetHeight));
    setHeights((prev) => (JSON.stringify(prev) === JSON.stringify(hs) ? prev : hs));
    setSize((prev) => (prev.w === c.offsetWidth && prev.h === c.offsetHeight ? prev : { w: c.offsetWidth, h: c.offsetHeight }));
  }, []);

  // Re-measure after every render. Measuring can change what's drawn (card
  // heights stack areas, port points move cables), and on some machines' fonts
  // a layout can flip between two sizes forever, which React stops with
  // "Maximum update depth exceeded" and a blank page. Cap the measures in one
  // burst of renders; measuring resumes after a short pause (a resize still measures at once).
  const measureBurst = useRef(0);
  useLayoutEffect(() => {
    if (measureBurst.current === 0) requestAnimationFrame(() => measureBurst.current <= 12 && (measureBurst.current = 0));
    if (++measureBurst.current === 13) setTimeout(() => (measureBurst.current = 0), 250); // capped: wait a moment, so a flip-flopping layout can't spin every frame
    if (measureBurst.current > 12) return;
    measure();
  });
  useEffect(() => {
    const ro = new ResizeObserver(() => measure());
    if (content.current) ro.observe(content.current);
    return () => ro.disconnect();
  }, [measure]);

  // Tell the room what's on my screen, and match a followed teammate's screen.
  const onView = p.onView;
  useEffect(() => {
    const v = viewport.current;
    if (!onView || !v || p.snapshot || !v.clientWidth) return;
    onView({ x: (v.clientWidth / 2 - view.x) / view.z, y: (v.clientHeight / 2 - view.y) / view.z, w: v.clientWidth / view.z, h: v.clientHeight / view.z });
  }, [view, onView, p.snapshot]);
  const follow = p.follow;
  useLayoutEffect(() => {
    const v = viewport.current;
    if (!follow || !v || !v.clientWidth) return;
    // Their whole screen fits on mine, centred on the same spot.
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min(v.clientWidth / follow.w, v.clientHeight / follow.h)));
    fitted.current = true;
    setView({ z, x: v.clientWidth / 2 - follow.x * z, y: v.clientHeight / 2 - follow.y * z });
  }, [follow]);

  const fit = useCallback(() => {
    const v = viewport.current;
    const c = content.current;
    if (!v || !c) return;
    // Cables can route round the outside of the cards: fit those too.
    const b = cableBounds(c);
    const w = b.x1 - b.x0;
    const h = b.y1 - b.y0;
    const z = Math.min(1.1, Math.max(0.6, Math.min((v.clientWidth - 40) / w, (v.clientHeight - TOOLBAR_ROOM - 20) / h)));
    setView({ z, x: Math.max(20, (v.clientWidth - w * z) / 2) - b.x0 * z, y: Math.max(10, (v.clientHeight - TOOLBAR_ROOM - h * z) / 2) - b.y0 * z });
  }, []);

  useLayoutEffect(() => {
    if (!fitted.current && size.w > 0 && !p.snapshot) {
      fitted.current = true;
      fit();
    }
  }, [size.w, fit, p.snapshot]);

  // Snapshot: the whole map, centred in the frame at whatever scale fits, refitted when either changes.
  const fitAll = useCallback(() => {
    const v = viewport.current;
    const c = content.current;
    if (!v || !c || !c.offsetWidth || !v.clientWidth) return;
    const b = cableBounds(c);
    const w = b.x1 - b.x0;
    const h = b.y1 - b.y0;
    const z = Math.min((v.clientWidth - 2 * gap.md) / w, (v.clientHeight - 2 * gap.md) / h);
    const next = { z, x: (v.clientWidth - w * z) / 2 - b.x0 * z, y: (v.clientHeight - h * z) / 2 - b.y0 * z };
    setView((cur) => (Math.abs(cur.z - next.z) < 1e-4 && Math.abs(cur.x - next.x) < 0.5 && Math.abs(cur.y - next.y) < 0.5 ? cur : next));
  }, []);
  const snapshot = !!p.snapshot;
  useLayoutEffect(() => {
    if (snapshot) fitAll();
  }, [snapshot, size.w, size.h, fitAll]);
  useEffect(() => {
    const v = viewport.current;
    if (!snapshot || !v) return;
    const ro = new ResizeObserver(() => fitAll());
    ro.observe(v);
    return () => ro.disconnect();
  }, [snapshot, fitAll]);

  // Hiding, showing or resizing a side panel moves the canvas's own corner on
  // screen. Move the view the other way so the drawing stays where it was.
  // Only when its size changed too: scrolling the page around it also moves the corner.
  const frame = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const holdStill = useCallback(() => {
    const v = viewport.current;
    if (!v || snapshot) return;
    const r = v.getBoundingClientRect();
    const prev = frame.current;
    frame.current = { x: r.left, y: r.top, w: r.width, h: r.height };
    if (!prev || !fitted.current || (prev.w === r.width && prev.h === r.height)) return;
    const dx = r.left - prev.x;
    const dy = r.top - prev.y;
    if (dx || dy) setView((cur) => ({ ...cur, x: cur.x - dx, y: cur.y - dy }));
  }, [snapshot]);
  // Before paint when the editor itself changes; the observer catches changes around it.
  useLayoutEffect(holdStill);
  useEffect(() => {
    const v = viewport.current;
    if (!v) return;
    const ro = new ResizeObserver(holdStill);
    ro.observe(v);
    return () => ro.disconnect();
  }, [holdStill]);

  const zoomAt = useCallback((f: number | ((z: number) => number), cx?: number, cy?: number) => {
    setView((v) => {
      const el = viewport.current;
      const px = cx ?? (el?.clientWidth ?? 0) / 2;
      const py = cy ?? (el?.clientHeight ?? 0) / 2;
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, typeof f === "function" ? f(v.z) : v.z * f));
      return { z, x: px - ((px - v.x) * z) / v.z, y: py - ((py - v.y) * z) / v.z };
    });
  }, []);

  const zoomToItem = useCallback((id: string) => {
    const el = content.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    const v = viewport.current;
    if (!el || !v) return;
    setView((cur) => {
      const r = el.getBoundingClientRect();
      const vr = v.getBoundingClientRect();
      // The item in unscaled content coordinates.
      const x = (r.left - vr.left - cur.x) / cur.z;
      const y = (r.top - vr.top - cur.y) / cur.z;
      const w = r.width / cur.z;
      const h = r.height / cur.z;
      // Leave room for the floating toolbars at the bottom, as fit() does.
      const roomH = v.clientHeight - TOOLBAR_ROOM;
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min((v.clientWidth - 2 * gap.xl) / w, (roomH - 2 * gap.xl) / h)));
      return { z, x: v.clientWidth / 2 - (x + w / 2) * z, y: roomH / 2 - (y + h / 2) * z };
    });
  }, []);

  const reveal = useCallback((id: string) => {
    const el = content.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    const v = viewport.current;
    if (!el || !v) return;
    const r = el.getBoundingClientRect();
    const vr = v.getBoundingClientRect();
    if (r.left >= vr.left && r.right <= vr.right && r.top >= vr.top && r.bottom <= vr.bottom - 60) return;
    setView((cur) => ({ ...cur, x: cur.x + (vr.left + vr.width / 2 - (r.left + r.width / 2)), y: cur.y + (vr.top + vr.height / 2 - (r.top + r.height / 2)) }));
  }, []);

  useEffect(() => {
    p.zoomRef.current = { zoomBy: (f) => zoomAt(f), zoomTo: (z) => zoomAt(() => z), fit, zoomToItem, reveal, nudge, revealPin, arrange, tidyAreas, nudgeMany, spotBelow };
  });

  // Wheel: pan, or zoom with ctrl/⌘ (also trackpad pinch). Non-passive so we can preventDefault.
  useEffect(() => {
    const el = viewport.current;
    if (!el || snapshot) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt, snapshot]);

  // While a button is held, follow the mouse anywhere on the page (not just over the canvas).
  const handlers = useRef<{ move: (e: MouseEvent) => void; up: (e: MouseEvent) => void } | null>(null);
  useEffect(() => {
    const move = (e: MouseEvent) => handlers.current?.move(e);
    const up = (e: MouseEvent) => handlers.current?.up(e);
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, []);

  const onDown = (e: RMouseEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    cancelled.current = false;
    const t = e.target as HTMLElement;
    const grabbed = p.tool === "select" && !readOnly && e.button === 0 ? t.closest<HTMLElement>("[data-drag]") : null;
    // A locked thing doesn't move: a drag on it draws a selection box instead (a click still selects it).
    const handle = grabbed && !isMapLocked(design, grabbed.dataset.drag!.split("|")[1]!) ? grabbed : null;
    // A drag box: from empty map, from anything that can't move, or with shift from inside an area (to pick cards in it).
    const onAreaBody = !!t.closest('[data-drag^="area|"]') && !t.closest("[data-card], .area-label, .resize-handle");
    const control = !!t.closest("button");
    const press = pressOf({ tool: p.tool, button: e.button, field: !!t.closest("input, select, textarea"), control, movable: !!handle, boxInArea: e.shiftKey && onAreaBody, canBox: !!p.selectMany });
    if (!press) return;
    if (press === "marquee") {
      if (!control) {
        // No text selection or native drag-and-drop. That also keeps the focus where it was, so let go of a name being edited.
        e.preventDefault();
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      }
      const from = toContent(e.clientX, e.clientY, viewport.current!.getBoundingClientRect());
      drag.current = { mode: "marquee", x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false, add: e.shiftKey, from };
      return;
    }
    if (press === "item" && handle) {
      const [kind, id, hx, hy] = handle.dataset.drag!.split("|");
      // No text selection or native drag-and-drop: either would swallow the mouse moves.
      e.preventDefault();
      drag.current = { mode: "item", kind, id, x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
      if (kind === "resize" || kind === "rackw") drag.current.handle = { hx: Number(hx), hy: Number(hy) } as ResizeHandle;
      if (kind === "card" || kind === "area" || kind === "rack") {
        // Several selected, or a group: they all move together.
        const ids = moveSet(id!);
        if (ids.length > 1) drag.current.ids = ids;
      }
      if (kind === "rackdev") {
        // Remember which of the device's units was grabbed, so it moves by the unit under the pointer.
        const o = design.objects.find((x) => x.id === id);
        const hit = rackUnitAt(e.clientX, e.clientY);
        if (o?.placement.kind === "rack" && hit) drag.current.grab = o.placement.startU + heightOf(o) - 1 - hit.u;
      }
    } else {
      drag.current = { mode: "pan", x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
    }
  };
  const onMove = (e: MouseEvent) => {
    const d = drag.current;
    if (wire) {
      if (d?.mode === "wire" && Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true;
      lastClient.current = { x: e.clientX, y: e.clientY };
      const hover = wireTarget(e.clientX, e.clientY);
      setWire({ ...wire, client: { x: e.clientX, y: e.clientY }, hover });
      taps.hold(hover ? [hover] : []);
      return;
    }
    if (!d) return;
    if (d.mode === "unplug") {
      if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) <= 3) return;
      const c = design.connections.find((x) => x.id === d.moving!.id);
      const from = c && otherEnd(c, d.moving!.end);
      if (!from || !points[key(from)]) return void (drag.current = null);
      drag.current = { ...d, mode: "wire", moved: true };
      beginWire(from, { x: e.clientX, y: e.clientY }, d.moving);
      return;
    }
    lastMove.current = { x: e.clientX, y: e.clientY };
    if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true;
    if (!d.moved) return;
    if (d.mode === "marquee") {
      const to = toContent(e.clientX, e.clientY, viewport.current!.getBoundingClientRect());
      const a = d.from!;
      setMarquee({ x: Math.min(a.x, to.x), y: Math.min(a.y, to.y), w: Math.abs(to.x - a.x), h: Math.abs(to.y - a.y) });
      return;
    }
    if (d.mode === "pan") setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
    else if (d.handle) {
      const { box, guides: lines } = resizeDrag(d.kind!, d.id!, d.handle, (e.clientX - d.x) / view.z, (e.clientY - d.y) / view.z, e);
      setGuides(lines);
      taps.hold(snapKeys(lines));
      setDragging({ kind: d.kind!, id: d.id!, dx: 0, dy: 0, handle: d.handle, box });
    } else {
      let dx = (e.clientX - d.x) / view.z;
      let dy = (e.clientY - d.y) / view.z;
      const moves = d.kind === "card" || d.kind === "area" || d.kind === "rack";
      // As in Figma: ⌥/Alt drags a copy, ⇧ holds the move to one axis.
      const copy = e.altKey && !!p.onDuplicate && (moves || d.kind === "rackdev");
      const held = e.shiftKey && moves ? alongAxis(dx, dy) : null;
      if (held) ({ dx, dy } = held);
      // Cards, areas and racks line up with the others' edges and centres; hold ⌘/Ctrl to move freely.
      const snap = d.mode === "item" && !(e.metaKey || e.ctrlKey) ? snapDrag(d.kind!, d.id!, dx, dy, d.ids, copy) : null;
      const lines = (snap?.guides ?? []).filter((l) => !held || l.axis === held.axis);
      if (snap && held?.axis !== "y") dx += snap.dx;
      if (snap && held?.axis !== "x") dy += snap.dy;
      setGuides(lines);
      if (d.kind !== "rackdev") taps.hold(snapKeys(lines));
      setDragging({ kind: d.kind!, id: d.id!, dx, dy, ids: d.ids, copy });
    }
    if (d.mode === "item" && d.kind === "rackdev") {
      const drop = rackDropAt(d.id!, e.clientX, e.clientY, d.grab ?? 0, e.altKey && !!p.onDuplicate);
      setRackDrop(drop);
      taps.hold(drop?.valid ? [`${drop.rackId}:${drop.topU}:${drop.bay ?? ""}`] : []);
    }
  };
  /** Every area, rack and card on the map by id, as drawn (canvas px, before any drag offset). */
  function mapBoxes(): Map<string, SnapBox> {
    const boxes = new Map<string, SnapBox>();
    for (const f of [...layout.frames, ...layout.racks]) boxes.set(f.id, { x: f.x, y: f.y, w: f.w, h: f.h });
    for (const a of areas) {
      const f = layout.frames.find((x) => x.id === a.id);
      if (f) for (const o of a.objects) if (layout.cards[o.id]) boxes.set(o.id, { x: f.x + layout.cards[o.id]!.x, y: f.y + layout.cards[o.id]!.y, w: CARD_W, h: heights[o.id] ?? 120 });
    }
    for (const [cid, c] of Object.entries(layout.free)) boxes.set(cid, { x: c.x, y: c.y, w: CARD_W, h: heights[cid] ?? 120 });
    return boxes;
  }
  const areaOfCard = (id: string) => areas.find((a) => a.objects.some((o) => o.id === id))?.id ?? null;
  const itemOf = (id: string): MapItem | null =>
    design.areas.some((a) => a.id === id) ? { kind: "area", id } : design.racks.some((r) => r.id === id) ? { kind: "rack", id } : design.objects.some((o) => o.id === id) ? { kind: "object", id } : null;
  const groups = useMemo(() => {
    const ids = new Set([...design.areas.map((a) => a.id), ...design.racks.map((r) => r.id), ...design.objects.map((o) => o.id)]);
    return [...liveGroups(design.groups, (id) => ids.has(id)).values()];
  }, [design.areas, design.racks, design.objects, design.groups]);
  /** What moves when `id` is dragged: the whole selection if it's in it, else its group, else just it. Only things placed on the map (not rack devices), and not cards riding along with a moving area. */
  function movable(ids: string[]): string[] {
    const boxes = mapBoxes();
    // Locked things (or things in a locked area or rack) stay put.
    const set = new Set(ids.filter((i) => boxes.has(i) && !isMapLocked(design, i)));
    return [...set].filter((i) => {
      const a = areaOfCard(i);
      return !(a && set.has(a));
    });
  }
  function moveSet(id: string): string[] {
    if (multiIds.has(id)) return movable([...multiIds]);
    const g = groups.find((m) => m.includes(id));
    return movable(g ?? [id]);
  }
  /** Where a moved area, rack or card is stored, given its new top-left as drawn. */
  function placeAt(id: string, abs: Point): [string, LayoutBox] | null {
    const L = design.layout ?? {};
    if (layout.frames.some((f) => f.id === id) || layout.racks.some((f) => f.id === id)) return [id, { ...L[id], ...store(abs) }];
    const areaId = areaOfCard(id);
    const f = areaId ? layout.frames.find((x) => x.id === areaId) : undefined;
    if (f) return [id, round({ x: Math.max(PAD_X, abs.x - f.x), y: Math.max(HEAD, abs.y - f.y) })];
    if (layout.free[id]) return [id, store(abs)];
    return null;
  }
  function moveMany(ids: string[], dx: number, dy: number) {
    const boxes = mapBoxes();
    const patch: Record<string, LayoutBox> = {};
    for (const id of movable(ids)) {
      const b = boxes.get(id)!;
      const e = placeAt(id, { x: b.x + dx, y: b.y + dy });
      if (e) patch[e[0]] = e[1];
    }
    if (Object.keys(patch).length) p.onLayout({ ...autoPins(), ...patch });
  }
  function nudgeMany(items: MapItem[], dx: number, dy: number) {
    if (!readOnly) moveMany(items.map((i) => i.id), dx, dy);
  }
  function arrange(items: MapItem[], op: ArrangeOp) {
    if (readOnly) return;
    const boxes = mapBoxes();
    const ids = movable(items.map((i) => i.id));
    const moves = arrangeBoxes(Object.fromEntries(ids.map((id) => [id, boxes.get(id)!])), op);
    const patch: Record<string, LayoutBox> = {};
    for (const [id, pt] of Object.entries(moves)) {
      const e = placeAt(id, pt);
      if (e) patch[e[0]] = e[1];
    }
    if (Object.keys(patch).length) p.onLayout({ ...autoPins(), ...patch });
  }
  function tidyAreas(ids: string[]): ReturnType<CanvasControls["tidyAreas"]> {
    const patch: Record<string, LayoutBox> = {};
    const moved: string[] = [];
    const done: string[] = [];
    for (const a of areas) {
      const f = layout.frames.find((x) => x.id === a.id);
      if (!ids.includes(a.id) || !f || !a.objects.length || isMapLocked(design, a.id)) continue;
      const cards = Object.fromEntries(a.objects.map((o) => [o.id, { ...layout.cards[o.id]!, h: heights[o.id] ?? 120 }]));
      const spots = tidyCards(cards, { cardW: CARD_W, left: PAD_X, top: HEAD, gap: GAP, colGap: COL_GAP, fixed: (id) => isMapLocked(design, id) });
      const box = design.layout?.[a.id];
      if (!Object.keys(spots).length && !box?.w && !box?.h) continue;
      // No stored size: the area fits its cards, with the standard padding.
      Object.assign(patch, spots, { [a.id]: store(f) });
      moved.push(...Object.keys(spots));
      done.push(a.id);
    }
    return done.length ? { layout: { ...autoPins(), ...patch }, moved, areas: done } : null;
  }
  /** What a drag box picks: areas wholly inside it; cards and racks it touches (not cards of a picked area). */
  function marqueeHits(r: SnapBox): MapItem[] {
    const boxes = mapBoxes();
    const out: MapItem[] = [];
    const picked = new Set<string>();
    // As in Figma, a drag box passes over locked things.
    for (const f of layout.frames) if (boxInside(boxes.get(f.id)!, r)) (picked.add(f.id), isMapLocked(design, f.id) || out.push({ kind: "area", id: f.id }));
    for (const f of layout.racks) if (!isMapLocked(design, f.id) && boxesTouch(boxes.get(f.id)!, r)) out.push({ kind: "rack", id: f.id });
    for (const [id, b] of boxes) {
      if (!design.objects.some((o) => o.id === id) || isMapLocked(design, id)) continue;
      const a = areaOfCard(id);
      if ((!a || !picked.has(a)) && boxesTouch(b, r)) out.push({ kind: "object", id });
    }
    return out;
  }
  /** Where a dragged card, area or rack (or several) starts and what it can line up with (canvas px, as drawn). */
  function snapDrag(kind: string, id: string, dx: number, dy: number, ids?: string[], copy = false) {
    const boxes = mapBoxes();
    const moving = ids && ids.length > 1 ? ids : kind === "card" || kind === "area" || kind === "rack" ? [id] : [];
    const start = unionBox(moving.map((m) => boxes.get(m)).filter((b): b is SnapBox => !!b));
    if (!start) return null;
    // Not themselves, not the cards riding along with a dragged area, not the area a card sits in. (A copy lines up with its original too.)
    const skip = new Set(copy ? [] : moving);
    for (const m of moving) {
      if (!copy) for (const o of areas.find((a) => a.id === m)?.objects ?? []) skip.add(o.id);
      const home = areaOfCard(m);
      if (home) skip.add(home);
    }
    const others = [...boxes].filter(([k]) => !skip.has(k)).map(([, b]) => b);
    return snapBox({ ...start, x: start.x + dx, y: start.y + dy }, others, SNAP_PX / view.z);
  }
  /** An area or rack with one of its handles pulled by (dx, dy), and the lines the pulled sides snapped to. */
  function resizeDrag(kind: string, id: string, h: ResizeHandle, dx: number, dy: number, e: Pick<MouseEvent, "altKey" | "shiftKey" | "metaKey" | "ctrlKey">): { box: SnapBox; guides: SnapGuide[] } {
    const f = (kind === "rackw" ? layout.racks : layout.frames).find((x) => x.id === id)!;
    const from: SnapBox = { x: f.x, y: f.y, w: f.w, h: f.h };
    // Line up with everything but itself and what's in it; hold ⌘/Ctrl to size freely.
    const own = new Set([id, ...(areas.find((a) => a.id === id)?.objects.map((o) => o.id) ?? [])]);
    const others = e.metaKey || e.ctrlKey ? [] : [...mapBoxes()].filter(([k]) => !own.has(k)).map(([, b]) => b);
    const edge = { x: (h.hx < 0 ? f.x : f.x + f.w) + dx, y: (h.hy < 0 ? f.y : f.y + f.h) + dy };
    const snap = snapBox({ ...edge, w: 0, h: 0 }, others, SNAP_PX / view.z);
    const limits = kind === "rackw" ? { minW: RACK_W, maxW: RACK_MAX_W } : { minW: AREA_MIN_W, minH: f.minH, hold: f.hold ? { ...f.hold, x: f.x + f.hold.x, y: f.y + f.hold.y } : null };
    const raw = pullHandle(from, h, dx + (h.hx ? snap.dx : 0), dy + (h.hy ? snap.dy : 0), { ...limits, fromCentre: e.altKey, keepRatio: e.shiftKey && kind === "resize" });
    const x = Math.round(raw.x);
    const y = Math.round(raw.y);
    const box = { x, y, w: Math.round(raw.x + raw.w) - x, h: Math.round(raw.y + raw.h) - y };
    // Only lines a pulled side really landed on: it may have stopped short, or gone past to keep its proportions.
    const at = { x: h.hx < 0 ? box.x : box.x + box.w, y: h.hy < 0 ? box.y : box.y + box.h };
    const guides = snapBox(box, others, 0.5).guides.filter((g) => (g.axis === "x" ? h.hx : h.hy) && Math.abs(g.at - at[g.axis]) <= 0.5);
    return { box, guides };
  }
  const heightOf = (o: DeviceObject) => (o.productId ? lookup(o.productId)?.rackUnits : undefined) ?? 1;
  // Where a dragged rack device would land: the rack under the pointer, the unit under it, and whether it fits there.
  function rackDropAt(objectId: string, x: number, y: number, grab: number, copy = false): RackDrop | null {
    const o = design.objects.find((q) => q.id === objectId);
    const hit = rackUnitAt(x, y);
    if (!o || !hit) return null;
    const rack = design.racks.find((r) => r.id === hit.rackId);
    if (!rack) return null;
    const h = heightOf(o);
    const topU = Math.min(rack.sizeU, Math.max(h, hit.u + grab));
    const cells = hit.rackEl.querySelectorAll<HTMLElement>("[data-rack-u]");
    const cell = (u: number) => [...cells].find((c) => Number(c.dataset.rackU) === u);
    const a = cell(topU)?.getBoundingClientRect();
    const b = cell(topU - h + 1)?.getBoundingClientRect();
    const col = hit.rackEl.querySelector(".rack-slots")?.getBoundingClientRect();
    if (!a || !b || !col) return null;
    // Over a split unit the device goes in the half under the pointer.
    const split = rackUsage(design, rack.id, lookup).slots.find((s) => s.u === topU)?.split;
    const band = sizes["map-u-band"] * view.z;
    const bay: RackBay | undefined = split ? (x < col.left + band + (col.width - band) / 2 ? "left" : "right") : undefined;
    return {
      objectId,
      rackId: rack.id,
      topU,
      bay,
      valid: rackSpanFree(design, rack.id, topU, h, lookup, copy ? undefined : objectId, bay),
      top: (a.top - col.top) / view.z,
      height: (b.bottom - a.top) / view.z,
    };
  }
  const onUp = (e: MouseEvent) => {
    const d = drag.current;
    drag.current = null;
    if (cancelled.current) {
      cancelled.current = false;
      noClick();
    }
    if (!d) return;
    // A connected port that was pressed but not pulled: an ordinary click.
    if (d.mode === "unplug") return;
    if (d.mode !== "wire") taps.reset();
    if (d.mode === "wire") {
      noClick();
      // Dragged: drop it here. Clicked: the cable keeps following the pointer until the next click.
      if (d.moved) finishWire(wireTarget(e.clientX, e.clientY));
      else setWire((w) => (w ? { ...w, armed: true } : w));
      return;
    }
    if (d.moved) {
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
    }
    if (d.mode === "marquee") {
      setMarquee(null);
      if (!d.moved) {
        // A click on something is that thing's own click, which selects it.
        if (!d.add && !(e.target as Element | null)?.closest?.("[data-hit]")) p.select(null);
        return;
      }
      const to = toContent(e.clientX, e.clientY, viewport.current!.getBoundingClientRect());
      const a = d.from!;
      const hits = marqueeHits({ x: Math.min(a.x, to.x), y: Math.min(a.y, to.y), w: Math.abs(to.x - a.x), h: Math.abs(to.y - a.y) });
      const before: MapItem[] = d.add ? (multi.length ? multi : selection && selection.kind !== "connection" ? [selection as MapItem] : []) : [];
      const all = [...before, ...hits.filter((h) => !before.some((b) => b.id === h.id))];
      p.selectMany?.(all);
      return;
    }
    if (d.mode === "pin") {
      finishPinDrag(d.id!, d.moved ? dragging : null);
      setDragging(null);
      return;
    }
    // Comment tool: a click (not a drag) anywhere on the map starts a comment there.
    if (d.mode === "pan" && !d.moved && p.tool === "comment" && p.pins && viewport.current) {
      const pt = toContent(e.clientX, e.clientY, viewport.current.getBoundingClientRect());
      // The note opens over where the pin lands (off a device card if it was clicked on one).
      const spot = outsideCards(pt);
      p.pins.place(pinTargetAt(pt), pinAnchor({ x: e.clientX + (spot.x - pt.x) * view.z, y: e.clientY + (spot.y - pt.y) * view.z }));
      return;
    }
    if (d.mode === "item" && d.moved && dragging) {
      commitDrag(dragging);
      // A dragged group ends up selected, as in Figma.
      if (!dragging.copy && dragging.ids && dragging.ids.length > 1 && !multiIds.has(dragging.id)) p.selectMany?.(dragging.ids.map(itemOf).filter((x): x is MapItem => !!x));
    }
    setDragging(null);
    setGuides([]);
    setRackDrop(null);
    if (d.mode === "pan" && !d.moved && !(e.target as Element | null)?.closest?.("[data-hit]")) p.select(null);
  };

  useEffect(() => {
    handlers.current = { move: onMove, up: onUp };
  });

  // During a drag: pressing or letting go of a modifier counts at once, without waiting for the mouse to move, and Esc drops the drag.
  const lastMove = useRef<Point>({ x: 0, y: 0 });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const d = drag.current;
      if (!d || (d.mode !== "item" && d.mode !== "marquee")) return;
      if (e.key === "Escape" && e.type === "keydown") {
        e.preventDefault();
        e.stopImmediatePropagation();
        drag.current = null;
        cancelled.current = true;
        taps.reset();
        setDragging(null);
        setMarquee(null);
        setGuides([]);
        setRackDrop(null);
      } else if (["Alt", "Shift", "Meta", "Control"].includes(e.key) && d.mode === "item") {
        // Alt on its own would open the browser's menu on Windows.
        if (e.key === "Alt") e.preventDefault();
        if (!d.moved) return;
        const { altKey, shiftKey, metaKey, ctrlKey } = e;
        handlers.current?.move({ clientX: lastMove.current.x, clientY: lastMove.current.y, altKey, shiftKey, metaKey, ctrlKey } as MouseEvent);
      }
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
    };
  }, [taps]);

  function noClick() {
    suppressClick.current = true;
    setTimeout(() => (suppressClick.current = false), 0);
  }

  // Ports the cable being drawn can land on: open, other devices, direction fits. Value: signal matches.
  const wireFrom = wire?.from;
  const wireMoving = wire?.moving;
  const targets = useMemo(() => {
    if (!wireFrom) return null;
    // A cable being moved has left its port, so that port is open to it again.
    const open = wireMoving ? { ...design, connections: design.connections.filter((c) => c.id !== wireMoving.id) } : design;
    return new Map(candidatePorts(open, wireFrom).map((c) => [key(c.ref), { ref: c.ref, match: c.match }]));
  }, [design, wireFrom, wireMoving]);

  /** Screen point -> unscaled content coordinates. */
  const toContent = (x: number, y: number, rect: { left: number; top: number }): Point => ({ x: (x - rect.left - view.x) / view.z, y: (y - rect.top - view.y) / view.z });

  /** The highlighted port under (or near) the pointer, preferring a port whose signal matches. */
  function wireTarget(x: number, y: number): string | null {
    if (!targets || !wire) return null;
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-target]");
    if (el && viewport.current?.contains(el)) {
      const keys = el.dataset.target!.split("|").filter((k) => targets.has(k));
      const best = keys.find((k) => targets.get(k)!.match) ?? keys[0];
      if (best) return best;
    }
    const pt = toContent(x, y, wire.rect);
    let best: string | null = null;
    let bestD = SNAP / view.z;
    for (const k of targets.keys()) {
      const q = points[k];
      if (!q) continue;
      const d = Math.hypot(q.x - pt.x, q.y - pt.y);
      if (d < bestD) (best = k), (bestD = d);
    }
    return best;
  }

  function startWire(ref: PortRef, e: RMouseEvent) {
    e.stopPropagation();
    e.preventDefault();
    if (readOnly || p.tool === "hand" || wire || !points[key(ref)]) return;
    drag.current = { mode: "wire", x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
    beginWire(ref, { x: e.clientX, y: e.clientY });
  }

  function beginWire(from: PortRef, client: Point, moving?: Wire["moving"]) {
    const r = viewport.current!.getBoundingClientRect();
    lastClient.current = client;
    taps.reset();
    taps.hold([]);
    setWire({ from, moving, rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, client, armed: false, hover: null });
  }

  /** A press on a cable's end in port `end`: pulling away unplugs it there, letting go is an ordinary click. */
  function startUnplug(id: string, end: PortRef, e: RMouseEvent) {
    if (readOnly || p.tool === "hand" || wire) return;
    e.stopPropagation();
    e.preventDefault();
    drag.current = { mode: "unplug", moving: { id, end }, x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
  }

  function finishWire(target: string | null) {
    const w = wire;
    taps.reset();
    setWire(null);
    drag.current = null;
    const to = target ? targets?.get(target)?.ref : undefined;
    if (!w || !to) return;
    if (w.moving) p.moveCableEnd(w.moving.id, w.moving.end, to);
    else p.connectPorts(w.from, to);
  }

  // While a cable is out: Esc or a press outside the map drops it.
  const lastClient = useRef<Point>({ x: 0, y: 0 });
  const wiring = wire !== null;
  useEffect(() => {
    if (!wiring) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setWire(null);
      drag.current = null;
    };
    const onPress = (e: MouseEvent) => {
      if (!viewport.current?.contains(e.target as Node)) {
        setWire(null);
        drag.current = null;
      }
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onPress, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onPress, true);
    };
  }, [wiring]);

  // Pointer near an edge of the map while drawing a cable: pan towards it.
  const wireMove = useRef<(x: number, y: number) => void>(() => {});
  useEffect(() => {
    wireMove.current = (x, y) => handlers.current?.move({ clientX: x, clientY: y } as MouseEvent);
  });
  useEffect(() => {
    if (!wiring) return;
    const id = setInterval(() => {
      const v = viewport.current;
      if (!v) return;
      const r = v.getBoundingClientRect();
      const { x, y } = lastClient.current;
      const push = (d: number) => (d < EDGE ? Math.min(EDGE, EDGE - d) / 3 : 0);
      const dx = push(x - r.left) - push(r.right - x);
      const dy = push(y - r.top) - push(r.bottom - y);
      if (!dx && !dy) return;
      setView((cur) => ({ ...cur, x: cur.x + dx, y: cur.y + dy }));
      wireMove.current(x, y);
    }, 16);
    return () => clearInterval(id);
  }, [wiring]);

  const areas = useMemo(
    () =>
      design.areas.map((a) => ({
        id: a.id,
        label: a.name,
        kind: areaKindLabel(a.kind),
        objects: design.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === a.id),
      })),
    [design.areas, design.objects],
  );
  // Objects in the room but in no area (or in an area that no longer exists).
  const loose = useMemo(() => {
    const known = new Set(design.areas.map((a) => a.id));
    return design.objects.filter((o) => o.placement.kind === "room" || (o.placement.kind === "area" && !known.has(o.placement.areaId)));
  }, [design.areas, design.objects]);

  // Where everything sits: stored positions and sizes, or an automatic column layout.
  const layout = useMemo(() => {
    const L = design.layout ?? {};
    const cards: Record<string, Point> = {};
    const free: Record<string, Point> = {};
    const frames: Frame[] = [];
    let cursor = MARGIN;
    for (const a of areas) {
      let bottom = HEAD - GAP;
      let right = AREA_MIN_W;
      let left = Infinity;
      let top = Infinity;
      const auto: DeviceObject[] = [];
      // Saved card positions keep inside the area's padding, and a card that has
      // grown since it was placed pushes the cards below it down, so cards in
      // a column never overlap and stay one gap apart.
      const placed = a.objects
        .filter((o) => L[o.id])
        .map((o) => ({ o, x: Math.max(PAD_X, L[o.id]!.x), y: Math.max(HEAD, L[o.id]!.y) }))
        .sort((p, q) => p.y - q.y);
      for (const p of placed) {
        for (const above of placed) {
          if (above === p) break;
          const sameColumn = Math.abs(above.x - p.x) < CARD_W;
          const aboveBottom = cards[above.o.id]!.y + (heights[above.o.id] ?? 120);
          if (sameColumn && p.y < aboveBottom + GAP) p.y = aboveBottom + GAP;
        }
        cards[p.o.id] = { x: p.x, y: p.y };
        left = Math.min(left, p.x - PAD_X);
        top = Math.min(top, p.y - HEAD);
        bottom = Math.max(bottom, p.y + (heights[p.o.id] ?? 120));
        right = Math.max(right, p.x + CARD_W + PAD_X);
      }
      for (const o of a.objects) if (!L[o.id]) auto.push(o);
      for (const o of auto) {
        cards[o.id] = { x: PAD_X, y: bottom + GAP };
        left = 0;
        top = Math.min(top, bottom + GAP - HEAD);
        bottom += GAP + (heights[o.id] ?? 120);
      }
      const minH = Math.max(bottom, HEAD + (a.objects.length ? 0 : gap.xl)) + GAP + PAD;
      const box = L[a.id];
      const pos = box ?? { x: cursor, y: MARGIN };
      const w = Math.max(right, box?.w ?? 0);
      frames.push({ id: a.id, x: pos.x, y: pos.y, w, h: Math.max(minH, box?.h ?? 0), ...(a.objects.length ? { hold: { x: left, y: top, w: Math.max(...a.objects.map((o) => cards[o.id]!.x)) + CARD_W + PAD_X - left, h: minH - top } } : { minH }) });
      cursor = Math.max(cursor, pos.x + w + COL_GAP);
    }
    // Loose objects: where they were dropped, or stacked in a column after the areas.
    let looseY = MARGIN;
    let looseCol = false;
    for (const o of loose) {
      const pos = L[o.id];
      if (pos) free[o.id] = { x: pos.x, y: pos.y };
      else {
        free[o.id] = { x: cursor, y: looseY };
        looseY += (heights[o.id] ?? 120) + GAP;
        looseCol = true;
      }
    }
    if (looseCol) cursor += CARD_W + COL_GAP;
    const racks: Frame[] = design.racks.map((r) => {
      const pos = L[r.id] ?? { x: cursor, y: MARGIN };
      const w = rackWidth(L[r.id]?.w ?? RACK_W);
      if (!L[r.id]) cursor += w + COL_GAP;
      return { id: r.id, x: pos.x, y: pos.y, w, h: heights[r.id] ?? 400 };
    });
    const looseFrames = loose.map((o) => ({ id: o.id, x: free[o.id]!.x, y: free[o.id]!.y, w: CARD_W, h: heights[o.id] ?? 120 }));
    // Things can be dragged above or left of the start; shift the drawing so nothing is cut off.
    // Stored positions stay as they are: `origin` is added when drawing and taken off when saving.
    const all0 = [...frames, ...racks, ...looseFrames];
    const ox = Math.max(0, MARGIN - Math.min(MARGIN, ...all0.map((f) => f.x)));
    const oy = Math.max(0, MARGIN - Math.min(MARGIN, ...all0.map((f) => f.y)));
    for (const f of [...frames, ...racks, ...looseFrames]) (f.x += ox), (f.y += oy);
    for (const id of Object.keys(free)) free[id] = { x: free[id]!.x + ox, y: free[id]!.y + oy };
    const all = all0;
    const w = Math.max(...all.map((f) => f.x + f.w), 400) + MARGIN;
    const h = Math.max(...all.map((f) => f.y + f.h), 300) + MARGIN;
    return { cards, free, frames, racks, w, h, origin: { x: ox, y: oy } };
  }, [areas, loose, design.racks, design.layout, heights, readOnly]);

  // When the drawing shifts to make room above/left, move the view the other way so nothing jumps.
  const lastOrigin = useRef(layout.origin);
  useLayoutEffect(() => {
    const prev = lastOrigin.current;
    lastOrigin.current = layout.origin;
    const dx = layout.origin.x - prev.x;
    const dy = layout.origin.y - prev.y;
    if (dx || dy) setView((v) => ({ ...v, x: v.x - dx * v.z, y: v.y - dy * v.z }));
  }, [layout.origin]);

  // Apply the in-progress drag offset to whatever is being dragged.
  const shift = (kind: string, id: string, pt: Point): Point =>
    dragging && !dragging.copy && ((dragging.kind === kind && dragging.id === id) || (kind !== "pin" && dragging.kind !== "pin" && !!dragging.ids?.includes(id)))
      ? { x: pt.x + dragging.dx, y: pt.y + dragging.dy }
      : pt;
  // An area or rack as drawn: moving, or live while one of its handles is pulled (what's in an area stays put then).
  const boxOf = (kind: "area" | "rack", f: Frame): SnapBox => (dragging?.box && dragging.id === f.id ? dragging.box : { ...shift(kind, f.id, f), w: f.w, h: f.h });
  // What moves with the drag: lifted off the map (the original stays down when a copy is dragged).
  const isLifted = (id: string) => !!dragging && !dragging.copy && (dragging.id === id || !!dragging.ids?.includes(id));

  // While a card is dragged: where it is on the canvas and which area (if any) it would land in.
  const dropArea = (() => {
    if (!dragging || dragging.kind !== "card" || (dragging.ids?.length ?? 0) > 1) return null;
    const o = design.objects.find((x) => x.id === dragging.id);
    if (!o || o.placement.kind === "rack") return null;
    const homeId = o.placement.kind === "area" && layout.frames.some((f) => f.id === (o.placement as { areaId: string }).areaId) ? o.placement.areaId : null;
    const home = homeId ? layout.frames.find((f) => f.id === homeId)! : null;
    const start = home ? { x: home.x + layout.cards[o.id]!.x, y: home.y + layout.cards[o.id]!.y } : layout.free[o.id];
    if (!start) return null;
    const abs = { x: start.x + dragging.dx, y: start.y + dragging.dy };
    const cx = abs.x + CARD_W / 2;
    const cy = abs.y + 16;
    // Areas can overlap; the smallest one under the card wins (an area drawn inside another).
    const target =
      layout.frames
        .filter((f) => cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h)
        .sort((a, b) => a.w * a.h - b.w * b.h)[0] ?? null;
    return { homeId, target, abs };
  })();

  const round = (pt: Point) => ({ x: Math.round(pt.x), y: Math.round(pt.y) });
  // Canvas position (as drawn) -> stored position.
  const store = (pt: Point) => round({ x: pt.x - layout.origin.x, y: pt.y - layout.origin.y });
  // Pin everything that's auto-placed, so the auto layout doesn't reshuffle around a change.
  function autoPins() {
    const L = design.layout ?? {};
    const pins: Record<string, LayoutBox> = {};
    for (const f of [...layout.frames, ...layout.racks]) if (!L[f.id]) pins[f.id] = store(f);
    for (const [id, pt] of Object.entries(layout.cards)) if (!L[id]) pins[id] = pt;
    for (const [id, pt] of Object.entries(layout.free)) if (!L[id]) pins[id] = store(pt);
    return pins;
  }

  function spotBelow() {
    const all = [...layout.frames, ...layout.racks, ...Object.keys(layout.free).map((id) => ({ ...layout.free[id]!, h: heights[id] ?? 120 }))];
    const at = all.length ? { x: MARGIN, y: Math.max(...all.map((f) => f.y + f.h)) + 2 * MARGIN } : { x: MARGIN, y: MARGIN };
    return { pins: autoPins(), at: store(at), areaW: AREA_MIN_W, rackW: RACK_W, cardW: CARD_W, gap: COL_GAP };
  }

  function nudge(sel: NonNullable<Selection>, dx: number, dy: number) {
    if (readOnly || sel.kind === "connection" || sel.kind === "bundle" || isMapLocked(design, sel.id)) return;
    const L = design.layout ?? {};
    if (sel.kind === "area" || sel.kind === "rack") {
      const f = [...layout.frames, ...layout.racks].find((x) => x.id === sel.id);
      if (f) p.onLayout({ ...autoPins(), [sel.id]: { ...L[sel.id], ...store({ x: f.x + dx, y: f.y + dy }) } });
      return;
    }
    const o = design.objects.find((x) => x.id === sel.id);
    if (!o) return;
    if (o.placement.kind === "rack") {
      // Up/down a unit at a time; it stays put when the next unit is taken.
      if (dy) p.moveRackDevice?.(o.id, o.placement.rackId, o.placement.startU + heightOf(o) - 1 - Math.sign(dy));
      return;
    }
    const card = layout.cards[o.id];
    const free = layout.free[o.id];
    if (card) p.onLayout({ ...autoPins(), [o.id]: round({ x: Math.max(PAD_X, card.x + dx), y: Math.max(HEAD, card.y + dy) }) });
    else if (free) p.onLayout({ ...autoPins(), [o.id]: store({ x: free.x + dx, y: free.y + dy }) });
  }

  /** ⌥/Alt was held as the drag ended: leave copies where it ended, and the originals as they were. */
  function copyDrag(d: Dragging) {
    const pins = autoPins();
    if (d.kind === "rackdev") {
      const o = design.objects.find((x) => x.id === d.id);
      if (o && rackDrop?.valid && rackDrop.objectId === d.id)
        p.onDuplicate?.([{ item: { kind: "object", id: d.id }, slot: { rackId: rackDrop.rackId, startU: rackDrop.topU - heightOf(o) + 1, ...(rackDrop.bay ? { bay: rackDrop.bay } : {}) } }], pins, null);
      return;
    }
    const by = { x: Math.round(d.dx), y: Math.round(d.dy) };
    if (d.kind === "card" && dropArea) {
      const { target, abs } = dropArea;
      const at = target ? round({ x: Math.max(PAD_X, abs.x - target.x), y: Math.max(HEAD, abs.y - target.y) }) : store(abs);
      return p.onDuplicate?.([{ item: { kind: "object", id: d.id }, at, areaId: target?.id ?? null }], pins, by);
    }
    const boxes = mapBoxes();
    const spots = movable(d.ids && d.ids.length > 1 ? d.ids : [d.id]).flatMap((id): CopySpot[] => {
      const item = itemOf(id);
      const b = boxes.get(id)!;
      const to = placeAt(id, { x: b.x + d.dx, y: b.y + d.dy });
      return item && to ? [{ item, at: { x: to[1].x, y: to[1].y } }] : [];
    });
    if (spots.length) p.onDuplicate?.(spots, pins, by);
  }

  function commitDrag(d: Dragging) {
    if (d.copy) return copyDrag(d);
    if (d.ids && d.ids.length > 1 && (d.kind === "card" || d.kind === "area" || d.kind === "rack")) return moveMany(d.ids, d.dx, d.dy);
    if (d.kind === "rackdev") {
      if (rackDrop?.valid && rackDrop.objectId === d.id) p.moveRackDevice?.(d.id, rackDrop.rackId, rackDrop.topU, rackDrop.bay);
      return;
    }
    const L = design.layout ?? {};
    const pins = autoPins();
    if (d.kind === "area" || d.kind === "rack") {
      const f = [...layout.frames, ...layout.racks].find((x) => x.id === d.id);
      if (f) p.onLayout({ ...pins, [d.id]: { ...L[d.id], ...store({ x: f.x + d.dx, y: f.y + d.dy }) } });
      return;
    }
    if (d.kind === "rackw") {
      if (d.box) p.onLayout({ ...pins, [d.id]: { ...store(d.box), w: rackWidth(d.box.w) } });
      return;
    }
    if (d.kind === "resize") {
      const f = layout.frames.find((x) => x.id === d.id);
      if (!f || !d.box) return;
      const was = L[d.id];
      // A side that wasn't pulled keeps following the cards, as before.
      const w = d.box.w !== f.w ? d.box.w : was?.w;
      const h = d.box.h !== f.h ? d.box.h : was?.h;
      // Cards are stored from the area's top-left corner: when that moved, they stay where they were on the map.
      const by = { x: f.x - d.box.x, y: f.y - d.box.y };
      const held = by.x || by.y ? Object.fromEntries((areas.find((a) => a.id === d.id)?.objects ?? []).map((o) => [o.id, round({ x: layout.cards[o.id]!.x + by.x, y: layout.cards[o.id]!.y + by.y })])) : {};
      p.onLayout({ ...pins, ...held, [d.id]: { ...store(d.box), ...(w ? { w } : {}), ...(h ? { h } : {}) } }, undefined, { [d.id]: { ...was, ...store(f) } });
      return;
    }
    if (!dropArea) return;
    const { target, abs, homeId } = dropArea;
    const pos = target ? round({ x: Math.max(PAD_X, abs.x - target.x), y: Math.max(HEAD, abs.y - target.y) }) : store(abs);
    const targetId = target?.id ?? null;
    p.onLayout({ ...pins, [d.id]: pos }, targetId !== homeId ? { objectId: d.id, areaId: targetId } : undefined);
  }

  const connected = useMemo(() => new Set(design.connections.flatMap((c) => [key(c.from), key(c.to)])), [design.connections]);
  // Each connected port shows the state of its cable(s): defined (green), not yet (amber) or flagged (red).
  const portStates = useMemo(() => {
    const rank = { done: 0, todo: 1, error: 2 } as const;
    const m = new Map<string, CableState>();
    for (const c of design.connections) {
      const st = cableState(c, p.checks);
      for (const k of [key(c.from), key(c.to)]) {
        const was = m.get(k);
        if (!was || rank[st] > rank[was]) m.set(k, st);
      }
    }
    return m;
  }, [design.connections, p.checks]);

  // Comment pins: drawn at their spot (on top of an area, they move with it), constant size on screen.
  const pinThreads = useMemo(() => (p.pins && !snapshot ? commentThreads(p.pins.comments).filter((t) => isPin(t.root)) : []), [p.pins, snapshot]);
  function pinAt(t: { position: Point; areaId?: string }): Point {
    const f = t.areaId ? layout.frames.find((x) => x.id === t.areaId) : undefined;
    if (f) {
      const pos = shift("area", f.id, f);
      return outsideCards({ x: pos.x + t.position.x, y: pos.y + t.position.y });
    }
    // Older pins left on a device card show just beside it.
    return outsideCards({ x: t.position.x + layout.origin.x, y: t.position.y + layout.origin.y });
  }
  /**
   * Comments go on the map, never inside a device: a spot on a card moves to
   * just past its nearer side edge.
   */
  function outsideCards(pt: Point): Point {
    const c = content.current;
    if (!c) return pt;
    // Measured within the drawing as it is on the page now: when the view has just moved, `view` is a step ahead of it.
    const base = c.getBoundingClientRect();
    const z = base.width / (c.offsetWidth || 1) || 1;
    for (const el of c.querySelectorAll<HTMLElement>("[data-card]")) {
      const r = el.getBoundingClientRect();
      const a = { x: (r.left - base.left) / z, y: (r.top - base.top) / z };
      const b = { x: (r.right - base.left) / z, y: (r.bottom - base.top) / z };
      if (pt.x < a.x || pt.x > b.x || pt.y < a.y || pt.y > b.y) continue;
      return { x: pt.x - a.x < b.x - pt.x ? a.x - PIN_CLEAR : b.x + PIN_CLEAR, y: pt.y };
    }
    return pt;
  }
  /** A spot on the map (as drawn) -> a pin target; inside an area (the smallest, if they overlap), relative to it. */
  function pinTargetAt(at: Point): PinTarget {
    const pt = outsideCards(at);
    const f = layout.frames
      .filter((x) => pt.x >= x.x && pt.x <= x.x + x.w && pt.y >= x.y && pt.y <= x.y + x.h)
      .sort((a, b) => a.w * a.h - b.w * b.h)[0];
    return f ? { kind: "canvas", pinned: true, position: round({ x: pt.x - f.x, y: pt.y - f.y }), areaId: f.id } : { kind: "canvas", pinned: true, position: store(pt) };
  }
  /**
   * Older comments attached to an object, cable or area become pins: just past
   * the top right corner of what they were on (one under the other when there
   * are several), or midway along a cable.
   */
  function attachedSpots(): Map<string, PinTarget> {
    const spots = new Map<string, PinTarget>();
    const c = content.current;
    if (!c) return spots;
    const base = c.getBoundingClientRect();
    const z = base.width / (c.offsetWidth || 1) || 1;
    const stacked = new Map<string, number>();
    for (const { root } of commentThreads(design.comments)) {
      const t = root.target;
      if (t.kind === "canvas") continue;
      const id = t.kind === "object" ? t.objectId : t.kind === "area" ? t.areaId : t.connectionId;
      const n = stacked.get(id) ?? 0;
      let at: Point | null = null;
      if (t.kind === "connection") {
        const cable = design.connections.find((x) => x.id === id);
        const a = cable && points[key(cable.from)];
        const b = cable && points[key(cable.to)];
        if (a && b) at = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      } else {
        const r = c.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)?.getBoundingClientRect();
        // A pin's point is its bottom left corner. Beside an area it sits lower, clear of the next area's name.
        if (r) at = { x: (r.right - base.left) / z + PIN_CLEAR, y: (r.top - base.top) / z + sizes["control-md"] * (t.kind === "area" ? 2 : 1) };
      }
      if (!at) continue;
      stacked.set(id, n + 1);
      spots.set(root.id, pinTargetAt({ x: at.x, y: at.y + n * (sizes["control-md"] + gap.xs) }));
    }
    return spots;
  }
  const settleRef = useRef<() => void>(() => {});
  settleRef.current = () => {
    const spots = attachedSpots();
    if (spots.size) p.pins?.settle(spots);
  };
  // Once the cards have been measured and stacked: positions are not final on the first draw.
  const attached = !!p.pins && !snapshot && design.comments.some(isAttached);
  useEffect(() => {
    if (!attached) return;
    const timer = setTimeout(() => settleRef.current(), 100);
    return () => clearTimeout(timer);
  }, [attached, layout, points]);
  function startPinDrag(id: string, e: RMouseEvent) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    drag.current = { mode: "pin", kind: "pin", id, x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
  }
  function finishPinDrag(id: string, moved: { kind: string; id: string; dx: number; dy: number } | null) {
    const t = pinThreads.find((x) => x.root.id === id)?.root.target;
    if (!p.pins || !t || t.kind !== "canvas") return;
    if (moved?.kind === "pin" && moved.id === id) {
      const from = pinAt(t);
      p.pins.move(id, pinTargetAt({ x: from.x + moved.dx, y: from.y + moved.dy }));
      return;
    }
    const el = content.current?.querySelector<HTMLElement>(`[data-pin="${CSS.escape(id)}"]`);
    const r = el?.getBoundingClientRect();
    p.pins.open(id, r ? pinAnchor({ x: r.left, y: r.bottom }) : { x: window.innerWidth / 2, y: window.innerHeight / 3 });
  }
  function revealPin(id: string): Anchor | null {
    const t = pinThreads.find((x) => x.root.id === id)?.root.target;
    const v = viewport.current;
    if (!t || t.kind !== "canvas" || !v) return null;
    const pt = pinAt(t);
    let { x, y } = view;
    const sx = x + pt.x * view.z;
    const sy = y + pt.y * view.z;
    const m = gap.xl * 2;
    if (sx < m || sx > v.clientWidth - m - sizes["popover-md"] || sy < m || sy > v.clientHeight - TOOLBAR_ROOM - m) {
      x = v.clientWidth / 3 - pt.x * view.z;
      y = v.clientHeight / 3 - pt.y * view.z;
      setView({ ...view, x, y });
    }
    const r = v.getBoundingClientRect();
    return pinAnchor({ x: r.left + x + pt.x * view.z, y: r.top + y + pt.y * view.z });
  }
  const pinScale = { transform: `scale(${1 / view.z}) translateY(-100%)`, ...strokeAt(1) };

  const wireProps: WireProps = { from: wire ? key(wire.from) : null, targets, hover: wire?.hover ?? null, start: startWire, unplug: (end, e) => {
    const c = connectionsAt(design, end)[0];
    if (c) startUnplug(c.id, end, e);
  } };
  const rackDrag = dragging?.kind === "rackdev" && !dragging.copy ? { id: dragging.id, dy: dragging.dy } : null;
  const loads = useMemo(() => designLoads(design, lookup).racks, [design, lookup]);
  // Shift-click adds to (or takes out of) the selection; rack devices and cables stay single.
  const pick = (s: Selection) => {
    const inRack = s?.kind === "object" && design.objects.find((o) => o.id === s.id)?.placement.kind === "rack";
    if (shiftClick.current && s && s.kind !== "connection" && s.kind !== "bundle" && !inRack && p.toggleSelect) p.toggleSelect(s as MapItem);
    else p.select(s);
  };
  const actions: CanvasActions = { ...p, select: pick };
  const mapView = useMapView();
  const cableMode: CableMode = p.snapshot ? "show" : mapView.cables;
  // Hint mode: the port (or rack chip) and the stub under the pointer open their cables and light the far ports.
  const [hoverPorts, setHoverPorts] = useState<string[]>([]);
  const [hoverCable, setHoverCable] = useState<string | null>(null);
  const litPorts = useMemo(() => {
    const lit = new Set<string>();
    if (cableMode !== "hint" || (!hoverPorts.length && !hoverCable)) return lit;
    for (const c of design.connections) {
      const ends = { id: c.id, from: key(c.from), to: key(c.to) };
      if (hoverPorts.some((h) => revealed(ends, { hoverPort: h })) || revealed(ends, { hoverCable })) (lit.add(ends.from), lit.add(ends.to));
    }
    return lit;
  }, [cableMode, hoverPorts, hoverCable, design.connections]);
  const [imageTop, setImageTop] = useState<SVGGElement | null>(null);
  // A picture pasted (⌘V) while the map is open lands in the middle of the view.
  const dropRef = useRef(p.onDropImages);
  dropRef.current = readOnly || p.snapshot ? undefined : p.onDropImages;
  const placeAtCentre = useRef<() => { at: Point; per: number } | null>(() => null);
  placeAtCentre.current = () => {
    const v = viewport.current;
    if (!v) return null;
    const r = v.getBoundingClientRect();
    return { at: store(toContent(r.left + r.width / 2, r.top + r.height / 2, r)), per: 1 / view.z };
  };
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const files = imageFiles(e.clipboardData);
      const target = e.target as HTMLElement | null;
      if (!files.length || !dropRef.current || target?.closest?.("input, textarea, [contenteditable=true]")) return;
      const c = placeAtCentre.current();
      if (!c) return;
      e.preventDefault();
      dropRef.current(files, c.at, c.per);
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, []);
  const trackPort = (e: RMouseEvent) => {
    if (cableMode !== "hint") return;
    const t = e.target as Element;
    const el = t.closest(".port")?.querySelector<HTMLElement>("[data-ports]") ?? t.closest<HTMLElement>("[data-ports]");
    const next = el?.dataset.ports ?? "";
    if (next !== hoverPorts.join("|")) setHoverPorts(next ? next.split("|") : []);
  };
  // As in Figma, things light up as the drag box reaches them, before it is let go.
  const boxed: ReadonlySet<string> = marquee ? new Set(marqueeHits(marquee).map((h) => h.id)) : NONE_BOXED;
  const cardProps = { zoom: view.z, openDevices: p.openDevices, litPorts, loads, design, lookup, kinds: p.kinds, connected, portStates, selection, multiIds, hoverId: p.hoverId ?? null, boxed, readOnly, picking: p.picking, actions, checks: p.checks, rackDrag, rackDrop, wire: wireProps };

  // Area names stay the same size on screen at every zoom, like frame names
  // in Figma: the label is scaled back by the inverse of the canvas zoom.
  // It is capped at the area's on-screen width (less the inset) and the
  // name truncates, so a zoomed-out map doesn't stack labels on each other.
  // Thumbnails (snapshot) scale with the drawing.
  const labelStyle = (areaW: number) =>
    snapshot ? undefined : { transform: `scale(${1 / view.z})`, ...strokeAt(1), maxWidth: Math.max(0, areaW * view.z) };

  /**
   * The copy being dragged with ⌥/Alt, drawn where it is. It has its own layer
   * beside the map's content, so its ports and cards aren't measured as the
   * originals'.
   */
  const ghost = (() => {
    if (!dragging?.copy) return null;
    const drawn = mapBoxes();
    const still = { ...cardProps, selection: null, hoverId: null, boxed: NONE_BOXED };
    const by = (b: Point): Point => ({ x: b.x + dragging.dx, y: b.y + dragging.dy });
    const card = (o: DeviceObject) => drawn.has(o.id) && <ObjectCard key={o.id} object={o} pos={by(drawn.get(o.id)!)} lifted {...still} />;
    if (dragging.kind === "rackdev") {
      const o = design.objects.find((x) => x.id === dragging.id);
      const b = boxes.find((x) => x.id === dragging.id);
      if (!o || !b) return null;
      return (
        <div className="ghost-dev" style={{ left: by(b).x, top: by(b).y, width: b.w }}>
          <RackDevCard obj={o} half={o.placement.kind === "rack" && !!o.placement.bay} c={still} />
        </div>
      );
    }
    return movable(dragging.ids && dragging.ids.length > 1 ? dragging.ids : [dragging.id]).map((id) => {
      const b = drawn.get(id)!;
      const a = areas.find((x) => x.id === id);
      if (a)
        return (
          <div key={id}>
            <div className="area sel" style={{ left: by(b).x, top: by(b).y, width: b.w, height: b.h }}>
              <AreaOutline w={b.w} h={b.h} zoom={view.z} />
              <span className="area-label" style={labelStyle(b.w)}>
                <Icon name="area" size="sm" />
                <span className="map-name">{a.label}</span>
              </span>
            </div>
            {a.objects.map(card)}
          </div>
        );
      const r = design.racks.find((x) => x.id === id);
      if (r) return <RackView key={id} rack={r} pos={by(b)} width={b.w} {...still} />;
      const o = design.objects.find((x) => x.id === id);
      return o ? card(o) : null;
    });
  })();

  // Hovering an area's name shows its drawing from the sketch, after a short pause like other tooltips.
  const [peek, setPeek] = useState<{ name: string; svg: string; x: number; y: number; above: boolean } | null>(null);
  const peekTimer = useRef<number>(0);
  const peekArea = (id: string | null, name = "", el?: HTMLElement) => {
    window.clearTimeout(peekTimer.current);
    if (!id || !el) return setPeek(null);
    const svg = p.areaSketch?.(id);
    if (!svg) return;
    peekTimer.current = window.setTimeout(() => {
      const r = el.getBoundingClientRect();
      // Above the name, or below it when there's no room above.
      const above = r.top > sizes["popover-md"];
      setPeek({ name, svg, x: r.left, y: above ? r.top : r.bottom, above });
    }, TIP_DELAY_MS);
  };
  useEffect(() => () => window.clearTimeout(peekTimer.current), []);

  // Teammates' selections: a ring in their colour on the item (data-peer = colour index).
  const peerSel = (p.peers ?? [])
    .filter((q) => q.selection)
    .map((q) => `${q.selection!.id}:${q.color}`)
    .join("|");
  useLayoutEffect(() => {
    const c = content.current;
    if (!c) return;
    c.querySelectorAll<HTMLElement>("[data-peer]").forEach((el) => delete el.dataset.peer);
    for (const part of peerSel ? peerSel.split("|") : []) {
      const cut = part.lastIndexOf(":");
      const el = c.querySelector<HTMLElement>(`[data-id="${CSS.escape(part.slice(0, cut))}"]`);
      if (el) el.dataset.peer = part.slice(cut + 1);
    }
  });

  const pointer = p.onPointer;
  const onPointerMove = (e: RMouseEvent) => {
    if (!pointer || snapshot) return;
    const r = viewport.current!.getBoundingClientRect();
    const pt = toContent(e.clientX, e.clientY, r);
    pointer({ x: Math.round(pt.x), y: Math.round(pt.y) });
  };

  return (
    <div
      ref={viewport}
      onMouseMove={onPointerMove}
      onMouseOver={trackPort}
      onDragOver={(e) => {
        if (!p.onDropImages || readOnly || !dragHasFiles(e.dataTransfer)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(e) => {
        if (!p.onDropImages || readOnly || !viewport.current) return;
        const files = imageFiles(e.dataTransfer);
        if (!dragHasFiles(e.dataTransfer)) return;
        e.preventDefault();
        p.onDropImages(files, store(toContent(e.clientX, e.clientY, viewport.current.getBoundingClientRect())), 1 / view.z);
      }}
      onMouseLeave={() => (pointer?.(null), setHoverPorts([]))}
      style={p.tool === "comment" ? { cursor: COMMENT_CURSOR } : undefined}
      className={`canvas tool-${p.tool} ${dragging ? "dragging" : ""}${dragging?.handle ? ` resize-${resizeCursor(dragging.handle.hx, dragging.handle.hy)}` : ""}${dragging?.copy ? " copying" : ""}${p.checks.focus ? " checking" : ""}${wire ? " wiring" : ""}${wire?.hover ? " wire-over" : ""}${snapshot ? " snapshot" : ""}`}
      onMouseDownCapture={(e) => {
        // A clicked-out cable lands with the next click: on a highlighted port, or nowhere.
        if (!wire?.armed || e.button !== 0) return;
        e.stopPropagation();
        e.preventDefault();
        noClick();
        finishWire(wireTarget(e.clientX, e.clientY));
      }}
      onMouseDown={onDown}
      onContextMenu={(e) => {
        if (!p.onMenu || snapshot) return;
        e.preventDefault();
        const t = e.target as HTMLElement;
        if (t.closest("input, textarea")) return;
        const conn = t.closest<HTMLElement>("[data-conn]")?.dataset.conn;
        const id = t.closest<HTMLElement>("[data-id]")?.dataset.id;
        const item = conn ? null : id ? itemOf(id) : null;
        p.onMenu(conn ? { kind: "connection", id: conn } : item, { x: e.clientX, y: e.clientY });
      }}
      onClickCapture={(e) => {
        shiftClick.current = e.shiftKey;
        if (suppressClick.current) {
          e.stopPropagation();
          e.preventDefault();
        }
      }}
    >
      <div ref={content} className="canvas-content" style={{ width: layout.w, height: layout.h, transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, ...strokeAt(view.z) }}>
        {p.images && !snapshot && (
          <svg className="map-images" width={layout.w} height={layout.h}>
            {p.images(layout.origin, view.z, imageTop)}
          </svg>
        )}
        {areas.map((a) => {
          const f = layout.frames.find((x) => x.id === a.id)!;
          const { w, h, ...pos } = boxOf("area", f);
          const sel = (selection?.kind === "area" && selection.id === a.id) || multiIds.has(a.id);
          const drop = dropArea?.target?.id === a.id && dropArea.homeId !== a.id;
          const locked = isMapLocked(design, a.id);
          // Edges under the name, corners over it.
          const handles = (list: ResizeHandle[]) =>
            !readOnly &&
            !locked &&
            list.map((r) => (
              <span
                key={`${r.hx}${r.hy}`}
                className={`resize-handle ${r.hx && r.hy ? "corner" : "edge"} ${r.hy < 0 ? "n" : r.hy > 0 ? "s" : ""}${r.hx < 0 ? "w" : r.hx > 0 ? "e" : ""}`}
                data-drag={`resize|${a.id}|${r.hx}|${r.hy}`}
                title={`Drag to resize this area (${keyLabel("Alt")} from its center)${a.objects.length ? " · double-click to tidy it" : ""}`}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (p.tool === "select") p.onTidyAreas?.([a.id]);
                }}
              />
            ));
          return (
            <div
              key={a.id}
              className={`area ${sel ? "sel" : ""} ${(p.hoverId === a.id || boxed.has(a.id)) && !sel ? "hover" : ""} ${drop ? "drop" : ""} ${locked ? "locked" : ""}`}
              data-id={a.id}
              data-hit
              data-drag={`area|${a.id}`}
              style={{ left: pos.x, top: pos.y, width: w, height: h }}
              onClick={(e) => (e.stopPropagation(), pick({ kind: "area", id: a.id }))}
            >
              <AreaOutline w={w} h={h} zoom={view.z} />
              {handles(RESIZE_HANDLES.filter((r) => !r.hx || !r.hy))}
              <span className="area-label" onMouseEnter={(e) => peekArea(a.id, a.label, e.currentTarget)} onMouseLeave={() => peekArea(null)} onMouseDown={() => peekArea(null)} data-route-box={`label:${a.id}`} data-route-fixed="1" style={labelStyle(w)} title={readOnly || p.areaSketch?.(a.id) ? undefined : locked ? "Locked · unlock it to move or resize · double-click to rename" : a.kind && a.kind.toLowerCase() !== a.label.toLowerCase() ? `${a.label} · ${a.kind} — drag to move · double-click to rename` : "Drag to move · double-click to rename"}>
                <Icon name="area" size="sm" />
                <EditableName value={a.label} readOnly={readOnly} onRename={(name) => p.rename("area", a.id, name)} />
                {locked && <span className="lock-mark"><Icon name="lock" size="xs" /></span>}
              </span>
              {a.objects.length === 0 && <div className="area-empty" style={{ left: PAD_X, top: HEAD }}>No objects here yet.</div>}
              {handles(RESIZE_HANDLES.filter((r) => r.hx && r.hy))}
            </div>
          );
        })}
        {areas.flatMap((a) => {
          const f = layout.frames.find((x) => x.id === a.id)!;
          const areaPos = shift("area", a.id, f);
          return a.objects.map((o) => {
            const rel = layout.cards[o.id]!;
            const pos = shift("card", o.id, { x: areaPos.x + rel.x, y: areaPos.y + rel.y });
            return <ObjectCard key={o.id} object={o} pos={pos} lifted={isLifted(o.id)} {...cardProps} />;
          });
        })}
        {loose.map((o) => (
          <ObjectCard key={o.id} object={o} pos={shift("card", o.id, layout.free[o.id]!)} lifted={isLifted(o.id)} loose {...cardProps} />
        ))}
        {design.racks.map((r) => {
          const f = layout.racks.find((x) => x.id === r.id)!;
          const b = boxOf("rack", f);
          return <RackView key={r.id} rack={r} pos={b} width={b.w} {...cardProps} />;
        })}
        {multi.length > 1 &&
          (() => {
            const boxes = mapBoxes();
            const b = unionBox(multi.map((i) => boxes.get(i.id)).filter((x): x is SnapBox => !!x).map((x, k) => {
              const id = multi.filter((i) => boxes.has(i.id))[k]!.id;
              const pt = shift(itemOf(id)?.kind === "object" ? "card" : itemOf(id)!.kind, id, x);
              return { ...x, x: pt.x, y: pt.y };
            }));
            const m = gap.xs / view.z;
            return b && <div className="multi-box" style={{ left: b.x - m, top: b.y - m, width: b.w + 2 * m, height: b.h + 2 * m, borderWidth: 1 / view.z }} />;
          })()}
        {marquee && <div className="marquee" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h, borderWidth: 1 / view.z }} />}
        {guides.map((g, i) => (
          <div
            key={i}
            className="snap-guide"
            style={g.axis === "x" ? { left: g.at, top: g.from, height: g.to - g.from, width: 1 / view.z } : { top: g.at, left: g.from, width: g.to - g.from, height: 1 / view.z }}
          />
        ))}
        {cableMode !== "hide" && <Cables
          mode={cableMode}
          hoverPorts={hoverPorts}
          hoverCable={hoverCable}
          lifted={wire?.moving?.id}
          onHoverCable={setHoverCable}
          labels={mapView.cableIds || !!p.snapshot}
          bundled={mapView.bundle}
          design={design}
          checks={p.checks}
          lookup={lookup}
          points={points}
          boxes={boxes}
          size={size}
          zoom={view.z}
          selection={selection}
          onSelect={p.select}
          onPin={readOnly || p.snapshot ? undefined : p.pinCable}
          onUnplug={readOnly || p.snapshot ? undefined : startUnplug}
        />}
        {/* A selected picture's frame and corner handles, above areas and cards so they can always be grabbed. */}
        {p.images && !snapshot && (
          <svg className="map-images" width={layout.w} height={layout.h}>
            <g ref={setImageTop} />
          </svg>
        )}
        {wire && points[key(wire.from)] && (
          <DraftCable from={points[key(wire.from)]!} to={wire.hover ? points[wire.hover] : undefined} free={toContent(wire.client.x, wire.client.y, wire.rect)} size={size} />
        )}
        {pinThreads.map(({ root, replies }) => {
          const open = p.pins!.openId === root.id;
          if (root.resolved && !open && !p.pins!.showResolved) return null;
          const t = root.target as PinTarget;
          const pos = shift("pin", root.id, pinAt(t));
          return (
            <button
              key={root.id}
              className={`pin${open ? " open" : ""}${dragging?.kind === "pin" && dragging.id === root.id ? " lifted" : ""}`}
              data-pin={root.id}
              data-hit
              style={{ left: pos.x, top: pos.y, ...pinScale }}
              title={`${root.author}: ${root.text}${replies.length ? ` (${replies.length} ${replies.length === 1 ? "reply" : "replies"})` : ""}`}
              onMouseDown={(e) => startPinDrag(root.id, e)}
              onClick={(e) => e.stopPropagation()}
            >
              <PinBubble name={root.author} resolved={root.resolved} active={open} count={replies.length} />
            </button>
          );
        })}
        {p.pins?.draft && (
          <span className="pin draft" style={{ left: pinAt(p.pins.draft).x, top: pinAt(p.pins.draft).y, ...pinScale }}>
            <PinBubble name="+" active />
          </span>
        )}
        {!snapshot &&
          p.peers?.map(
            (q) =>
              q.cursor && (
                // Cursors keep their size on screen at every zoom, like Figma's.
                <div key={q.id} className={`peer-cursor peer-${q.color}`} style={{ left: q.cursor.x, top: q.cursor.y, transform: `scale(${1 / view.z})` }} aria-hidden>
                  <svg width="18" height="18" viewBox="0 0 16 16">
                    <path d="M1 1 L14 6.5 L8 8 L6.5 14 Z" />
                  </svg>
                  {q.chat ? (
                    // Cursor chat: done = they've gone idle and it's fading; they send null once it's gone.
                    <span className={`peer-chat${q.chat.done ? " fading" : ""}`} title={q.user.name}>
                      {q.chat.text || "…"}
                    </span>
                  ) : (
                    <span className="peer-name">{q.user.name}</span>
                  )}
                </div>
              ),
          )}
        {!snapshot && p.chat && (
          <div className="peer-cursor my-chat" style={{ left: p.chat.at.x, top: p.chat.at.y, transform: `scale(${1 / view.z})` }} onMouseDown={(e) => e.stopPropagation()}>
            {p.chat.done ? (
              <span key="done" className={`peer-chat${p.chat.fading ? " fading" : ""}`}>
                {p.chat.text}
              </span>
            ) : (
              <span className={`peer-chat typing${p.chat.fading ? " fading" : ""}`}>
                <input
                  autoFocus
                  aria-label="Say something to everyone on this map"
                  placeholder="Say something"
                  maxLength={CHAT_MAX}
                  size={Math.max(12, p.chat.text.length + 1)}
                  value={p.chat.text}
                  onChange={(e) => p.chat!.onText(e.target.value)}
                  onBlur={() => p.chat!.onDone()}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter" || e.key === "Escape") {
                      e.preventDefault();
                      p.chat!.onDone();
                    }
                  }}
                />
                <span className="chat-count">{CHAT_MAX - p.chat.text.length}</span>
              </span>
            )}
          </div>
        )}
      </div>
      {ghost && (
        <div className="canvas-content canvas-ghost" aria-hidden style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, ...strokeAt(view.z) }}>
          {ghost}
        </div>
      )}
      {wire && (
        <div className="chip floating wire-hint">
          {targets?.size ? (wire.armed ? "Click a highlighted port to connect" : wire.moving ? "Drop on a highlighted port to move the cable there" : "Drop on a highlighted port to connect") : "No open port fits this one"}
          <span className="faint">
            <kbd>esc</kbd> to cancel
          </span>
        </div>
      )}
      {peek &&
        createPortal(
          <div className={`area-peek${peek.above ? " above" : ""}`} style={{ left: peek.x, top: peek.y }} role="tooltip">
            <div className="area-peek-head">
              <Icon name="area" size="xs" />
              {peek.name} · from the sketch
            </div>
            <div className="site-drawing" dangerouslySetInnerHTML={{ __html: peek.svg }} />
          </div>,
          document.body,
        )}
    </div>
  );
}

interface CardProps {
  /** Ports whose cable the pointer has opened in Hint mode: lit at both ends. */
  litPorts: Set<string>;
  openDevices?: Props["openDevices"];
  /** The map's zoom, for strokes that stay within a screen-px range. */
  zoom: number;
  design: RoomDesign;
  hoverId: string | null;
  /** What the drag box would pick right now: outlined as if hovered. */
  boxed: ReadonlySet<string>;
  lookup: (id: string) => Product | undefined;
  kinds?: boolean;
  connected: Set<string>;
  /** Connected ports: the state of their cable (worst first, when several). */
  portStates: Map<string, CableState>;
  selection: Selection;
  /** Ids of things selected together with others. */
  multiIds: Set<string>;
  readOnly: boolean;
  picking: PortRef | null;
  actions: CanvasActions;
  checks: CanvasChecks;
  wire: WireProps;
  /** The rack device being dragged and how far (unscaled px). */
  rackDrag?: { id: string; dy: number } | null;
  rackDrop?: RackDrop | null;
  /** Power, heat, weight and PoE per rack. */
  loads?: RackLoad[];
}

interface WireProps {
  /** Key of the port the cable starts from, while one is being drawn. */
  from: string | null;
  /** Ports it can land on; `match`: the signal types are compatible. */
  targets: Map<string, { ref: PortRef; match: boolean }> | null;
  hover: string | null;
  start: (ref: PortRef, e: RMouseEvent) => void;
  /** A press on a connected port, which may become pulling its cable out. */
  unplug: (ref: PortRef, e: RMouseEvent) => void;
}

/** How a card, rack or rack device shows what the checks found: a tinted border, and a ring when it's the issue in focus. */
function issueClass(checks: CanvasChecks, id: string): string {
  const level = checks.level.get(id);
  return `${level ? `issue issue-${level}` : ""} ${checks.focus?.has(id) ? "focus" : ""}`;
}

/** Where a comment opens for a pin whose point is at `tip` on screen: just above the pin, or just under it when the top of the window is too close. */
export function pinAnchor(tip: Point): Anchor {
  const top = tip.y - sizes["control-md"] - gap.xs;
  return top > sizes["popover-max-h"] / 2 ? { x: tip.x, y: top, above: true } : { x: tip.x, y: tip.y + gap.sm, held: true };
}

/** How a port shows while a cable is being drawn. */
function wireState(w: WireProps, k: string): string {
  if (!w.targets) return "";
  if (w.from === k) return "wire-source";
  const t = w.targets.get(k);
  if (!t) return "wire-off";
  return `wire-target ${t.match ? "" : "mismatch"} ${w.hover === k ? "wire-hover" : ""}`;
}

interface RackDrop {
  objectId: string;
  rackId: string;
  topU: number;
  /** The half of a split unit it would land in. */
  bay?: RackBay;
  valid: boolean;
  /** Where the landing span sits in the rack's slot column (unscaled px). */
  top: number;
  height: number;
}

/** The rack and unit under a screen point (the nearest end unit when the pointer is above or below the slots). */
function rackUnitAt(x: number, y: number): { rackEl: HTMLElement; rackId: string; u: number } | null {
  const rackEl = document
    .elementsFromPoint(x, y)
    .map((el) => (el as HTMLElement).closest?.<HTMLElement>(".rack[data-id]"))
    .find((el): el is HTMLElement => !!el);
  if (!rackEl) return null;
  const cells = [...rackEl.querySelectorAll<HTMLElement>("[data-rack-u]")];
  if (cells.length === 0) return null;
  let best = cells[0]!;
  for (const c of cells) {
    const r = c.getBoundingClientRect();
    if (y >= r.top && y < r.bottom) return { rackEl, rackId: rackEl.dataset.id!, u: Number(c.dataset.rackU) };
    if (y >= r.bottom) best = c;
  }
  if (y < cells[0]!.getBoundingClientRect().top) best = cells[0]!;
  return { rackEl, rackId: rackEl.dataset.id!, u: Number(best.dataset.rackU) };
}

function PortRow({ object, port, side, c }: { object: DeviceObject; port: Port; side: "l" | "r"; c: CardProps }) {
  const ref = { objectId: object.id, portId: port.id };
  const k = key(ref);
  const on = c.connected.has(k);
  const picking = c.picking?.objectId === object.id && c.picking.portId === port.id;
  // An open port's dot starts a cable: drag it to another port, or click it and then click the other port.
  const canStart = !on && !c.readOnly;
  // A connected port's dot pulls its cable out, to drop on another port.
  const canUnplug = on && !c.readOnly;
  const flag = c.checks.ports?.get(`${object.id}/${port.id}`);
  const dot = (
    <span
      className={`dot ${on ? `on ${c.portStates.get(k) ?? ""}` : ""} ${canStart ? "grab" : canUnplug ? "unplug" : ""} ${flag ? `flag-${flag}` : ""} ${c.litPorts.has(k) ? "lit" : ""}`}
      data-ports={k}
      data-side={side}
      title={canStart ? "Drag to another port to connect" : canUnplug ? "Drag to move this cable to another port" : undefined}
      onMouseDown={canStart || canUnplug ? (e) => e.button === 0 && (canStart ? c.wire.start(ref, e) : c.wire.unplug(ref, e)) : undefined}
    />
  );
  const target = c.wire.targets?.has(k);
  return (
    <div
      className={`port ${side === "r" ? "out" : ""} ${on ? "on" : ""} ${picking ? "picking" : ""} ${wireState(c.wire, k)}`}
      data-hit
      data-target={target ? k : undefined}
      title={c.wire.targets ? undefined : `${port.name} · ${port.signal}${on ? "" : " · open"}`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        c.actions.portClick(ref, at(e));
      }}
    >
      {side === "l" ? dot : null}
      <span className="ellipsis">{port.name}</span>
      {side === "r" ? dot : null}
    </div>
  );
}

/** Product band of an object card: brand tile, model and description (Figma Object Card, Stage=Product), or the "+ Product" chip (Stage=Spec). */
function ProductBlock({ object, c }: { object: DeviceObject; c: CardProps }) {
  const product = object.productId ? c.lookup(object.productId) : undefined;
  if (product) {
    const model = product.model || product.sku || product.name;
    const desc = product.brand ? `${product.brand} · ${product.name}` : product.model || product.sku ? product.name : null;
    return (
      <div className="card-product">
        {!c.kinds && <Logo brand={product.brand} name={product.name} size="card" />}
        <div className="grow">
          <div className="model ellipsis" title={model}>{model}</div>
          {desc ? <div className="desc ellipsis" title={desc}>{desc}</div> : !c.kinds && <div className="desc unset ellipsis">Brand and model not set</div>}
        </div>
      </div>
    );
  }
  return (
    <div className="card-product spec">
      {c.readOnly ? (
        <span className="faint">No device details yet</span>
      ) : (
        <button className="add-product-cta" data-hit onMouseDown={(e) => e.stopPropagation()} onClick={(e) => (e.stopPropagation(), c.actions.addProduct(object.id, at(e)))}>
          <Icon name="plus" size="2xs" />
          Device
        </button>
      )}
    </div>
  );
}

function ObjectCard({ object, pos, lifted, loose, ...c }: { object: DeviceObject; pos: Point; lifted: boolean; loose?: boolean } & CardProps) {
  const sel = (c.selection?.kind === "object" && c.selection.id === object.id) || c.multiIds.has(object.id);
  return (
    <div
      className={`card ${sel ? "sel" : ""} ${(c.hoverId === object.id || c.boxed.has(object.id)) && !sel ? "hover" : ""} ${issueClass(c.checks, object.id)} ${lifted ? "lifted" : ""} ${loose ? "loose" : ""}`}
      data-id={object.id}
      data-card={object.id}
      data-tour="flowmap-device"
      data-route-box={object.id}
      data-drag={`card|${object.id}`}
      style={{ left: pos.x, top: pos.y, width: CARD_W }}
      data-hit
      onClick={(e) => {
        e.stopPropagation();
        c.actions.select({ kind: "object", id: object.id });
      }}
    >
      <div className="card-head">
        <TypeSymbol object={object} zoom={c.zoom} />
        <EditableName value={object.name} readOnly={c.readOnly} className="name ellipsis" title={object.name} onRename={(name) => c.actions.rename("object", object.id, name)} />
        {object.mapLocked && <span className="lock-mark" title="Locked"><Icon name="lock" size="xs" /></span>}
        <span className="ref">{object.ref}</span>
      </div>
      <ProductBlock object={object} c={c} />
      <PortColumns object={object} c={c} />
    </div>
  );
}

/** Four-dot port matrix between the IN and OUT counts of a rack slot (Figma "Port matrix"). */
function PortMatrix() {
  return (
    <svg className="port-matrix" width={sizes["map-glyph"]} height={sizes["map-glyph"]} viewBox="0 0 7 7" aria-hidden>
      <circle cx="1.5" cy="1.5" r="1.25" />
      <circle cx="5.5" cy="1.5" r="1.25" />
      <circle cx="1.5" cy="5.5" r="1.25" />
      <circle cx="5.5" cy="5.5" r="1.25" />
    </svg>
  );
}

/**
 * Port counts of a collapsed rack slot: IN count left, OUT count right (Figma
 * "Ports chip"). `compact`: counts only, for a half-width slot (Figma Width=Half).
 */
function RackPortsChip({ object, c, compact }: { object: DeviceObject; c: CardProps; compact?: boolean }) {
  const k = (p: Port) => key({ objectId: object.id, portId: p.id });
  const ins = object.ports.filter((p) => p.direction !== "out");
  const outs = object.ports.filter((p) => p.direction === "out");
  const flagOf = (list: Port[]) => {
    const f = list.map((p) => c.checks.ports?.get(`${object.id}/${p.id}`));
    return f.includes("error") ? "flag-error" : f.includes("warning") ? "flag-warning" : "";
  };
  const anyIn = ins.some((p) => c.connected.has(k(p)));
  const anyOut = outs.some((p) => c.connected.has(k(p)));
  // A side's dot shows its worst cable: flagged, then not yet defined, then done.
  const worst = (list: Port[]) => {
    const st = list.map((p) => c.portStates.get(k(p)));
    return st.includes("error") ? "error" : st.includes("todo") ? "todo" : st.includes("done") ? "done" : "";
  };
  // While a cable is out, a collapsed slot takes it on its first fitting port of that side.
  const fits = (list: Port[]) => (c.wire.targets ? list.map(k).filter((x) => c.wire.targets!.has(x)) : []);
  const chipState = (list: Port[]) => {
    const f = fits(list);
    if (!c.wire.targets) return "";
    if (!f.length) return "wire-off";
    const hover = c.wire.hover !== null && f.includes(c.wire.hover);
    return `wire-target ${f.some((x) => c.wire.targets!.get(x)!.match) ? "" : "mismatch"} ${hover ? "wire-hover" : ""}`;
  };
  return (
    <div className="rack-ports">
      <span className="grp">
        <span className={`dot ${anyIn ? `on ${worst(ins)}` : ""} ${chipState(ins)} ${flagOf(ins)} ${ins.some((p) => c.litPorts.has(k(p))) ? "lit" : ""}`} data-ports={ins.map(k).join("|") || undefined} data-target={fits(ins).join("|") || undefined} data-side="l" />
        {compact ? ins.length : `IN · ${ins.length}`}
      </span>
      <PortMatrix />
      <span className="grp out">
        {compact ? outs.length : `${outs.length} · OUT`}
        <span className={`dot ${anyOut ? `on ${worst(outs)}` : ""} ${chipState(outs)} ${flagOf(outs)} ${outs.some((p) => c.litPorts.has(k(p))) ? "lit" : ""}`} data-ports={outs.map(k).join("|") || undefined} data-target={fits(outs).join("|") || undefined} data-side="r" />
      </span>
    </div>
  );
}

/**
 * Every port of an object: IN column left, OUT column right, each headed by a
 * direction label and ended by an add point (Figma Object Card "Connections"
 * and Rack Slot, State=Expanded).
 */
function PortColumns({ object, c }: { object: DeviceObject; c: CardProps }) {
  const cols = [
    { dir: "in" as const, side: "l" as const, label: "IN", ports: object.ports.filter((p) => p.direction !== "out") },
    { dir: "out" as const, side: "r" as const, label: "OUT", ports: object.ports.filter((p) => p.direction === "out") },
  ];
  return (
    <div className="port-cols">
      {cols.map((col) => (
        <div key={col.dir} className={`col ${col.dir}`}>
          <span className="dir-label">{col.label}</span>
          {col.ports.map((port) => (
            <PortRow key={port.id} object={object} port={port} side={col.side} c={c} />
          ))}
          {!c.readOnly && (
            <button
              className="add-cta"
              data-hit
              title={col.dir === "in" ? "Add input port" : "Add output port"}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => (e.stopPropagation(), c.actions.addPort(object.id, col.dir, at(e)))}
            >
              <Icon name="plus" size="3xs" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/** The U numbers down the left of a rack row: one cell per U, each with a tick at its top edge. */
function RackBand({ top, count }: { top: number; count: number }) {
  return (
    <div className="rack-band" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="rack-u" data-rack-u={top - i}>
          {top - i}
        </span>
      ))}
    </div>
  );
}

/** A device mounted in a rack: full width, or half width in one bay of a split unit (Figma Rack Slot, Width=Half). */
function RackDevCard({ obj, half, c }: { obj: DeviceObject; half?: boolean; c: CardProps }) {
  const prod = obj.productId ? c.lookup(obj.productId) : undefined;
  const devSel = c.selection?.kind === "object" && c.selection.id === obj.id;
  const open = !!c.openDevices?.ids.includes(obj.id);
  const lifted = c.rackDrag?.id === obj.id;
  const blank = isBlankPanel(obj);
  // The second line: brand and model, or what the device is until those are set.
  const model = prod && [prod.brand, prod.model].filter(Boolean).join(" ");
  const what = prod && (prod.model ? model : [prod.brand, prod.name === obj.name ? "" : prod.name].filter(Boolean).join(" · "));
  return (
    <div
      className={`rack-dev ${blank ? "blank" : ""} ${half ? "half" : ""} ${devSel ? "sel" : ""} ${(c.hoverId === obj.id || c.boxed.has(obj.id)) && !devSel ? "hover" : ""} ${lifted ? "lifted" : ""} ${issueClass(c.checks, obj.id)}`}
      data-id={obj.id}
      data-route-box={obj.id}
      data-drag={`rackdev|${obj.id}`}
      style={lifted ? { transform: `translateY(${c.rackDrag!.dy}px)` } : undefined}
      data-hit
      onClick={(e) => {
        e.stopPropagation();
        c.actions.select({ kind: "object", id: obj.id });
      }}
    >
      {blank ? (
        <span className="ellipsis">{obj.name}</span>
      ) : (
        <>
          <div className="rack-dev-head">
            {prod && !c.kinds && <Logo brand={prod.brand} name={prod.name} size={half ? "sm" : "md"} />}
            <div className="grow">
              <div className="name">
                <span className="ellipsis" title={obj.name}>{obj.name}</span>
                {!half && <span className="ref">{obj.ref}</span>}
                {/* A half slot has no room for the button until it is open. */}
                {(!half || open) && (
                  <button
                    className="toggle"
                    data-hit
                    title={open ? "Collapse" : "Show all ports"}
                    aria-expanded={open}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => (e.stopPropagation(), open ? c.openDevices?.setOpen(obj.id, false) : c.actions.select({ kind: "object", id: obj.id }))}
                  >
                    <Icon name={open ? "collapse" : "expand"} size="xs" />
                  </button>
                )}
              </div>
              {prod ? (
                what ? (
                  <div className="model ellipsis" title={what}>{what}</div>
                ) : (
                  <div className="model unset ellipsis">Brand and model not set</div>
                )
              ) : c.readOnly ? (
                <div className="model faint ellipsis">No device details yet</div>
              ) : (
                <div className="product">
                  <button className="dashed-btn" data-hit onMouseDown={(e) => e.stopPropagation()} onClick={(e) => (e.stopPropagation(), c.actions.addProduct(obj.id, at(e)))}>
                    <Icon name="plus" size="xs" />
                    Device
                  </button>
                </div>
              )}
            </div>
          </div>
          {open ? (
            <>
              <div className="rack-divider" />
              <PortColumns object={obj} c={c} />
            </>
          ) : (
            <RackPortsChip object={obj} c={c} compact={half} />
          )}
        </>
      )}
    </div>
  );
}

/**
 * A run of split units: the U band, then a left and a right bay. Each bay
 * holds half-width devices or empty halves that take a new one; a unit whose
 * halves are both empty can be joined back into one.
 */
function SplitUnits({ rack, slots, c }: { rack: Rack; slots: RackSlot[]; c: CardProps }) {
  const top = slots[0]!.u;
  const cells: ReactNode[] = [];
  for (const bay of ["left", "right"] as const) {
    const column = bay === "left" ? 2 : 3;
    for (let i = 0; i < slots.length; ) {
      const id = slots[i]![bay];
      const u = top - i;
      if (id) {
        let span = 1;
        while (i + span < slots.length && slots[i + span]![bay] === id) span++;
        const obj = c.design.objects.find((o) => o.id === id)!;
        cells.push(
          <div key={`${bay}${u}`} className={`bay ${bay}`} style={{ gridRow: `${i + 1} / span ${span}`, gridColumn: column }}>
            <RackDevCard obj={obj} half c={c} />
          </div>,
        );
        i += span;
        continue;
      }
      cells.push(
        <div key={`${bay}${u}`} className={`bay ${bay}`} style={{ gridRow: i + 1, gridColumn: column }}>
          {c.readOnly ? (
            <span className="bay-empty" />
          ) : (
            <button
              className="bay-empty"
              data-bay-add={`${u}${bay[0]}`}
              data-hit
              aria-label={`Add a device in the ${bay} half of U${u}`}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => (e.stopPropagation(), c.actions.freeSlot(rack.id, u, at(e), bay))}
            >
              <Icon name="plus" size="3xs" />
            </button>
          )}
        </div>,
      );
      i++;
    }
  }
  return (
    <div className="rack-row split">
      {slots.map((s, i) => (
        <span key={s.u} className="rack-u" data-rack-u={s.u} style={{ gridRow: i + 1 }}>
          {s.u}
        </span>
      ))}
      <i className="split-bg" style={{ gridRow: `1 / span ${slots.length}` }} />
      {cells}
      {!c.readOnly &&
        c.actions.mergeRackUnit &&
        slots.map((s, i) =>
          s.left || s.right ? null : (
            <button
              key={`join${s.u}`}
              className="u-join"
              data-u-join={s.u}
              data-hit
              aria-label={`Join the halves of U${s.u}`}
              style={{ gridRow: i + 1 }}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => (e.stopPropagation(), c.actions.mergeRackUnit!(rack.id, s.u))}
            >
              <Icon name="join" size="3xs" />
              Join
            </button>
          ),
        )}
    </div>
  );
}

function RackView({ rack, pos, width, ...c }: { rack: Rack; pos: Point; width: number } & CardProps) {
  const usage = rackUsage(c.design, rack.id, c.lookup);
  const loads = c.loads?.find((r) => r.rackId === rack.id);
  const product = rack.productId ? c.lookup(rack.productId) : undefined;
  const sel = (c.selection?.kind === "rack" && c.selection.id === rack.id) || c.multiIds.has(rack.id);
  const slotAt = (u: number) => usage.slots[rack.sizeU - u]!;
  const rows: ReactNode[] = [];
  // Capacity track, bottom U on the left: one segment per free U, one per device (as wide as its Us).
  const track: { u: number; size: number; free: boolean }[] = [];
  let u = rack.sizeU;
  while (u >= 1) {
    const slot = slotAt(u);
    if (slot.objectId) {
      const obj = c.design.objects.find((o) => o.id === slot.objectId)!;
      const prod = obj.productId ? c.lookup(obj.productId) : undefined;
      let h = Math.min(prod?.rackUnits ?? 1, u);
      // A full-width device stops where the units below it stop holding it (another device, or a split unit).
      for (let k = 1; k < h; k++) if (slotAt(u - k).objectId !== obj.id) h = k;
      track.push({ u, size: h, free: isBlankPanel(obj) });
      rows.push(
        <div key={u} className="rack-row" style={{ minHeight: U * h }}>
          <RackBand top={u} count={h} />
          <div className="rack-slot">
            <RackDevCard obj={obj} c={c} />
          </div>
        </div>,
      );
      u -= h;
    } else if (slot.split) {
      const block: RackSlot[] = [];
      for (let k = u; k >= 1 && slotAt(k).split && !slotAt(k).objectId; k--) block.push(slotAt(k));
      for (const s of block) track.push({ u: s.u, size: 1, free: !s.left && !s.right });
      rows.push(<SplitUnits key={u} rack={rack} slots={block} c={c} />);
      u -= block.length;
    } else {
      let size = 1;
      while (u - size >= 1 && !slotAt(u - size).objectId && !slotAt(u - size).split) size++;
      const top = u; // `u` keeps changing in this loop; the click handler needs this row's value
      for (let i = 0; i < size; i++) track.push({ u: u - i, size: 1, free: true });
      rows.push(
        <div key={u} className="rack-row" style={{ minHeight: U * size }}>
          <RackBand top={u} count={size} />
          <div className="rack-slot vacant">
            {Array.from({ length: size - 1 }, (_, i) => (
              <i key={i} className="u-line" style={{ top: U * (i + 1) }} />
            ))}
            {!c.readOnly &&
              Array.from({ length: size }, (_, i) => {
                const add = (e: RMouseEvent) => (e.stopPropagation(), c.actions.freeSlot(rack.id, top - i, at(e)));
                return (
                  // Clicking anywhere in the unit adds a device, as the Add button does.
                  <div key={`free${i}`} className="u-free" data-u-free={top - i} data-hit style={{ top: U * i, height: U }} onMouseDown={(e) => e.stopPropagation()} onClick={add}>
                    {c.actions.splitRackUnit && (
                      <button
                        className="u-act"
                        data-u-split={top - i}
                        data-hit
                        aria-label={`Split U${top - i} into two halves`}
                        onClick={(e) => (e.stopPropagation(), c.actions.splitRackUnit!(rack.id, top - i))}
                      >
                        <Icon name="split" size="3xs" />
                        Split
                      </button>
                    )}
                    <button className="u-act" data-u-add={top - i} data-hit aria-label={`Add a device at U${top - i}`} onClick={add}>
                      <Icon name="plus" size="3xs" />
                      Add
                    </button>
                  </div>
                );
              })}
          </div>
        </div>,
      );
      u -= size;
    }
  }
  const drop = c.rackDrop?.rackId === rack.id ? c.rackDrop : null;
  return (
    <div
      className={`rack ${sel ? "sel" : ""} ${(c.hoverId === rack.id || c.boxed.has(rack.id)) && !sel ? "hover" : ""} ${issueClass(c.checks, rack.id)}`}
      data-id={rack.id}
      data-card={rack.id}
      data-route-box={rack.id}
      data-route-soft="1"
      style={{ left: pos.x, top: pos.y, width }}
      data-hit
      onClick={(e) => (e.stopPropagation(), c.actions.select({ kind: "rack", id: rack.id }))}
    >
      <div className="rack-head" data-drag={`rack|${rack.id}`} title={rack.mapLocked ? "Locked · unlock it to move" : "Drag to move this rack"}>
        <div className="rack-title">
          <Icon name="rack" size="sm" />
          <span className="ellipsis">
            {rack.ref} - {rack.name}
          </span>
          {rack.mapLocked && <span className="lock-mark" title="Locked"><Icon name="lock" size="xs" /></span>}
          <span className="size">{rack.sizeU}U</span>
        </div>
        <div className="rack-meta ellipsis">{product ? [product.brand, product.model].filter(Boolean).join(" ") || product.name : "Rack type not set"}</div>
        <div className="rack-cap">
          <div className="labels">
            <span>{usage.usedU}U used</span>
            <span className="free">{usage.freeU}U free</span>
          </div>
          <div className="usage">
            {track.reverse().map((t) => (
              <i key={t.u} className={t.free ? "free" : ""} style={{ flex: `${t.size} 1 ${(t.size - 1) * 2}px` }} />
            ))}
          </div>
        </div>
        {loads && (loads.powerW > 0 || loads.weightKg > 0 || loads.poeBudgetW > 0 || loads.poeDrawW > 0) && (
          <div className="rack-loads" title="Power, heat, weight and PoE of this rack's devices">
            <span>{formatLoad(loads.powerW, "W")}</span>
            <span>{formatLoad(loads.heatBtuH, "BTU/h")}</span>
            <span>{formatLoad(loads.weightKg, "kg")}</span>
            {(loads.poeBudgetW > 0 || loads.poeDrawW > 0) && (
              <span className={loads.poeDrawW > loads.poeBudgetW ? "over" : ""}>
                PoE {Math.round(loads.poeDrawW)}/{Math.round(loads.poeBudgetW)} W
              </span>
            )}
          </div>
        )}
      </div>
      <div className="rack-body">
        <div className="rack-slots">
          {rows}
          {drop && <div className={`rack-drop ${drop.bay ?? ""} ${drop.valid ? "" : "bad"}`} style={{ top: drop.top, height: drop.height }} />}
        </div>
      </div>
      {!c.readOnly &&
        !rack.mapLocked &&
        ([-1, 1] as const).map((hx) => <span key={hx} className={`rack-wgrip ${hx < 0 ? "left" : ""}`} data-drag={`rackw|${rack.id}|${hx}|0`} aria-label="Drag to change the rack's width" />)}
    </div>
  );
}

type CableState = "done" | "todo" | "error";

/** Solid amber until a cable is fully defined (product chosen, nothing flagged), then green; red when a check flags an error. */
function cableState(c: Connection, checks: CanvasChecks): CableState {
  const level = checks.level.get(c.id);
  return level === "error" ? "error" : c.cable.productId && !level ? "done" : "todo";
}

/** Text on a cable's label pill and its size. */
function cableText(design: RoomDesign, c: Connection, lookup: (id: string) => Product | undefined) {
  const spec = c.cable.productId ? cableLabel(design, c.id, lookup) + (c.cable.lengthM ? ` ${c.cable.lengthM}` : "") : "no cable";
  // The cable ID leads, as on the printed labels and the Cables tab.
  const text = c.cable.tag ? `${c.cable.tag} · ${spec}` : spec;
  return { text, ...pillSize(text) };
}

const pillSize = (text: string) => ({ w: text.length * (MICRO.size * 0.6 + MICRO.size * 0.03) + 2 * space[2], h: MICRO.lineHeight + 2 * space[1] });

/**
 * Every cable, routed by @signal/core: out of its port in a straight lead, round
 * cards and racks with rounded bends, neighbouring runs spread side by side.
 * Bundled cables share a thicker trunk line, labelled with how many run in it,
 * and split off near their ends. Clicking a trunk opens it: its cables spread out
 * side by side with their names, until something outside it is picked. They
 * re-route as things move. A selected cable shows a handle on each segment
 * between its leads; dragging one pins the cable to that shape, snapping parts
 * that line up into one.
 */
function Cables({
  mode,
  hoverPorts,
  hoverCable,
  lifted,
  onHoverCable,
  labels,
  bundled,
  design,
  lookup,
  points,
  boxes,
  size,
  zoom,
  selection,
  onSelect,
  onPin,
  onUnplug,
  checks,
}: {
  /** Show draws every cable; Hint draws stubs that open while a port, a stub or a selection asks for them. */
  mode: Exclude<CableMode, "hide">;
  hoverPorts: string[];
  hoverCable: string | null;
  /** A cable being moved to another port: drawn as the draft cable instead. */
  lifted?: string;
  onHoverCable: (id: string | null) => void;
  /** Draw each cable's ID tag (View › Cable IDs). */
  labels: boolean;
  /** Cables between the same places share a trunk (View › Bundle cables). */
  bundled: boolean;
  design: RoomDesign;
  /** Things the checks flag; a cable with no issue and a cable product is complete, one with an error shows red. */
  checks: CanvasChecks;
  lookup: (id: string) => Product | undefined;
  points: Record<string, PortPoint>;
  boxes: RouteBox[];
  size: { w: number; h: number };
  zoom: number;
  selection: Selection;
  onSelect: (s: Selection) => void;
  onPin?: (connectionId: string, points: Point[]) => void;
  /** A press on a cable's end, which may become pulling it out of its port. */
  onUnplug?: (connectionId: string, end: PortRef, e: RMouseEvent) => void;
}) {
  const { routed: closed, trunks, requests } = useMemo(() => {
    const items = design.connections.flatMap((c) => {
      const a = points[key(c.from)];
      const b = points[key(c.to)];
      if (!a || !b) return [];
      return [{ c, a, b, ...cableText(design, c, lookup) }];
    });
    const end = (p: PortPoint) => ({ x: p.x, y: p.y, side: p.side, within: p.within ? [p.within] : undefined, owner: p.owner, edge: p.edge });
    const bundles = bundled ? cableBundles(design) : null;
    const byId = new Map(design.connections.map((c) => [c.id, c]));
    const trunkPill = (ids: string[]) => {
      const text = trunkText(ids.map((id) => byId.get(id)!), (c) => cableLabel(design, c.id, lookup), { ids: labels });
      return { text, ...pillSize(text) };
    };
    const requests = items.map((it) => ({ id: it.c.id, a: end(it.a), b: end(it.b), via: it.c.via, label: { w: it.w, h: it.h }, bundle: bundles?.get(it.c.id) }));
    const { routes, trunks } = routeBundled(requests, boxes, ROUTING, trunkPill);
    return { routed: items.map((it, i) => ({ ...it, route: routes[i]! })), trunks: trunks.map((t) => ({ ...t, ...trunkPill(t.labelled) })), requests };
  }, [design, lookup, points, boxes, bundled, labels]);

  // The open bundle: the selected one, and it stays open while one of its cables is picked.
  const [openId, setOpenId] = useState("");
  const wantOpen =
    !bundled || mode !== "show" ? "" : selection?.kind === "bundle" ? selection.id : selection?.kind === "connection" && bundleCables(openId).includes(selection.id) ? openId : "";
  if (wantOpen !== openId) setOpenId(wantOpen);
  const fanned = useMemo(() => new Set(wantOpen ? bundleCables(wantOpen) : []), [wantOpen]);
  const routed = useMemo(() => {
    if (!fanned.size) return closed;
    const inTrunk = new Set(trunks.flatMap((t) => t.cables));
    const names = [...trunks.filter((t) => !t.cables.every((id) => fanned.has(id))), ...closed.filter((r) => !inTrunk.has(r.c.id) && !fanned.has(r.c.id)).map((r) => ({ label: r.route.label, w: r.w, h: r.h }))];
    const fan = fanOut(requests, closed.map((r) => r.route), [...fanned], boxes, ROUTING, names.flatMap((n) => (n.label ? [{ label: n.label, w: n.w, h: n.h }] : [])));
    const byId = new Map(fan.map((r) => [r.id, r]));
    return closed.map((r) => ({ ...r, route: byId.get(r.c.id) ?? r.route }));
  }, [closed, trunks, requests, boxes, fanned]);

  // A segment being dragged: which cable, which segment, where the pointer started, how far it has gone (map px), and whether ⌘/Ctrl holds off snapping.
  const [seg, setSeg] = useState<{ id: string; index: number; base: Point[]; vertical: boolean; start: Point; delta: number; free: boolean } | null>(null);
  // Where that puts the cable: in line with its own parts or other cables when close, parts that line up merged into one.
  const pulled = useMemo(() => {
    if (!seg) return null;
    const others = routed.filter((r) => r.c.id !== seg.id).map((r) => r.route.points);
    return snapSegment(seg.base, seg.index, seg.delta, seg.free ? 0 : SNAP_PX / zoom, seg.free ? [] : others, ROUTING.lane);
  }, [seg, routed, zoom]);
  const taps = useSnapTaps();
  useEffect(() => {
    if (pulled) taps.hold(snapKeys(pulled.guides));
    else taps.reset();
  }, [pulled, taps]);
  const segRef = useRef({ seg, pulled });
  segRef.current = { seg, pulled };
  useEffect(() => {
    if (!seg) return;
    const move = (e: MouseEvent) =>
      setSeg((s) => s && { ...s, delta: Math.round((s.vertical ? e.clientX - s.start.x : e.clientY - s.start.y) / zoom), free: e.metaKey || e.ctrlKey });
    const up = () => {
      const { seg: s, pulled: to } = segRef.current;
      if (s && to && Math.abs(to.delta) >= 1) onPin?.(s.id, to.points);
      setSeg(null);
    };
    // As for other drags: Esc drops it, and ⌘/Ctrl counts without waiting for the mouse to move.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && e.type === "keydown") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setSeg(null);
      } else if (e.key === "Meta" || e.key === "Control") setSeg((s) => s && { ...s, free: e.metaKey || e.ctrlKey });
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
    };
  }, [seg !== null, zoom, onPin]); // eslint-disable-line react-hooks/exhaustive-deps

  const selObject = selection?.kind === "object" ? selection.id : null;
  const inBundle = new Set(selection?.kind === "bundle" ? bundleCables(selection.id) : []);
  // A cable lights up when it is selected or one of its ends is the selected object; lit cables draw on top.
  const isActive = (c: Connection) =>
    (selection?.kind === "connection" && selection.id === c.id) || inBundle.has(c.id) || (selObject !== null && (c.from.objectId === selObject || c.to.objectId === selObject));
  const ordered = [...routed].sort((x, y) => Number(isActive(x.c)) - Number(isActive(y.c)));
  const anyActive = routed.some((r) => isActive(r.c));
  const byId = new Map(design.connections.map((c) => [c.id, c]));
  const inTrunk = new Set(mode === "show" ? trunks.flatMap((t) => t.cables) : []);
  const drawn = ordered.filter((r) => r.c.id !== lifted).map(({ c, route, text, w, h }) => {
    const sel = selection?.kind === "connection" && selection.id === c.id;
    const active = isActive(c);
    const pts = seg?.id === c.id && pulled ? pulled.points : route.points;
    const d = roundedCablePath(pts, CABLE_RADIUS);
    // An open bundle names its cables even with Cable IDs off: that is what it was opened for.
    const label = seg?.id === c.id || !(labels || fanned.has(c.id)) ? null : route.label;
    const select = (e: RMouseEvent) => {
      e.stopPropagation();
      onSelect({ kind: "connection", id: c.id });
    };
    // Selecting a card or cable thickens its cables and fades the rest.
    const focus = checks.focus?.has(c.id) || checks.focus?.has(c.from.objectId) || checks.focus?.has(c.to.objectId);
    const ends = { id: c.id, from: key(c.from), to: key(c.to) };
    const open = mode === "show" || active || seg?.id === c.id || revealed(ends, { hoverCable }) || hoverPorts.some((h) => revealed(ends, { hoverPort: h }));
    const hint = mode === "hint" ? { onMouseEnter: () => onHoverCable(c.id), onMouseLeave: () => onHoverCable(null) } : {};
    const state = `${cableState(c, checks)} ${active ? "active" : anyActive && !fanned.has(c.id) ? "dim" : ""} ${sel ? "sel" : ""} ${focus ? "focus" : ""}`;
    return { c, route, text, w, h, sel, active: active || seg?.id === c.id, pts, d, label, select, open, hint, state };
  });
  const wire = ({ c, d, route, state, open, select, hint }: (typeof drawn)[number]) => {
    if (!open) {
      // A short stub from each port, fading out: the cable is there, its route opens on hover.
      const len = CABLE_STUB / zoom;
      const st = `${cableState(c, checks)} ${anyActive ? "dim" : ""} stub`;
      return (
        <g key={c.id} data-hit data-conn={c.id} onMouseDown={(e) => e.stopPropagation()} onClick={select} {...hint}>
          {stubs(route.points, len).map((pts, i) => {
            const id = `stub-${c.id.replace(/[^a-zA-Z0-9_-]/g, "")}-${i}`;
            const a = pts[0]!;
            const b = pts[pts.length - 1]!;
            const d = roundedCablePath(pts, CABLE_RADIUS);
            return (
              <g key={i}>
                <defs>
                  <linearGradient id={`${id}-g`} gradientUnits="userSpaceOnUse" x1={a.x} y1={a.y} x2={b.x} y2={b.y}>
                    <stop offset="0" stopColor="white" />
                    <stop offset="0.4" stopColor="white" />
                    <stop offset="1" stopColor="white" stopOpacity="0" />
                  </linearGradient>
                  <mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={size.w} height={size.h + 80}>
                    <rect x={0} y={0} width={size.w} height={size.h + 80} fill={`url(#${id}-g)`} />
                  </mask>
                </defs>
                <path d={d} className="hit" />
                <path d={d} className={`wire ${st}`} mask={`url(#${id})`} />
              </g>
            );
          })}
        </g>
      );
    }
    return (
      <g key={c.id} data-hit data-conn={c.id} onMouseDown={(e) => e.stopPropagation()} onClick={select} {...hint}>
        <path d={d} className="hit" />
        <path d={d} className={`wire ${state} ${route.pinned ? "pinned" : ""}`} />
      </g>
    );
  };
  // In Hint mode a cable only opens by itself, so there are no trunks to draw.
  const trunkLines = (mode === "show" ? trunks.filter((t) => !t.cables.every((id) => fanned.has(id))) : []).map((t) => {
    const states = t.cables.map((id) => cableState(byId.get(id)!, checks));
    const state = states.includes("error") ? "error" : states.includes("todo") ? "todo" : "done";
    const select = (e: RMouseEvent) => {
      e.stopPropagation();
      onSelect({ kind: "bundle", id: bundleId(t.cables) });
    };
    return { ...t, state: `${state} ${anyActive ? "dim" : ""}`, select };
  });
  // Cable ends to pull out of their ports. Where several share a spot (a closed rack device), the picked cable's end is the one to pull.
  const ends = new Map<string, { x: (typeof drawn)[number]; end: PortRef; at: PortPoint; several: boolean }>();
  for (const x of onUnplug ? drawn : [])
    for (const end of [x.c.from, x.c.to]) {
      const at = points[key(end)]!;
      const spot = `${Math.round(at.x)},${Math.round(at.y)}`;
      const had = ends.get(spot);
      if (!had?.x.sel) ends.set(spot, { x, end, at, several: !!had });
    }
  const pullable = [...ends.values()].filter((g) => g.x.sel || !g.several);
  return (
    <svg className="cables" width={size.w} height={size.h + 80}>
      {drawn.filter((x) => !x.active).map(wire)}
      {/* Trunks cover the quiet cables they carry; a picked-out cable runs over its trunk, end to end. */}
      {trunkLines.map((t) => (
        <g key={t.id} data-hit data-trunk={t.id} className={`trunk ${t.state}`} onMouseDown={(e) => e.stopPropagation()} onClick={t.select}>
          {t.paths.map((p, i) => {
            const d = roundedCablePath(p, CABLE_RADIUS);
            return (
              <g key={i}>
                <path d={d} className="hit" />
                {/* Solid under a faded trunk, so the cables it covers don't show through. */}
                <path d={d} className="base" />
                <path d={d} className="wire" />
              </g>
            );
          })}
        </g>
      ))}
      {drawn.filter((x) => x.active).map(wire)}
      {/* Every name pill sits above every cable, never behind a line. A cable names itself over the trunks, so an open bundle reads clear of them. */}
      {trunkLines.map(({ id, label, state, text, w, h, select }) => {
        if (!label) return null;
        const pill = { x: label.x - w / 2, y: label.y - h / 2, width: w, height: h, rx: h / 2 };
        return (
          <g key={id} data-hit data-trunk={id} transform={label.turned ? `rotate(-90 ${label.x} ${label.y})` : undefined} onMouseDown={(e) => e.stopPropagation()} onClick={select}>
            <rect className="cable-label-base" {...pill} />
            <rect className={`cable-label-bg ${state}`} {...pill} />
            <text className="cable-label" x={label.x} y={label.y + 0.5} dominantBaseline="central" textAnchor="middle">
              {text.toUpperCase()}
            </text>
          </g>
        );
      })}
      {drawn.map(({ c, label, open, active, state, text, w, h, select, hint }) => {
        // Inside a closed trunk, a cable's own name only shows while the cable is picked out.
        if (!open || !label || (inTrunk.has(c.id) && !active && !fanned.has(c.id))) return null;
        const pill = { x: label.x - w / 2, y: label.y - h / 2, width: w, height: h, rx: h / 2 };
        return (
          <g key={c.id} data-hit data-conn={c.id} transform={label.turned ? `rotate(-90 ${label.x} ${label.y})` : undefined} onMouseDown={(e) => e.stopPropagation()} onClick={select} {...hint}>
            {/* A faded pill stays solid to the lines under it. */}
            <rect className="cable-label-base" {...pill} />
            <rect className={`cable-label-bg ${state}`} {...pill} />
            <text className="cable-label" x={label.x} y={label.y + 0.5} dominantBaseline="central" textAnchor="middle">
              {text.toUpperCase()}
            </text>
          </g>
        );
      })}
      {drawn.map(({ c, route, pts, label, sel, w, h, select }) =>
        sel && onPin ? (
          <g key={c.id} data-hit data-conn={c.id} onMouseDown={(e) => e.stopPropagation()} onClick={select}>
            {/* While dragging, the handles show what the cable will have: ones that line up become one. */}
            {draggableSegments(pts).map((seg0) => {
              // Keep the handle off the label: slide it along past the label's end when they'd meet.
              const [lw, lh] = label?.turned ? [h, w] : [w, h];
              const near = label && Math.abs(label.x - seg0.mid.x) < lw / 2 + sizes["map-dot"] && Math.abs(label.y - seg0.mid.y) < lh / 2 + sizes["map-dot"];
              const g = near ? { ...seg0, mid: seg0.vertical ? { x: seg0.mid.x, y: label.y - lh / 2 - 2 * sizes["map-dot"] } : { x: label.x - lw / 2 - 2 * sizes["map-dot"], y: seg0.mid.y } } : seg0;
              return (
                <rect
                  key={g.index}
                  className={`cable-handle ${g.vertical ? "v" : "h"}`}
                  x={g.mid.x - (g.vertical ? sizes["map-dot"] / 2 : sizes["map-dot"])}
                  y={g.mid.y - (g.vertical ? sizes["map-dot"] : sizes["map-dot"] / 2)}
                  width={g.vertical ? sizes["map-dot"] : 2 * sizes["map-dot"]}
                  height={g.vertical ? 2 * sizes["map-dot"] : sizes["map-dot"]}
                  rx={sizes["map-dot"] / 2}
                  onMouseDown={(e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    e.preventDefault();
                    setSeg({ id: c.id, index: g.index, base: route.points, vertical: g.vertical, start: { x: e.clientX, y: e.clientY }, delta: 0, free: e.metaKey || e.ctrlKey });
                  }}
                >
                  <title>Drag to move this part of the cable. It snaps into line with the rest, and parts in line become one (it stays where you put it; Tidy cables lets it route itself again)</title>
                </rect>
              );
            })}
          </g>
        ) : null,
      )}
      {pullable.map(({ x: { c, select, hint }, end, at }) => (
        <g key={key(end)} data-hit data-conn={c.id} onMouseDown={(e) => (e.button === 0 ? onUnplug!(c.id, end, e) : e.stopPropagation())} onClick={select} {...hint}>
          <circle className="cable-end" cx={at.x} cy={at.y} r={sizes["map-dot"]}>
            <title>Drag to move this end to another port</title>
          </circle>
        </g>
      ))}
      {pulled?.guides.map((g, i) => (
        <line key={i} className="cable-guide" {...(g.axis === "x" ? { x1: g.at, x2: g.at, y1: g.from, y2: g.to } : { x1: g.from, x2: g.to, y1: g.at, y2: g.at })} strokeWidth={1 / zoom} />
      ))}
    </svg>
  );
}

/**
 * The cable being drawn: a curve out of the source dot's side to the pointer,
 * or into the port it would land on (solid once it has snapped to one).
 */
function DraftCable({ from, to, free, size }: { from: PortPoint; to?: PortPoint; free: Point; size: { w: number; h: number } }) {
  const b = to ?? free;
  const sa = from.side === "r" ? 1 : -1;
  const sb = to ? (to.side === "r" ? 1 : -1) : b.x >= from.x ? -1 : 1;
  const k = Math.max(40, Math.abs(b.x - from.x) / 2);
  const d = `M${from.x},${from.y} C${from.x + sa * k},${from.y} ${b.x + sb * k},${b.y} ${b.x},${b.y}`;
  return (
    <svg className="cables draft" width={size.w} height={size.h + 80} aria-hidden>
      <path d={d} className={`wire draft ${to ? "snapped" : ""}`} />
      <circle cx={b.x} cy={b.y} r={to ? 5 : 3.5} className={`draft-end ${to ? "snapped" : ""}`} />
    </svg>
  );
}

export function portConnections(design: RoomDesign, object: DeviceObject) {
  return object.ports.map((port) => ({ port, connections: connectionsAt(design, { objectId: object.id, portId: port.id }) }));
}

/**
 * Strokes on the flowmap stay the same width on screen at any zoom: the
 * content is scaled by `zoom`, so one screen px is 1/zoom map px. Things drawn
 * at screen size (counter-scaled labels and pins) get 1 again.
 */
function strokeAt(zoom: number): CSSProperties {
  // Browsers snap borders down to whole device pixels before the zoom scales
  // them, so round to the nearest device pixel (never below one) instead.
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  const px = Math.max(1, Math.round(dpr / zoom)) / dpr;
  return { ["--size-map-stroke" as string]: `${px}px` } as CSSProperties;
}

/** How long the pointer rests on an area's name before its sketch shows. */
const TIP_DELAY_MS = 500;


/** An area's dashed outline, drawn so it looks the same on screen however far the map is zoomed. */
function AreaOutline({ w, h, zoom }: { w: number; h: number; zoom: number }) {
  const sw = AREA_STROKE / zoom;
  // The sketch's diagonal hatch over the faint fill, the same size on screen at any zoom.
  const hatch = `area-hatch-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const gap = AREA_HATCH.spacing / zoom;
  return (
    <svg className="area-outline" width={w} height={h} aria-hidden>
      <defs>
        <pattern id={hatch} width={gap} height={gap} patternUnits="userSpaceOnUse" patternTransform={`rotate(${AREA_HATCH.angleDeg})`}>
          <line x1={0} y1={0} x2={0} y2={gap} className="area-hatch" strokeWidth={AREA_HATCH.stroke / zoom} />
        </pattern>
      </defs>
      <rect width={w} height={h} style={{ fill: `url(#${hatch})` }} className="area-hatch-fill" />
      <rect x={sw / 2} y={sw / 2} width={Math.max(0, w - sw)} height={Math.max(0, h - sw)} strokeWidth={sw} strokeDasharray={`${AREA_DASH[0] / zoom} ${AREA_DASH[1] / zoom}`} />
    </svg>
  );
}
