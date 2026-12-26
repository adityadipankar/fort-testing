import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { flushSync } from "react-dom";
import { designLookup, formatRotation, hasWalls, landing, normaliseDeg, placeOnPlan, planOfPart, prunePlan, SHEET_SIZES, takeOffPlan, turnOnPlan, type DeviceIconKind, type DeviceSize, type FloorPlan, type PackageContent, type PackagePart, type Placing, type PlanDevice, type PlanLayer, type PlanSpot, type SnapGuide } from "@signal/core";
import { floorPlanSvg, paperToPlan, planOutline, planSheet, planToPaper, swing } from "@signal/report";
import { palette, print } from "@signal/tokens";
import { PX_PER_MM } from "../ui/PageView";
import { rotateCursor } from "../ui/rotateCursor";
import { bearing } from "../ui/selectionStyle";
import { snapKeys, useSnapTaps } from "../ui/snapTaps";
import { deviceAngleId, showAngle } from "./AngleField";
import { BOTH, guideLines, lineUp, SNAP_PX, turnedBox } from "./sheetSnap";

/*
 * Putting a room's devices on its floor plan: dragged from the "To place" list
 * onto the sheet, and dragged again on the sheet to move them. The sheets are
 * drawn in a frame of their own, so a drag works in that frame's pixels.
 */

/** Nearer to a wall than this on the paper, a device goes against it. */
const REACH_MM = 7;
/** A press that moves less than this is a click. */
const HOLD_PX = 4;
/** The frame around a picked device: how far from it, how small it gets, and how far from its corners the pointer still turns it. */
const RING_GAP_PX = 4;
const RING_MIN_PX = 10;
const TURN_PX = 18;
/** A wall this much out of square with the sheet is slanted. */
const SQUARE = 0.01;
/** With Shift, a device turns in these steps. */
const STEP_DEG = 15;

/** On screen only: what can be picked up, what is picked, and what is being dragged. */
export const PLACING_CSS =
  `.placing :is(.fp-device,.el-device){cursor:move;}` +
  `.placing .el-device:hover .el-shape,.el-device.on .el-shape{stroke:${palette.azure[600]};}.el-device.on :is(.el-tag,.el-sym){fill:${palette.azure[600]};}` +
  `.placing .fp-device:hover .fp-shape,.fp-device.on .fp-shape{stroke:${palette.azure[600]};stroke-width:${print.rule};stroke-dasharray:none;}` +
  `.fp-device.on .fp-tag,.fp-ghost .fp-tag{fill:${palette.azure[600]};}` +
  `.fp-device.lifted{visibility:hidden;}` +
  `.fp-turn{font-family:'JetBrains Mono Variable','JetBrains Mono',ui-monospace,monospace;font-size:12px;}.fp-ring{fill:none;stroke:${palette.azure[600]};pointer-events:none;}` +
  `.fp-turn-hold{fill:none;pointer-events:all;}` +
  `.fp-pill{fill:${palette.print.paper};stroke:${palette.azure[600]};}.fp-turn text{fill:${palette.print.ink};text-anchor:middle;dominant-baseline:central;}` +
  `.fp-guide{stroke:${palette.azure[600]};pointer-events:none;}` +
  `.fp-ghost{pointer-events:none;}.fp-ghost .fp-shape{stroke:${palette.azure[600]};stroke-width:${print.rule};}`;

/** One unit of a device on one floor plan. */
export interface PickedDevice {
  part: string;
  key: string;
}
interface Lift extends PickedDevice {
  ref: string;
  size: DeviceSize;
  angle: number;
  /** Where the press began, in its window's pixels. */
  from: { x: number; y: number };
  /** From the pointer to the device's center, in the plan's units. */
  off: { x: number; y: number };
  /** Where it was on the plan, for one that was on it. */
  start?: { x: number; y: number };
  moved: boolean;
  to?: PlanSpot;
  /** What it lines up with there, in millimeters of the paper. */
  guides?: SnapGuide[];
}

/** A device being turned by a corner. */
interface Spin extends PickedDevice {
  /** Its middle, and the pointer's bearing from it when the corner was taken. */
  centre: { x: number; y: number };
  grab: number;
  from: number;
  moved: boolean;
  to: number;
}

