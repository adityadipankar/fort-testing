import {
  areaKindLabel,
  cableLabel,
  candidatePorts,
  connectionsAt,
  freeRuns,
  rackSpanFree,
  rackUsage,
  designLoads,
  formatLoad,
  type RackLoad,
  commentThreads,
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
  draggableSegments,
  moveSegment,
  roundedCablePath,
  routeCables,
  type Connection,
  type RouteBox,
} from "@signal/core";
import { gap, inset, radius, size as sizes, space, textStyle } from "@signal/tokens";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as RMouseEvent, type ReactNode } from "react";
import { EditableName } from "../ui/EditableName";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";
import { PinBubble } from "./Comments";
import { TypeSymbol } from "../ui/TypeSymbol";
import type { Anchor } from "../ui/Popover";
import { CHAT_MAX, type Peer } from "./live";
import type { CanvasChecks } from "./ChecksPanel";

export type Selection = { kind: "object" | "connection" | "rack" | "area"; id: string } | null;

export interface CanvasActions {
  select: (s: Selection) => void;
  portClick: (ref: PortRef, at: Anchor) => void;
  /** A cable was dragged from one port and dropped on another. */
  connectPorts: (from: PortRef, to: PortRef) => void;
  addProduct: (objectId: string, at: Anchor) => void;
  addPort: (objectId: string, direction: "in" | "out", at: Anchor) => void;
  /** Add a device in a free rack unit, full width or in `bay` of a split unit. */
  freeSlot: (rackId: string, topU: number, at: Anchor, bay?: RackBay) => void;
  /** Move a rack-mounted device so its top sits at `topU` of `rackId` (dragged on the map), full width or in `bay`. */
  moveRackDevice?: (objectId: string, rackId: string, topU: number, bay?: RackBay) => void;
  /** Split a free rack unit into two half-width bays, or join an empty one back. */
  splitRackUnit?: (rackId: string, u: number) => void;
  mergeRackUnit?: (rackId: string, u: number) => void;
  addObject: (areaId: string, at: Anchor) => void;
  /** Rename an area or object in place (double-click its name on the map). */
  rename: (kind: "area" | "object", id: string, name: string) => void;
  /** A cable's segment was dragged: keep it on these points (port to port) from now on. */
  pinCable?: (connectionId: string, points: Point[]) => void;
}

interface Props extends CanvasActions {
  design: RoomDesign;
  /** Id of the area, rack or object hovered in the layers panel: outlined on the canvas too. */
  hoverId?: string | null;
  lookup: (id: string) => Product | undefined;
  selection: Selection;
  readOnly: boolean;
  picking: PortRef | null;
  /** What the design checks flag: cards, cables and (with the Checks panel open) ports. */
  checks: CanvasChecks;
  zoomRef: React.RefObject<CanvasControls | null>;
  onZoomChange?: (z: number) => void;
  /** select: click and drag things; hand: drag pans everywhere; connect: ports are highlighted. */
  tool: Tool;
  /** Save new map positions and sizes; `moveTo` re-homes an object into another area, or out of every area (`null`). */
  onLayout: (layout: Record<string, LayoutBox>, moveTo?: { objectId: string; areaId: string | null }) => void;
  /** A still picture of the whole map (gallery thumbnails): always fitted to the frame, no interaction. */
  snapshot?: boolean;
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
}

/** select: click and drag things; hand: drag pans everywhere; connect: ports are highlighted; comment: a click drops a pin. */
export type Tool = "select" | "hand" | "connect" | "comment";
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
const AREA_MIN_W = CARD_W + 2 * PAD;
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
/** How cables route: lead out of a port, space from cards, space between parallel cables. */
const ROUTING = { lead: sizes["map-cable-lead"], clearance: sizes["map-cable-clear"], lane: sizes["map-cable-lane"] };

