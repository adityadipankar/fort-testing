import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { designLookup, landing, placeOnPlan, prunePlan, SHEET_SIZES, takeOffPlan, turnOnPlan, type DeviceSize, type PackageContent, type PackagePart, type Placing, type PlanSpot } from "@signal/core";
import { paperToPlan, planOutline, planSheet } from "@signal/report";
import { palette, print } from "@signal/tokens";
import { PX_PER_MM } from "../ui/PageView";

/*
 * Putting a room's devices on its floor plan: dragged from the "To place" list
 * onto the sheet, and dragged again on the sheet to move them. The sheets are
 * drawn in a frame of their own, so a drag works in that frame's pixels.
 */

/** Nearer to a wall than this on the paper, a device goes against it. */
const REACH_MM = 7;
/** A press that moves less than this is a click. */
const HOLD_PX = 4;

/** On screen only: what can be picked up, what is picked, and what is being dragged. */
export const PLACING_CSS =
  `.placing .fp-device{cursor:move;}` +
  `.placing .fp-device:hover .fp-shape,.fp-device.on .fp-shape{stroke:${palette.azure[600]};stroke-width:${print.rule};stroke-dasharray:none;}` +
  `.fp-device.on .fp-tag,.fp-ghost .fp-tag{fill:${palette.azure[600]};}` +
  `.fp-device.lifted{visibility:hidden;}` +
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
  moved: boolean;
  to?: PlanSpot;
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
  const [carried, setCarried] = useState<{ ref: string; x: number; y: number } | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const lift = useRef<Lift | null>(null);

  /** One floor plan, as its sheet lays it out. */
  const sheetOf = useCallback(
    (id: string) => {
      const part = content?.doc.parts.find((p) => p.id === id);
      const f = part && content?.flowmaps[part.optionId];
      if (!content || !part?.plan || !f) return null;
      return { part, plan: part.plan, design: f.design, team: content.deviceTypes, ...planSheet(part.plan, part.optionId, content) };
    },
    [content],
  );
  type Sheet = NonNullable<ReturnType<typeof sheetOf>>;

  const svgOf = (part: string) => {
    const pages = [...(frame.current?.contentDocument?.querySelectorAll<HTMLElement>(".page") ?? [])];
    return pages.find((p) => p.dataset.block === part)?.querySelector<SVGSVGElement>(".fig > svg") ?? null;
  };
  /** A point in the frame's window as a place on the plan. Null when it is off the drawing. */
  const spotAt = (s: Sheet, x: number, y: number) => {
    const svg = svgOf(s.part.id);
    const page = svg?.closest<HTMLElement>(".page");
    if (!svg || !page) return null;
    // Browsers differ on whether what is in a zoomed page measures itself before or after the zoom; the pointer is always after.
    const zoom = Number(page.ownerDocument.documentElement.style.zoom) || 1;
    const k = (SHEET_SIZES[content!.doc.paper].widthMm * PX_PER_MM * zoom) / page.getBoundingClientRect().width;
    const r = svg.getBoundingClientRect();
    const at = { x: ((x - r.left * k) / (r.width * k)) * s.space.width, y: ((y - r.top * k) / (r.height * k)) * s.space.height };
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
    g.innerHTML = planOutline(s.plan, s.frame, l.size, landing(s.plan, l.size, l.to, reach(s)));
    svg.append(g);
  };
  const reach = (s: Sheet) => REACH_MM / s.frame.perUnit;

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

  /** The pointer moved, in the frame's pixels. */
  const drag = (x: number, y: number) => {
    const l = lift.current;
    const s = l && sheetOf(l.part);
    if (!l || !s) return;
    const at = spotAt(s, x, y);
    l.to = at ? { x: at.x + l.off.x, y: at.y + l.off.y, angle: l.angle } : undefined;
    showGhost(s, l);
  };
  const lifted = (part: string, key: string, on: boolean) => {
    for (const g of svgOf(part)?.querySelectorAll<SVGGElement>(".fp-device") ?? []) if (g.dataset.key === key) g.classList.toggle("lifted", on);
  };
  const end = (drop: boolean) => {
    const l = lift.current;
    lift.current = null;
    setCarried(null);
    clearGhost();
    if (!l) return;
    lifted(l.part, l.key, false);
    const s = sheetOf(l.part);
    if (drop && l.moved && l.to && s) put(s, l.key, l.to);
  };

  // ── From the list ───────────────────────────────────────────────────────
  /** For an item in the list: drag it onto the sheet, or press it to put it in the middle of the room. */
  const fromList = (part: string, item: { key: string; ref: string; size: DeviceSize }) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      lift.current = { part, ...item, angle: 0, from: { x: e.clientX, y: e.clientY }, off: { x: 0, y: 0 }, moved: false };
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const l = lift.current;
      if (!l || (!l.moved && Math.hypot(e.clientX - l.from.x, e.clientY - l.from.y) < HOLD_PX)) return;
      l.moved = true;
      const box = frame.current?.getBoundingClientRect();
      const over = !!box && e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
      if (over) drag(e.clientX - box.left, e.clientY - box.top);
      else {
        l.to = undefined;
        clearGhost();
      }
      setCarried(l.to ? null : { ref: l.ref, x: e.clientX, y: e.clientY });
    },
    onPointerUp: () => {
      const dragged = !!lift.current?.moved;
      if (dragged) end(true);
      // The click that follows a drag is not a press.
      skipClick.current = dragged;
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
  const turn = (d: PickedDevice) => {
    const s = sheetOf(d.part);
    if (s) commit(s, turnOnPlan(s, d.key));
  };
  /** Whether the key was for a device. */
  const onKey = (e: KeyboardEvent): boolean => {
    if ((e.target as Element | null)?.closest?.("input, textarea, select, [role='dialog']")) return false;
    if (e.key === "Escape" && (lift.current || device)) {
      if (lift.current) end(false);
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
      const g = (e.target as Element).closest<SVGGElement>(".fp-device");
      const part = g?.closest<HTMLElement>(".page")?.dataset.block;
      const s = part && canEdit ? sheetOf(part) : null;
      const d = s?.devices?.placed.find((x) => x.key === g!.dataset.key);
      if (!s || !d || e.button !== 0) return setDevice(null);
      e.preventDefault();
      frame.current?.contentWindow?.focus();
      const at = spotAt(s, e.clientX, e.clientY);
      lift.current = { part: s.part.id, key: d.key, ref: d.ref, size: d.size, angle: d.angle, from: { x: e.clientX, y: e.clientY }, off: at ? { x: d.x - at.x, y: d.y - at.y } : { x: 0, y: 0 }, moved: false };
      svgOf(s.part.id)?.setPointerCapture(e.pointerId);
      onPickSheet(s.part.id);
      setDevice({ part: s.part.id, key: d.key });
    },
    move: (e) => {
      const l = lift.current;
      if (!l || (!l.moved && Math.hypot(e.clientX - l.from.x, e.clientY - l.from.y) < HOLD_PX)) return;
      l.moved = true;
      lifted(l.part, l.key, true);
      drag(e.clientX, e.clientY);
    },
    end,
    onKey,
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
  }, [canEdit]);
  useEffect(mark, [mark, device]);
  const onDraw = useCallback(
    (el: HTMLIFrameElement) => {
      const d = el.contentDocument;
      if (d && (frame.current !== el || !d.body.dataset.placing)) {
        frame.current = el;
        d.body.dataset.placing = "";
        d.addEventListener("pointerdown", (e) => act.current.down(e));
        d.addEventListener("pointermove", (e) => act.current.move(e));
        d.addEventListener("pointerup", () => act.current.end(true));
        d.addEventListener("pointercancel", () => act.current.end(false));
        d.addEventListener("keydown", (e) => void act.current.onKey(e));
        // Two quick presses on a device are not a wish to change the plan under it.
        d.addEventListener("dblclick", (e) => (e.target as Element).closest(".fp-device") && e.stopPropagation(), true);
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
  return { picked: now, device, setDevice, carried, fromList, remove, turn, onKey, onDraw, sheetOf, commit };
}