export function usePlanPlacing({
  content,
  canEdit,
  onPlace,
  onPickSheet,
}: {
  /** The package as it is drawn. */
  content: PackageContent | null;
  canEdit: boolean;
  onPlace: (part: PackagePart, next: Placing) => void;
  onPickSheet: (part: string) => void;
}) {
  const [device, setDevice] = useState<PickedDevice | null>(null);
  /** The tag that follows the pointer from the list until it is over the plan. */
  const [carried, setCarried] = useState<{ ref: string; icon: DeviceIconKind; x: number; y: number } | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  /** The frame's document once it has its listeners, so that a redraw doesn't add them again. */
  const heard = useRef<Document | null>(null);
  const lift = useRef<Lift | null>(null);
  const spin = useRef<Spin | null>(null);
  const taps = useSnapTaps();

  /** One floor plan or ceiling plan, as its sheet lays it out. */
  const sheetOf = useCallback(
    (id: string) => {
      const part = content?.doc.parts.find((p) => p.id === id);
      const f = part && content?.flowmaps[part.optionId];
      const plan = content && part && planOfPart(content.doc, part);
      if (!content || !plan || !f) return null;
      const layer: PlanLayer = part.kind === "ceiling" ? "ceiling" : "floor";
      const sheet = planSheet(plan, part.optionId, content, part.kind === "page" ? "page" : layer);
      /** The sheet's drawing with the plan changed to this. */
      const draw = (to: FloorPlan) => floorPlanSvg(to, sheet.space, content.doc.unit, to.key, sheet.devices?.placed, content, sheet.below, layer, sheet.marks);
      return { part, plan, layer, design: f.design, team: content.deviceTypes, unit: content.doc.unit, ...sheet, draw };
    },
    [content],
  );
  type Sheet = NonNullable<ReturnType<typeof sheetOf>>;

  const svgOf = (part: string) => {
    const pages = [...(frame.current?.contentDocument?.querySelectorAll<HTMLElement>(".page") ?? [])];
    return pages.find((p) => p.dataset.block === part)?.querySelector<SVGSVGElement>(".fig > svg") ?? null;
  };
  /** Where the drawing is in the frame's window, and the window's pixels to a millimeter of it. */
  const drawingBox = (s: Sheet) => {
    const svg = svgOf(s.part.id);
    const page = svg?.closest<HTMLElement>(".page");
    if (!svg || !page) return null;
    // Browsers differ on whether what is in a zoomed page measures itself before or after the zoom; the pointer is always after.
    const zoom = Number(page.ownerDocument.documentElement.style.zoom) || 1;
    const k = (SHEET_SIZES[content!.doc.paper].widthMm * PX_PER_MM * zoom) / page.getBoundingClientRect().width;
    const r = svg.getBoundingClientRect();
    return { left: r.left * k, top: r.top * k, px: (r.width * k) / s.space.width };
  };
  /** A point in the frame's window as a place on the plan. Null when it is off the drawing. */
  const spotAt = (s: Sheet, x: number, y: number) => {
    const b = drawingBox(s);
    if (!b) return null;
    const at = { x: (x - b.left) / b.px, y: (y - b.top) / b.px };
    if (at.x < 0 || at.y < 0 || at.x > s.space.width || at.y > s.space.height) return null;
    return paperToPlan(s.plan, s.frame, at);
  };
  const clearGhost = () => frame.current?.contentDocument?.querySelectorAll(".fp-ghost").forEach((g) => g.remove());
  const showGhost = (s: Sheet, l: Lift) => {
    const svg = svgOf(s.part.id);
    clearGhost();
    if (!svg || !l.to) return;
    const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "fp-ghost");
    g.innerHTML = planOutline(s.plan, s.frame, l.size, landing(s.plan, l.size, l.to, reach(s))) + guideLines(l.guides ?? [], 1 / (drawingBox(s)?.px ?? 1));
    svg.append(g);
  };
  /** A frame around the picked device. Just outside its corners the pointer turns it (Aditya, 2026-12-24); one on a wall faces away from it, so that doesn't turn. */
  const showRing = (s: Sheet, d: PlanDevice, turning?: Spin) => {
    const svg = svgOf(s.part.id);
    svg?.querySelectorAll(".fp-turn").forEach((g) => g.remove());
    const b = drawingBox(s);
    if (!svg || !b) return;
    const c = planToPaper(s.plan, s.frame, d);
    const angle = (turning?.to ?? d.angle) + (s.frame.angle ?? 0);
    const half = (mm: number) => Math.max(RING_MIN_PX, ((mm / s.plan.mmPerUnit) * s.frame.perUnit * b.px) / 2 + RING_GAP_PX);
    const [w, h] = [half(d.size.widthMm), half(d.size.depthMm)];
    const corners = [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([x, y], i) => {
      // All around the corner, except inside the frame, where a press moves the device.
      const [cx, cy, r] = [x! * w, y! * h, TURN_PX];
      const around = `M${cx} ${cy}L${cx - x! * r} ${cy}A${r} ${r} 0 1 ${x === y ? 0 : 1} ${cx} ${cy - y! * r}z`;
      return `<path class="fp-turn-hold" d="${around}" style="${`cursor:${rotateCursor(45 + 90 * i + angle)}`.replace(/"/g, "&quot;")}"><title>Drag to turn. Shift turns in ${STEP_DEG}° steps</title></path>`;
    });
    const label = turning && formatRotation(turning.to);
    const pill = label ? { w: label.length * 7 + 12, h: 22 } : null;
    const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "fp-turn");
    g.setAttribute("transform", `scale(${1 / b.px}) translate(${c.x * b.px} ${c.y * b.px})`);
    g.innerHTML =
      `<g transform="rotate(${angle})"><rect class="fp-ring" x="${-w}" y="${-h}" width="${2 * w}" height="${2 * h}"/>${d.side ? "" : corners.join("")}</g>` +
      (pill ? `<g transform="translate(0 ${Math.hypot(w, h) + pill.h})"><rect class="fp-pill" x="${-pill.w / 2}" y="${-pill.h / 2}" width="${pill.w}" height="${pill.h}" rx="${pill.h / 2}"/><text>${label}</text></g>` : "");
    svg.append(g);
  };
  const deviceOf = (s: Sheet | null, key: string) => s?.devices?.placed.find((x) => x.key === key);
  /** The pointer went round the device. It turns a degree at a time; with Shift, in 15° steps. */
  const spinTo = (t: Spin, x: number, y: number, steps: boolean) => {
    const s = sheetOf(t.part);
    const d = deviceOf(s, t.key);
    const svg = svgOf(t.part);
    if (!s || !d || !svg) return;
    const raw = t.from + bearing(t.centre, { x, y }) - t.grab;
    t.to = normaliseDeg(steps ? Math.round(raw / STEP_DEG) * STEP_DEG : Math.round(raw));
    showAngle({ id: deviceAngleId(t), deg: t.to });
    // The drawing holds the pointer, so it says what that looks like.
    svg.style.cursor = rotateCursor(bearing(t.centre, { x, y }));
    lifted(t.part, t.key, true);
    clearGhost();
    const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "fp-ghost");
    g.innerHTML = planOutline(s.plan, s.frame, d.size, { ...d, angle: t.to });
    svg.append(g);
    showRing(s, d, t);
  };
  const endSpin = (drop: boolean) => {
    const t = spin.current;
    spin.current = null;
    if (!t) return;
    const s = sheetOf(t.part);
    // Drawn again before what was dragged goes, so it doesn't show where it came from in between.
    if (s && drop && t.moved && t.to !== t.from) flushSync(() => commit(s, turnOnPlan(s, t.key, t.to)));
    clearGhost();
    lifted(t.part, t.key, false);
    svgOf(t.part)?.style.removeProperty("cursor");
    mark();
  };
  /** On the ceiling no wall takes hold of a device. */
  const reach = (s: Sheet) => (s.layer === "ceiling" ? -Infinity : REACH_MM / s.frame.perUnit);

  const commit = useCallback(
    (s: Sheet, next: Placing) => {
      if (next.plan !== s.plan || next.design !== s.design) onPlace(s.part, { ...next, plan: prunePlan(next.plan, next.design) });
    },
    [onPlace],
  );
  const put = (s: Sheet, key: string, to: PlanSpot, near = reach(s)) => {
    commit(s, placeOnPlan(s, key, to, near, designLookup(s.design), s.team));
    setDevice({ part: s.part.id, key });
  };

  /** Where a dragged device goes: in line with the others and the room when it nearly is, and along its wall when it is on one. */
  const aligned = (s: Sheet, l: Lift, to: PlanSpot, held: "x" | "y" | null): { to: PlanSpot; guides: SnapGuide[] } => {
    const px = drawingBox(s)?.px;
    if (!px) return { to, guides: [] };
    const mm = s.frame.perUnit / s.plan.mmPerUnit;
    const boxOf = (at: PlanSpot, size: DeviceSize) => turnedBox(planToPaper(s.plan, s.frame, at), size.widthMm * mm, size.depthMm * mm, at.angle + (s.frame.angle ?? 0));
    const corners = hasWalls(s.plan) ? s.plan.room.map((p) => planToPaper(s.plan, s.frame, p)) : [];
    const [xs, ys] = [corners.map((p) => p.x), corners.map((p) => p.y)];
    const [left, top] = [Math.min(...xs), Math.min(...ys)];
    const others = [
      ...(s.devices?.placed ?? []).filter((d) => d.key !== l.key).map((d) => boxOf(d, d.size)),
      ...corners.map((p) => ({ ...p, w: 0, h: 0 })),
      ...(corners.length ? [{ x: left, y: top, w: Math.max(...xs) - left, h: Math.max(...ys) - top }] : []),
    ];
    const land = landing(s.plan, l.size, to, reach(s));
    const wall = land.edge && swing({ x: land.edge.b.x - land.edge.a.x, y: land.edge.b.y - land.edge.a.y }, s.frame.angle);
    const along = wall && { x: Math.abs(wall.x), y: Math.abs(wall.y) };
    // Along a wall that isn't square to the sheet there is no lining up.
    const ways = along ? { x: along.y < along.x * SQUARE, y: along.x < along.y * SQUARE } : { ...BOTH };
    // Held level with the room, which may be turned from the sheet.
    if (held && s.frame.angle) ways.x = ways.y = false;
    else if (held) ways[held] = false;
    // The guides are found in screen pixels, which is what "in line" is judged in.
    const scaled = (b: { x: number; y: number; w: number; h: number }) => ({ x: b.x * px, y: b.y * px, w: b.w * px, h: b.h * px });
    const { dx, dy, guides } = lineUp(scaled(boxOf(land, l.size)), others.map(scaled), SNAP_PX, ways);
    const by = swing({ x: dx / px / s.frame.perUnit, y: dy / px / s.frame.perUnit }, -(s.frame.angle ?? 0));
    const next = { x: land.x + by.x, y: land.y + by.y, angle: to.angle };
    // The corner of the room, or a wall it comes near, can still have it elsewhere.
    const at = landing(s.plan, l.size, next, reach(s));
    if (!guides.length || at.edge?.a !== land.edge?.a || Math.hypot(at.x - next.x, at.y - next.y) * s.frame.perUnit * px > 0.5) return { to, guides: [] };
    return { to: next, guides: guides.map((g) => ({ ...g, at: g.at / px, from: g.from / px, to: g.to / px })) };
  };
  /** The pointer moved, in the frame's pixels. */
  const drag = (x: number, y: number, keys: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => {
    const l = lift.current;
    const s = l && sheetOf(l.part);
    if (!l || !s) return;
    const at = spotAt(s, x, y);
    l.to = at ? { x: at.x + l.off.x, y: at.y + l.off.y, angle: l.angle } : undefined;
    l.guides = [];
    // Shift keeps it level or upright with where it was.
    const held = l.to && l.start && keys.shiftKey ? (Math.abs(l.to.x - l.start.x) < Math.abs(l.to.y - l.start.y) ? "x" : "y") : null;
    if (l.to && held) l.to[held] = l.start![held];
    if (l.to && !keys.metaKey && !keys.ctrlKey) Object.assign(l, aligned(s, l, l.to, held));
    taps.hold(snapKeys(l.guides));
    showGhost(s, l);
  };
  const lifted = (part: string, key: string, on: boolean) => {
    for (const g of svgOf(part)?.querySelectorAll<SVGGElement>(".fp-device") ?? []) if (g.dataset.key === key) g.classList.toggle("lifted", on);
  };
  const end = (drop: boolean) => {
    if (spin.current) {
      endSpin(drop);
      return showAngle(null);
    }
    const l = lift.current;
    lift.current = null;
    setCarried(null);
    taps.reset();
    const s = l && sheetOf(l.part);
    if (drop && l?.moved && l.to && s) flushSync(() => put(s, l.key, l.to!));
    clearGhost();
    if (!l) return;
    lifted(l.part, l.key, false);
    mark();
  };

  // ── From the list ───────────────────────────────────────────────────────
  /** For an item in the list: drag it onto the sheet, or press it to put it in the middle of the room. */
  const fromList = (part: string, item: { key: string; ref: string; icon: DeviceIconKind; size: DeviceSize }) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      skipClick.current = false;
      lift.current = { part, ...item, angle: 0, from: { x: e.clientX, y: e.clientY }, off: { x: 0, y: 0 }, moved: false };
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const l = lift.current;
      if (!l || (!l.moved && Math.hypot(e.clientX - l.from.x, e.clientY - l.from.y) < HOLD_PX)) return;
      l.moved = true;
      // The click that follows a drag is not a press, also when Esc called it off.
      skipClick.current = true;
      const box = frame.current?.getBoundingClientRect();
      const over = !!box && e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
      if (over) drag(e.clientX - box.left, e.clientY - box.top, e);
      else {
        l.to = undefined;
        clearGhost();
      }
      setCarried(l.to ? null : { ref: l.ref, icon: item.icon, x: e.clientX, y: e.clientY });
    },
    onPointerUp: () => {
      if (lift.current?.moved) end(true);
    },
    onPointerCancel: () => end(false),
    onClick: () => {
      if (skipClick.current) return void (skipClick.current = false);
      lift.current = null;
      const s = sheetOf(part);
      if (s) put(s, item.key, { ...middle(s, item.size), angle: 0 }, 0);
    },
  });
  const skipClick = useRef(false);
  /** The middle of the room, or the nearest clear spot below it. */
  const middle = (s: Sheet, size: DeviceSize) => {
    const { room, crop, mmPerUnit } = s.plan;
    const [xs, ys] = room.length ? [room.map((p) => p.x), room.map((p) => p.y)] : [[crop.x, crop.x + crop.width], [crop.y, crop.y + crop.height]];
    const at = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    const clear = () => !s.devices?.placed.some((d) => Math.abs(d.x - at.x) * mmPerUnit < (d.size.widthMm + size.widthMm) / 2 && Math.abs(d.y - at.y) * mmPerUnit < (d.size.depthMm + size.depthMm) / 2);
    for (let i = 0; i < 20 && !clear(); i++) at.y += (size.depthMm + 100) / mmPerUnit;
    return at.y < Math.max(...ys) ? at : { ...at, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  };

  // ── On the sheet ────────────────────────────────────────────────────────
  const remove = (d: PickedDevice) => {
    const s = sheetOf(d.part);
    if (s) commit(s, takeOffPlan(s, d.key));
    setDevice(null);
  };
  /** To this many degrees, or a quarter on. */
  const turn = (d: PickedDevice, to?: number) => {
    const s = sheetOf(d.part);
    if (s) commit(s, turnOnPlan(s, d.key, to === undefined ? undefined : normaliseDeg(to)));
  };
  /** Whether the key was for a device. */
  const onKey = (e: KeyboardEvent): boolean => {
    if ((e.target as Element | null)?.closest?.("input, textarea, select, [role='dialog']")) return false;
    if (e.key === "Escape" && (lift.current || spin.current || device)) {
      if (lift.current || spin.current) end(false);
      else setDevice(null);
    } else if (!canEdit || !device || e.metaKey || e.ctrlKey || e.altKey) return false;
    else if (e.key === "Delete" || e.key === "Backspace") remove(device);
    else if (e.key.toLowerCase() === "r") turn(device);
    else return false;
    e.preventDefault();
    return true;
  };

  // The frame keeps its listeners while the sheets are drawn again, so they always call what is current.
  const act = useRef({ down: (_: PointerEvent) => {}, move: (_: PointerEvent) => {}, end, onKey });
  act.current = {
    down: (e) => {
      if ((e.target as Element).closest(".fp-turn-hold")) {
        const s = device && sheetOf(device.part);
        const d = device && deviceOf(s, device.key);
        const b = s && drawingBox(s);
        e.preventDefault();
        if (!s || !d || !b || e.button !== 0) return;
        const c = planToPaper(s.plan, s.frame, d);
        const centre = { x: b.left + c.x * b.px, y: b.top + c.y * b.px };
        frame.current?.contentWindow?.focus();
        svgOf(s.part.id)?.setPointerCapture(e.pointerId);
        spin.current = { ...device!, centre, grab: bearing(centre, { x: e.clientX, y: e.clientY }), from: normaliseDeg(d.angle), to: normaliseDeg(d.angle), moved: false };
        down.current = { x: e.clientX, y: e.clientY };
        return;
      }
      const g = (e.target as Element).closest<SVGGElement>(".fp-device");
      const part = g?.closest<HTMLElement>(".page")?.dataset.block;
      const s = part && canEdit ? sheetOf(part) : null;
      const d = s?.devices?.placed.find((x) => x.key === g!.dataset.key);
      if (!s || !d || e.button !== 0) return setDevice(null);
      e.preventDefault();
      frame.current?.contentWindow?.focus();
      const at = spotAt(s, e.clientX, e.clientY);
      lift.current = { part: s.part.id, key: d.key, ref: d.ref, size: d.size, angle: d.angle, from: { x: e.clientX, y: e.clientY }, off: at ? { x: d.x - at.x, y: d.y - at.y } : { x: 0, y: 0 }, start: { x: d.x, y: d.y }, moved: false };
      svgOf(s.part.id)?.setPointerCapture(e.pointerId);
      onPickSheet(s.part.id);
      setDevice({ part: s.part.id, key: d.key });
    },
    move: (e) => {
      const t = spin.current;
      if (t) {
        if (!t.moved && Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y) < HOLD_PX) return;
        t.moved = true;
        return spinTo(t, e.clientX, e.clientY, e.shiftKey);
      }
      const l = lift.current;
      if (!l || (!l.moved && Math.hypot(e.clientX - l.from.x, e.clientY - l.from.y) < HOLD_PX)) return;
      l.moved = true;
      lifted(l.part, l.key, true);
      svgOf(l.part)?.querySelectorAll(".fp-turn").forEach((g) => g.remove());
      drag(e.clientX, e.clientY, e);
    },
    end,
    onKey,
  };
  const down = useRef({ x: 0, y: 0 });
  const ring = useRef(() => {});
  ring.current = () => {
    const s = device && sheetOf(device.part);
    const d = device && deviceOf(s, device.key);
    if (canEdit && s && d) showRing(s, d);
    else frame.current?.contentDocument?.querySelectorAll(".fp-turn").forEach((g) => g.remove());
  };
  const picked = useRef(device);
  picked.current = device;
  const mark = useCallback(() => {
    const d = frame.current?.contentDocument;
    if (!d) return;
    d.body.classList.toggle("placing", canEdit);
    for (const g of d.querySelectorAll<SVGGElement>(".fp-device")) {
      const page = g.closest<HTMLElement>(".page");
      g.classList.toggle("on", !!picked.current && picked.current.key === g.dataset.key && picked.current.part === page?.dataset.block);
    }
    if (!lift.current && !spin.current) ring.current();
  }, [canEdit]);
  useEffect(mark, [mark, device]);
  const onDraw = useCallback(
    (el: HTMLIFrameElement) => {
      const d = el.contentDocument;
      if (d && heard.current !== d) {
        frame.current = el;
        heard.current = d;
        // While the drawing holds the pointer, the clicks are the drawing's too, so what was pressed is remembered.
        let onDevice = false;
        d.addEventListener("pointerdown", (e) => {
          onDevice = !!(e.target as Element).closest(".fp-device, .fp-turn-hold");
          act.current.down(e);
        });
        d.addEventListener("pointermove", (e) => act.current.move(e));
        d.addEventListener("pointerup", () => act.current.end(true));
        d.addEventListener("pointercancel", () => act.current.end(false));
        d.addEventListener("keydown", (e) => void act.current.onKey(e));
        // The frame keeps its size on screen when the sheets are drawn bigger or smaller.
        d.defaultView?.addEventListener("resize", () => setTimeout(() => !spin.current && ring.current(), 60));
        // Two quick presses on a device are not a wish to change the plan under it.
        d.addEventListener("dblclick", (e) => onDevice && e.stopPropagation(), true);
      }
      mark();
    },
    [mark],
  );

  const now = useMemo(() => {
    const s = device && sheetOf(device.part);
    const d = s?.devices?.placed.find((x) => x.key === device!.key);
    return s && d ? { sheet: s, device: d } : null;
  }, [device, sheetOf]);
  return { picked: now, device, setDevice, carried, fromList, remove, turn, onKey, onDraw, sheetOf, commit, svgOf, drawingBox };
}