interface Frame {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Smallest size that still holds the area's cards. */
  minW?: number;
  minH?: number;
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
  /** The viewport's screen rectangle when the cable started. */
  rect: { left: number; top: number; right: number; bottom: number };
  client: Point;
  armed: boolean;
  /** The port the cable would land on now (a key), if any. */
  hover: string | null;
}
/** A free cable end snaps to a highlighted port within this many screen px. */
const SNAP = 24;
/** Zoom limits (1 = 100%). */
const MIN_ZOOM = 0.25;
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
 * drag on the background or the wheel, and zooms with ctrl/⌘ + wheel.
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
  const drag = useRef<{ mode: "pan" | "item" | "wire" | "pin"; kind?: string; id?: string; x: number; y: number; vx: number; vy: number; moved: boolean; grab?: number } | null>(null);
  // While a rack device is dragged: the span it would land on, in its rack's slot column (unscaled px).
  const [rackDrop, setRackDrop] = useState<RackDrop | null>(null);
  const [dragging, setDragging] = useState<{ kind: string; id: string; dx: number; dy: number } | null>(null);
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
    const next: Record<string, PortPoint> = {};
    c.querySelectorAll<HTMLElement>("[data-ports]").forEach((el) => {
      const r = el.getBoundingClientRect();
      const side = (el.dataset.side as "l" | "r") ?? "r";
      const within = el.closest<HTMLElement>("[data-route-soft]")?.dataset.routeBox;
      const card = el.closest<HTMLElement>("[data-route-box]:not([data-route-soft])");
      const cr = card?.getBoundingClientRect();
      const pt: PortPoint = {
        x: (r.left + r.width / 2 - base.left) / z,
        y: (r.top + r.height / 2 - base.top) / z,
        side,
        ...(within ? { within } : {}),
        ...(card && cr ? { owner: card.dataset.routeBox, edge: ((side === "r" ? cr.right : cr.left) - base.left) / z } : {}),
      };
      for (const k of el.dataset.ports!.split("|")) if (!next[k]) next[k] = pt;
    });
    setPoints((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    const bs: RouteBox[] = [];
    c.querySelectorAll<HTMLElement>("[data-route-box]").forEach((el) => {
      const r = el.getBoundingClientRect();
      const box: RouteBox = { id: el.dataset.routeBox!, x: (r.left - base.left) / z, y: (r.top - base.top) / z, w: r.width / z, h: r.height / z };
      if (el.dataset.routeSoft) box.soft = true;
      bs.push(box);
    });
    setBoxes((prev) => (JSON.stringify(prev) === JSON.stringify(bs) ? prev : bs));
    const hs: Record<string, number> = {};
    c.querySelectorAll<HTMLElement>("[data-card]").forEach((el) => (hs[el.dataset.card!] = el.offsetHeight));
    setHeights((prev) => (JSON.stringify(prev) === JSON.stringify(hs) ? prev : hs));
    setSize((prev) => (prev.w === c.offsetWidth && prev.h === c.offsetHeight ? prev : { w: c.offsetWidth, h: c.offsetHeight }));
  }, []);

  useLayoutEffect(() => {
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
    const z = Math.min(1.1, Math.max(0.6, Math.min((v.clientWidth - 40) / w, (v.clientHeight - 80) / h)));
    setView({ z, x: Math.max(20, (v.clientWidth - w * z) / 2) - b.x0 * z, y: Math.max(10, (v.clientHeight - 60 - h * z) / 2) - b.y0 * z });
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
      const roomH = v.clientHeight - 60;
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
    p.zoomRef.current = { zoomBy: (f) => zoomAt(f), zoomTo: (z) => zoomAt(() => z), fit, zoomToItem, reveal, nudge, revealPin };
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
    const t = e.target as HTMLElement;
    const handle = p.tool === "select" && !readOnly && e.button === 0 ? t.closest<HTMLElement>("[data-drag]") : null;
    if (handle && !t.closest("button, input, select, textarea")) {
      const [kind, id] = handle.dataset.drag!.split("|");
      // No text selection or native drag-and-drop: either would swallow the mouse moves.
      e.preventDefault();
      drag.current = { mode: "item", kind, id, x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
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
      setWire({ ...wire, client: { x: e.clientX, y: e.clientY }, hover: wireTarget(e.clientX, e.clientY) });
      return;
    }
    if (!d) return;
    if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true;
    if (!d.moved) return;
    if (d.mode === "pan") setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
    else setDragging({ kind: d.kind!, id: d.id!, dx: (e.clientX - d.x) / view.z, dy: (e.clientY - d.y) / view.z });
    if (d.mode === "item" && d.kind === "rackdev") setRackDrop(rackDropAt(d.id!, e.clientX, e.clientY, d.grab ?? 0));
  };
  const heightOf = (o: DeviceObject) => (o.productId ? lookup(o.productId)?.rackUnits : undefined) ?? 1;
  // Where a dragged rack device would land: the rack under the pointer, the unit under it, and whether it fits there.
  function rackDropAt(objectId: string, x: number, y: number, grab: number): RackDrop | null {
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
      valid: rackSpanFree(design, rack.id, topU, h, lookup, objectId, bay),
      top: (a.top - col.top) / view.z,
      height: (b.bottom - a.top) / view.z,
    };
  }
  const onUp = (e: MouseEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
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
    if (d.mode === "pin") {
      finishPinDrag(d.id!, d.moved ? dragging : null);
      setDragging(null);
      return;
    }
    // Comment tool: a click (not a drag) anywhere on the map starts a comment there.
    if (d.mode === "pan" && !d.moved && p.tool === "comment" && p.pins && viewport.current) {
      const pt = toContent(e.clientX, e.clientY, viewport.current.getBoundingClientRect());
      p.pins.place(pinTargetAt(pt), { x: e.clientX + 12, y: e.clientY - 12 });
      return;
    }
    if (d.mode === "item" && d.moved && dragging) commitDrag(dragging);
    setDragging(null);
    setRackDrop(null);
    if (d.mode === "pan" && !d.moved && !(e.target as Element | null)?.closest?.("[data-hit]")) p.select(null);
  };

  useEffect(() => {
    handlers.current = { move: onMove, up: onUp };
  });

  function noClick() {
    suppressClick.current = true;
    setTimeout(() => (suppressClick.current = false), 0);
  }

  // Ports the cable being drawn can land on: open, other devices, direction fits. Value: signal matches.
  const wireFrom = wire?.from;
  const targets = useMemo(() => {
    if (!wireFrom) return null;
    return new Map(candidatePorts(design, wireFrom).map((c) => [key(c.ref), { ref: c.ref, match: c.match }]));
  }, [design, wireFrom]);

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
    const r = viewport.current!.getBoundingClientRect();
    drag.current = { mode: "wire", x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
    lastClient.current = { x: e.clientX, y: e.clientY };
    setWire({ from: ref, rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, client: { x: e.clientX, y: e.clientY }, armed: false, hover: null });
  }

  function finishWire(target: string | null) {
    const w = wire;
    setWire(null);
    drag.current = null;
    const to = target ? targets?.get(target)?.ref : undefined;
    if (w && to) p.connectPorts(w.from, to);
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
      const auto: DeviceObject[] = [];
      // Saved card positions keep inside the area's padding, and a card that has
      // grown since it was placed pushes the cards below it down, so cards in
      // a column never overlap and stay one gap apart.
      const placed = a.objects
        .filter((o) => L[o.id])
        .map((o) => ({ o, x: Math.max(PAD, L[o.id]!.x), y: Math.max(HEAD, L[o.id]!.y) }))
        .sort((p, q) => p.y - q.y);
      for (const p of placed) {
        for (const above of placed) {
          if (above === p) break;
          const sameColumn = Math.abs(above.x - p.x) < CARD_W;
          const aboveBottom = cards[above.o.id]!.y + (heights[above.o.id] ?? 120);
          if (sameColumn && p.y < aboveBottom + GAP) p.y = aboveBottom + GAP;
        }
        cards[p.o.id] = { x: p.x, y: p.y };
        bottom = Math.max(bottom, p.y + (heights[p.o.id] ?? 120));
        right = Math.max(right, p.x + CARD_W + PAD);
      }
      for (const o of a.objects) if (!L[o.id]) auto.push(o);
      for (const o of auto) {
        cards[o.id] = { x: PAD, y: bottom + GAP };
        bottom += GAP + (heights[o.id] ?? 120);
      }
      const minH = Math.max(bottom, HEAD + (a.objects.length ? 0 : gap.xl)) + GAP + (readOnly ? 0 : sizes["control-md"] + GAP) + PAD;
      const box = L[a.id];
      const pos = box ?? { x: cursor, y: MARGIN };
      const w = Math.max(right, box?.w ?? 0);
      frames.push({ id: a.id, x: pos.x, y: pos.y, w, h: Math.max(minH, box?.h ?? 0), minW: right, minH });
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
    dragging && dragging.kind === kind && dragging.id === id ? { x: pt.x + dragging.dx, y: pt.y + dragging.dy } : pt;
  // An area's size, live while its corner is being dragged.
  const sizeOf = (f: Frame) =>
    dragging && dragging.kind === "resize" && dragging.id === f.id
      ? { w: Math.max(f.minW ?? 0, f.w + dragging.dx), h: Math.max(f.minH ?? 0, f.h + dragging.dy) }
      : { w: f.w, h: f.h };

  // While a card is dragged: where it is on the canvas and which area (if any) it would land in.
  const dropArea = (() => {
    if (!dragging || dragging.kind !== "card") return null;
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

  function nudge(sel: NonNullable<Selection>, dx: number, dy: number) {
    if (readOnly || sel.kind === "connection") return;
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
    if (card) p.onLayout({ ...autoPins(), [o.id]: round({ x: Math.max(PAD, card.x + dx), y: Math.max(HEAD, card.y + dy) }) });
    else if (free) p.onLayout({ ...autoPins(), [o.id]: store({ x: free.x + dx, y: free.y + dy }) });
  }

  function commitDrag(d: { kind: string; id: string; dx: number; dy: number }) {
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
      const f = layout.racks.find((x) => x.id === d.id);
      if (f) p.onLayout({ ...pins, [d.id]: { ...store(f), w: rackWidth(f.w + d.dx) } });
      return;
    }
    if (d.kind === "resize") {
      const f = layout.frames.find((x) => x.id === d.id);
      if (!f) return;
      const { w, h } = sizeOf(f);
      p.onLayout({ ...pins, [d.id]: { ...store(f), w: Math.round(w), h: Math.round(h) } });
      return;
    }
    if (!dropArea) return;
    const { target, abs, homeId } = dropArea;
    const pos = target ? round({ x: Math.max(PAD, abs.x - target.x), y: Math.max(HEAD, abs.y - target.y) }) : store(abs);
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
  const commentCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of design.comments) if (!c.resolved && !c.parentId && c.target.kind === "object") m.set(c.target.objectId, (m.get(c.target.objectId) ?? 0) + 1);
    return m;
  }, [design.comments]);

  // Comment pins: drawn at their spot (on top of an area, they move with it), constant size on screen.
  const pinThreads = useMemo(() => (p.pins && !snapshot ? commentThreads(p.pins.comments).filter((t) => isPin(t.root)) : []), [p.pins, snapshot]);
  function pinAt(t: { position: Point; areaId?: string }): Point {
    const f = t.areaId ? layout.frames.find((x) => x.id === t.areaId) : undefined;
    if (f) {
      const pos = shift("area", f.id, f);
      return { x: pos.x + t.position.x, y: pos.y + t.position.y };
    }
    return { x: t.position.x + layout.origin.x, y: t.position.y + layout.origin.y };
  }
  /** A spot on the map (as drawn) -> a pin target; inside an area (the smallest, if they overlap), relative to it. */
  function pinTargetAt(pt: Point): PinTarget {
    const f = layout.frames
      .filter((x) => pt.x >= x.x && pt.x <= x.x + x.w && pt.y >= x.y && pt.y <= x.y + x.h)
      .sort((a, b) => a.w * a.h - b.w * b.h)[0];
    return f ? { kind: "canvas", pinned: true, position: round({ x: pt.x - f.x, y: pt.y - f.y }), areaId: f.id } : { kind: "canvas", pinned: true, position: store(pt) };
  }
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
    p.pins.open(id, r ? { x: r.right + 8, y: r.top } : { x: window.innerWidth / 2, y: window.innerHeight / 3 });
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
    if (sx < m || sx > v.clientWidth - m - sizes["popover-md"] || sy < m || sy > v.clientHeight - 60 - m) {
      x = v.clientWidth / 3 - pt.x * view.z;
      y = v.clientHeight / 3 - pt.y * view.z;
      setView({ ...view, x, y });
    }
    const r = v.getBoundingClientRect();
    return { x: r.left + x + pt.x * view.z + 24, y: r.top + y + pt.y * view.z - 32 };
  }
  const pinScale = { transform: `scale(${1 / view.z}) translateY(-100%)` };

  const wireProps: WireProps = { from: wire ? key(wire.from) : null, targets, hover: wire?.hover ?? null, start: startWire };
  const rackDrag = dragging?.kind === "rackdev" ? { id: dragging.id, dy: dragging.dy } : null;
  const loads = useMemo(() => designLoads(design, lookup).racks, [design, lookup]);
  const cardProps = { loads, design, lookup, connected, portStates, selection, hoverId: p.hoverId ?? null, readOnly, picking: p.picking, actions: p as CanvasActions, checks: p.checks, commentCount, rackDrag, rackDrop, wire: wireProps };

  // Area names stay the same size on screen at every zoom, like frame names
  // in Figma: the label is scaled back by the inverse of the canvas zoom.
  // It is capped at the area's on-screen width (less the inset) and the
  // name truncates, so a zoomed-out map doesn't stack labels on each other.
  // Thumbnails (snapshot) scale with the drawing.
  const labelStyle = (areaW: number) =>
    snapshot ? undefined : { transform: `scale(${1 / view.z}) translateY(-50%)`, maxWidth: Math.max(0, (areaW - 2 * inset.md) * view.z) };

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
      onMouseLeave={() => pointer?.(null)}
      className={`canvas tool-${p.tool} ${dragging ? "dragging" : ""}${p.checks.focus ? " checking" : ""}${wire ? " wiring" : ""}${wire?.hover ? " wire-over" : ""}${snapshot ? " snapshot" : ""}`}
      onMouseDownCapture={(e) => {
        // A clicked-out cable lands with the next click: on a highlighted port, or nowhere.
        if (!wire?.armed || e.button !== 0) return;
        e.stopPropagation();
        e.preventDefault();
        noClick();
        finishWire(wireTarget(e.clientX, e.clientY));
      }}
      onMouseDown={onDown}
      onClickCapture={(e) => {
        if (suppressClick.current) {
          e.stopPropagation();
          e.preventDefault();
        }
      }}
    >
      <div ref={content} className="canvas-content" style={{ width: layout.w, height: layout.h, transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        {areas.map((a) => {
          const f = layout.frames.find((x) => x.id === a.id)!;
          const pos = shift("area", a.id, f);
          const { w, h } = sizeOf(f);
          const sel = selection?.kind === "area" && selection.id === a.id;
          const drop = dropArea?.target?.id === a.id && dropArea.homeId !== a.id;
          return (
            <div
              key={a.id}
              className={`area ${sel ? "sel" : ""} ${p.hoverId === a.id && !sel ? "hover" : ""} ${drop ? "drop" : ""}`}
              data-id={a.id}
              data-hit
              data-drag={`area|${a.id}`}
              style={{ left: pos.x, top: pos.y, width: w, height: h }}
              onClick={(e) => (e.stopPropagation(), p.select({ kind: "area", id: a.id }))}
            >
              <span className="area-label" data-route-box={`label:${a.id}`} style={labelStyle(w)} title={readOnly ? undefined : a.kind && a.kind.toLowerCase() !== a.label.toLowerCase() ? `${a.label} · ${a.kind} — drag to move · double-click to rename` : "Drag to move · double-click to rename"}>
                <Icon name="area" size="xs" />
                <EditableName value={a.label} readOnly={readOnly} onRename={(name) => p.rename("area", a.id, name)} />
              </span>
              {a.objects.length === 0 && <div className="area-empty" style={{ left: PAD, top: HEAD }}>No objects here yet.</div>}
              {!readOnly && (
                <button
                  className="dashed-btn add-object area-add-btn"
                  data-route-box={`add:${a.id}`}
                  data-hit
                  style={{ left: PAD, bottom: PAD, width: Math.min(w - 2 * PAD, CARD_W) }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => (e.stopPropagation(), p.addObject(a.id, at(e)))}
                >
                  <Icon name="plus" size="xs" />
                  Add object
                </button>
              )}
              {!readOnly && <span className="resize-handle" data-drag={`resize|${a.id}`} title="Drag to resize this area" />}
            </div>
          );
        })}
        {areas.flatMap((a) => {
          const f = layout.frames.find((x) => x.id === a.id)!;
          const areaPos = shift("area", a.id, f);
          return a.objects.map((o) => {
            const rel = layout.cards[o.id]!;
            const pos = shift("card", o.id, { x: areaPos.x + rel.x, y: areaPos.y + rel.y });
            return <ObjectCard key={o.id} object={o} pos={pos} lifted={dragging?.id === o.id} {...cardProps} />;
          });
        })}
        {loose.map((o) => (
          <ObjectCard key={o.id} object={o} pos={shift("card", o.id, layout.free[o.id]!)} lifted={dragging?.id === o.id} loose {...cardProps} />
        ))}
        {design.racks.map((r) => {
          const f = layout.racks.find((x) => x.id === r.id)!;
          const w = dragging?.kind === "rackw" && dragging.id === r.id ? rackWidth(f.w + dragging.dx) : f.w;
          return <RackView key={r.id} rack={r} pos={shift("rack", r.id, f)} width={w} {...cardProps} />;
        })}
        <Cables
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
        />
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
      {wire && (
        <div className="chip floating wire-hint">
          {targets?.size ? (wire.armed ? "Click a highlighted port to connect" : "Drop on a highlighted port to connect") : "No open port fits this one"}
          <span className="faint">
            <kbd>esc</kbd> to cancel
          </span>
        </div>
      )}
    </div>
  );
}

interface CardProps {
  design: RoomDesign;
  hoverId: string | null;
  lookup: (id: string) => Product | undefined;
  connected: Set<string>;
  /** Connected ports: the state of their cable (worst first, when several). */
  portStates: Map<string, CableState>;
  selection: Selection;
  readOnly: boolean;
  picking: PortRef | null;
  actions: CanvasActions;
  checks: CanvasChecks;
  commentCount: Map<string, number>;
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
}

/** How a card, rack or rack device shows what the checks found: a tinted border, and a ring when it's the issue in focus. */
function issueClass(checks: CanvasChecks, id: string): string {
  const level = checks.level.get(id);
  return `${level ? `issue issue-${level}` : ""} ${checks.focus?.has(id) ? "focus" : ""}`;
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
  const flag = c.checks.ports?.get(`${object.id}/${port.id}`);
  const dot = (
    <span
      className={`dot ${on ? `on ${c.portStates.get(k) ?? ""}` : ""} ${canStart ? "grab" : ""} ${flag ? `flag-${flag}` : ""}`}
      data-ports={k}
      data-side={side}
      title={canStart ? "Drag to another port to connect" : undefined}
      onMouseDown={canStart ? (e) => e.button === 0 && c.wire.start(ref, e) : undefined}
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
  if (product)
    return (
      <div className="card-product">
        <Logo brand={product.brand || product.name} size="card" />
        <div className="grow">
          <div className="model ellipsis">{product.model || product.sku || product.name}</div>
          <div className="desc ellipsis">{product.brand ? `${product.brand} · ${product.name}` : product.model || product.sku ? product.name : "Brand and model not set"}</div>
        </div>
      </div>
    );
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
  const sel = c.selection?.kind === "object" && c.selection.id === object.id;
  const comments = c.commentCount.get(object.id) ?? 0;
  return (
    <div
      className={`card ${sel ? "sel" : ""} ${c.hoverId === object.id && !sel ? "hover" : ""} ${issueClass(c.checks, object.id)} ${lifted ? "lifted" : ""} ${loose ? "loose" : ""}`}
      data-id={object.id}
      data-card={object.id}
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
        <TypeSymbol object={object} />
        <EditableName value={object.name} readOnly={c.readOnly} className="name ellipsis" onRename={(name) => c.actions.rename("object", object.id, name)} />
        {comments > 0 && (
          <span className="chip warn" title={`${comments} open comment${comments > 1 ? "s" : ""}`}>
            <Icon name="comment" size="xs" /> {comments}
          </span>
        )}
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
        <span className={`dot ${anyIn ? `on ${worst(ins)}` : ""} ${chipState(ins)} ${flagOf(ins)}`} data-ports={ins.map(k).join("|") || undefined} data-target={fits(ins).join("|") || undefined} data-side="l" />
        {compact ? ins.length : `IN · ${ins.length}`}
      </span>
      <PortMatrix />
      <span className="grp out">
        {compact ? outs.length : `${outs.length} · OUT`}
        <span className={`dot ${anyOut ? `on ${worst(outs)}` : ""} ${chipState(outs)} ${flagOf(outs)}`} data-ports={outs.map(k).join("|") || undefined} data-target={fits(outs).join("|") || undefined} data-side="r" />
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
  const lifted = c.rackDrag?.id === obj.id;
  return (
    <div
      className={`rack-dev ${half ? "half" : ""} ${devSel ? "sel" : ""} ${c.hoverId === obj.id && !devSel ? "hover" : ""} ${lifted ? "lifted" : ""} ${issueClass(c.checks, obj.id)}`}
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
      <div className="name">
        <span className="ellipsis">{obj.name}</span>
        {!half && <span className="ref">{obj.ref}</span>}
        {!half && (
          <button
            className="toggle"
            data-hit
            title={devSel ? "Collapse" : "Show all ports"}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => (e.stopPropagation(), c.actions.select(devSel ? null : { kind: "object", id: obj.id }))}
          >
            <Icon name={devSel ? "collapse" : "expand"} size="xs" />
          </button>
        )}
      </div>
      {prod ? (
        <div className="model ellipsis">
          {[prod.brand, prod.model].filter(Boolean).join(" ") || prod.name}
        </div>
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
      {devSel ? (
        <>
          <div className="rack-divider" />
          <PortColumns object={obj} c={c} />
        </>
      ) : (
        <RackPortsChip object={obj} c={c} compact={half} />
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
  const runs = freeRuns(c.design, rack.id, c.lookup);
  const product = rack.productId ? c.lookup(rack.productId) : undefined;
  const sel = c.selection?.kind === "rack" && c.selection.id === rack.id;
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
      track.push({ u, size: h, free: false });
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
      const run = runs.find((r) => r.topU === u);
      const size = run?.size ?? 1;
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
              Array.from({ length: size }, (_, i) => [
                <button
                  key={`add${i}`}
                  className="u-add"
                  data-u-add={top - i}
                  data-hit
                  aria-label={`Add a device at U${top - i}`}
                  style={{ top: U * i, height: U }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => (e.stopPropagation(), c.actions.freeSlot(rack.id, top - i, at(e)))}
                >
                  <span className="hint">
                    <Icon name="plus" size="3xs" />U{top - i}
                  </span>
                </button>,
                c.actions.splitRackUnit && (
                  <button
                    key={`split${i}`}
                    className="u-split"
                    data-u-split={top - i}
                    data-hit
                    aria-label={`Split U${top - i} into two halves`}
                    style={{ top: U * i, height: U }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => (e.stopPropagation(), c.actions.splitRackUnit!(rack.id, top - i))}
                  >
                    <span className="pill">
                      <Icon name="split" size="3xs" />
                      Split
                    </span>
                  </button>
                ),
              ])}
            {c.readOnly ? (
              <span className="free-chip static">{size}U free</span>
            ) : (
              <button className="free-chip" data-hit title="Add a device here" onMouseDown={(e) => e.stopPropagation()} onClick={(e) => (e.stopPropagation(), c.actions.freeSlot(rack.id, top, at(e)))}>
                {size}U free
                <span className="sep" />
                <Icon name="plus" size="2xs" />
              </button>
            )}
          </div>
        </div>,
      );
      u -= size;
    }
  }
  const drop = c.rackDrop?.rackId === rack.id ? c.rackDrop : null;
  return (
    <div
      className={`rack ${sel ? "sel" : ""} ${c.hoverId === rack.id && !sel ? "hover" : ""} ${issueClass(c.checks, rack.id)}`}
      data-id={rack.id}
      data-card={rack.id}
      data-route-box={rack.id}
      data-route-soft="1"
      style={{ left: pos.x, top: pos.y, width }}
      data-hit
      onClick={(e) => (e.stopPropagation(), c.actions.select({ kind: "rack", id: rack.id }))}
    >
      <div className="rack-head" data-drag={`rack|${rack.id}`} title="Drag to move this rack">
        <div className="rack-title">
          <Icon name="rack" size="sm" />
          <span className="ellipsis">
            {rack.ref} - {rack.name}
          </span>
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
      {!c.readOnly && <span className="rack-wgrip" data-drag={`rackw|${rack.id}`} aria-label="Drag to change the rack's width" />}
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
  return { text, w: text.length * (MICRO.size * 0.6 + MICRO.size * 0.03) + 2 * space[2], h: MICRO.lineHeight + 2 * space[1] };
}

/**
 * Every cable, routed by @signal/core: out of its port in a straight lead, round
 * cards and racks with rounded bends, parallel runs spread into bundles. They
 * re-route as things move. A selected cable shows a handle on each segment
 * between its leads; dragging one pins the cable to that shape.
 */
function Cables({
  design,
  lookup,
  points,
  boxes,
  size,
  zoom,
  selection,
  onSelect,
  onPin,
  checks,
}: {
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
}) {
  const routed = useMemo(() => {
    const items = design.connections.flatMap((c) => {
      const a = points[key(c.from)];
      const b = points[key(c.to)];
      if (!a || !b) return [];
      return [{ c, a, b, ...cableText(design, c, lookup) }];
    });
    const end = (p: PortPoint) => ({ x: p.x, y: p.y, side: p.side, within: p.within ? [p.within] : undefined, owner: p.owner, edge: p.edge });
    const routes = routeCables(
      items.map((it) => ({ id: it.c.id, a: end(it.a), b: end(it.b), via: it.c.via, label: { w: it.w, h: it.h } })),
      boxes,
      ROUTING,
    );
    return items.map((it, i) => ({ ...it, route: routes[i]! }));
  }, [design, lookup, points, boxes]);

  // A segment being dragged: which cable, which segment, where the pointer started, and how far it has gone (map px).
  const [seg, setSeg] = useState<{ id: string; index: number; base: Point[]; vertical: boolean; start: Point; delta: number } | null>(null);
  const segRef = useRef(seg);
  segRef.current = seg;
  useEffect(() => {
    if (!seg) return;
    const move = (e: MouseEvent) => setSeg((s) => s && { ...s, delta: Math.round((s.vertical ? e.clientX - s.start.x : e.clientY - s.start.y) / zoom) });
    const up = () => {
      const s = segRef.current;
      if (s && Math.abs(s.delta) >= 1) onPin?.(s.id, moveSegment(s.base, s.index, s.delta));
      setSeg(null);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [seg !== null, zoom, onPin]); // eslint-disable-line react-hooks/exhaustive-deps

  const selObject = selection?.kind === "object" ? selection.id : null;
  // A cable lights up when it is selected or one of its ends is the selected object; lit cables draw on top.
  const isActive = (c: Connection) =>
    (selection?.kind === "connection" && selection.id === c.id) || (selObject !== null && (c.from.objectId === selObject || c.to.objectId === selObject));
  const ordered = [...routed].sort((x, y) => Number(isActive(x.c)) - Number(isActive(y.c)));
  const anyActive = routed.some((r) => isActive(r.c));
  return (
    <svg className="cables" width={size.w} height={size.h + 80}>
      {ordered.map(({ c, route, text, w, h }) => {
        const sel = selection?.kind === "connection" && selection.id === c.id;
        const active = isActive(c);
        const pts = seg?.id === c.id ? moveSegment(seg.base, seg.index, seg.delta) : route.points;
        const d = roundedCablePath(pts, CABLE_RADIUS);
        const label = seg?.id === c.id ? null : route.label;
        const select = (e: RMouseEvent) => {
          e.stopPropagation();
          onSelect({ kind: "connection", id: c.id });
        };
        // Selecting a card or cable thickens its cables and fades the rest.
        const focus = checks.focus?.has(c.id) || checks.focus?.has(c.from.objectId) || checks.focus?.has(c.to.objectId);
        const state = `${cableState(c, checks)} ${active ? "active" : anyActive ? "dim" : ""} ${sel ? "sel" : ""} ${focus ? "focus" : ""}`;
        return (
          <g key={c.id} data-hit onMouseDown={(e) => e.stopPropagation()} onClick={select}>
            <path d={d} className="hit" />
            <path d={d} className={`wire ${state} ${route.pinned ? "pinned" : ""}`} />
            {label && (
              <>
                <rect className={`cable-label-bg ${state}`} x={label.x - w / 2} y={label.y - h / 2} width={w} height={h} rx={h / 2} />
                <text className="cable-label" x={label.x} y={label.y + 0.5} dominantBaseline="central" textAnchor="middle">
                  {text.toUpperCase()}
                </text>
              </>
            )}
            {sel &&
              onPin &&
              !seg &&
              draggableSegments(route.points).map((seg0) => {
                // Keep the handle off the label: slide it a quarter along when they'd meet.
                const near = label && Math.abs(label.x - seg0.mid.x) < w / 2 + sizes["map-dot"] && Math.abs(label.y - seg0.mid.y) < h;
                const g = near ? { ...seg0, mid: seg0.vertical ? { x: seg0.mid.x, y: seg0.mid.y - h * 2 } : { x: label.x - w / 2 - 2 * sizes["map-dot"], y: seg0.mid.y } } : seg0;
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
                    setSeg({ id: c.id, index: g.index, base: route.points, vertical: g.vertical, start: { x: e.clientX, y: e.clientY }, delta: 0 });
                  }}
                >
                  <title>Drag to move this part of the cable (it stays where you put it; Tidy cables lets it route itself again)</title>
                </rect>
                );
              })}
          </g>
        );
      })}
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
