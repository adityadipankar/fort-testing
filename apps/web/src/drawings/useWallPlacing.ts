import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ASSUMED_WALL_MM, designLookup, moveOnWall, placeOnWall, planWalls, setObjectSurface, SHEET_SIZES, snapToWall, unitKey, unitOf, WALL_SIDES, withUnitPlace, type DeviceIconKind, type FloorPlan, type LengthUnit, type PackageContent, type PackagePart, type Placing, type PlanWall, type RoomDesign, type SnapGuide, type WallElevation, type WallMove, type WallSide } from "@signal/core";
import { elevationFrame, elevationLayout, elevationSvg, floorOf, packageElevations, packageWalls } from "@signal/report";
import { PX_PER_MM } from "../ui/PageView";
import { snapKeys, useSnapTaps } from "../ui/snapTaps";
import { guideLines, lineUp, SNAP_PX, type Ways } from "./sheetSnap";

/*
 * Moving devices on the wall elevation sheets, the same way as on a floor plan
 * (Aditya, 2026-12-24): sideways along the wall, which moves them on the floor
 * plan too, and up or down to change their height. The sheet's measurements
 * follow while dragging. The styles are the floor plan's, in PLACING_CSS.
 */

/** A press that moves less than this is a click, and closer than this a drag keeps the height or distance it started from. */
const HOLD_PX = 6;
/** One with a place of its own can still be lined up with something nearer than that. */
const NUDGE_PX = 2;
/** A device let go this near to its usual height hangs at it. */
const USUAL_PX = 12;

/** One unit of a device on one wall's sheet. */
export interface PickedOnWall {
  part: string;
  key: string;
}
interface Drag extends PickedOnWall {
  /** The sheet, as its place among the part's sheets. */
  page: number;
  x: number;
  y: number;
  to?: WallMove;
}

/** A device on its way from the "To place" list to a wall. */
interface Hang {
  part: string;
  id: string;
  from: { x: number; y: number };
  moved: boolean;
  /** The sheet it is over, and the room with it there. */
  over?: { page: number; next: Moved; guides: SnapGuide[] };
}

/** A room with something moved in it: its flowmap, and its floor plan when it has one. */
interface Moved {
  design: RoomDesign;
  plan?: FloorPlan;
}
/** A wall a device can go on. `on` is where it is on the floor plan, for a room that has one. */
export interface WallChoice {
  key: string;
  side: WallSide;
  label: string;
  on?: PlanWall;
}

/** Where a device goes on a wall: in line with the others or with the wall's own ends and middle when it nearly is, else on a round distance. `near`: how near that is. `placed`: the wall with it at a spot, as devices without a distance of their own make room for it. */
function alignedOnWall(wall: WallElevation, key: string, size: { w: number; h: number } | undefined, xAt: number, heightAt: number, unit: LengthUnit, near: number, ways: Ways, placed: (at: WallMove) => WallElevation | undefined): Required<Pick<WallMove, "alongWallMm" | "heightAffMm">> & { guides: SnapGuide[] } {
  const [xMm, heightMm] = [Math.min(wall.lengthMm, Math.max(0, xAt)), Math.min(wall.heightMm, Math.max(0, heightAt))];
  const round = snapToWall(wall, xMm, heightMm, unit);
  // Heights go up and boxes go down, so a height is below nothing.
  const box = (x: number, h: number, s = { w: 0, h: 0 }) => ({ x: x - s.w / 2, y: -h - s.h / 2, w: s.w, h: s.h });
  const others = (placed({ alongWallMm: round.alongWallMm }) ?? wall).devices.filter((d) => unitKey(d.id, d.unit) !== key && d.height !== "none").map((d) => box(d.xMm, d.heightMm, d.size));
  const { dx, dy, guides } = lineUp(box(xMm, heightMm, size), [...others, { x: 0, y: -wall.heightMm, w: wall.lengthMm, h: wall.heightMm }], near, ways);
  const on = (axis: "x" | "y") => guides.some((g) => g.axis === axis);
  const [x, h] = [Math.round(xMm + dx), Math.round(heightMm - dy)];
  const fits = { x: x >= 0 && x <= wall.lengthMm, y: h >= 0 && h <= wall.heightMm };
  return { alongWallMm: fits.x && on("x") ? x : round.alongWallMm, heightAffMm: fits.y && on("y") ? h : round.heightAffMm, guides: guides.filter((g) => fits[g.axis]) };
}

const keyOf = (g: SVGGElement) => unitKey(g.dataset.id ?? "", Number(g.dataset.unit ?? 1));

export function useWallPlacing({
  content,
  canEdit,
  onMove,
  onPlace,
  onPickSheet,
}: {
  /** The package as it is drawn. */
  content: PackageContent | null;
  canEdit: boolean;
  onMove: (optionId: string, next: RoomDesign) => void;
  /** A move that changes the room's floor plan too. */
  onPlace: (part: PackagePart, next: Placing) => void;
  onPickSheet: (part: string) => void;
}) {
  const [device, setDevice] = useState<PickedOnWall | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const heard = useRef<Document | null>(null);
  const dragging = useRef<Drag | null>(null);
  const hang = useRef<Hang | null>(null);
  const taps = useSnapTaps();
  /** The tag that follows the pointer from the list until it is over a wall. */
  const [carried, setCarried] = useState<{ ref: string; icon: DeviceIconKind; x: number; y: number } | null>(null);

  const partOf = useCallback(
    (id: string) => {
      const part = content?.doc.parts.find((p) => p.id === id && p.kind === "elevations");
      const design = part && content?.flowmaps[part.optionId]?.design;
      if (!content || !part || !design) return null;
      const floor = content.walls ? floorOf(content, part.optionId) : undefined;
      const onPlan = floor ? planWalls(floor.plan, design).map(({ key, side, label }, i, all): WallChoice => ({ key, side, label, on: all[i]! })) : [];
      const choices: WallChoice[] = [...onPlan, ...WALL_SIDES.filter((w) => !onPlan.some((x) => x.side === w.id && !x.on!.room)).map((w) => ({ key: w.id, side: w.id, label: w.label }))];
      return { part, design, floor, choices, ...packageElevations(design, content, part.optionId) };
    },
    [content],
  );
  type Room = NonNullable<ReturnType<typeof partOf>>;
  /** The room with a device moved on a wall, or put on it. */
  const moved = (now: Room, wall: Pick<WallChoice, "on">, key: string, to: WallMove, design = now.design): Moved =>
    wall.on && now.floor ? placeOnWall({ plan: now.floor.plan, design }, wall.on, key, to, designLookup(design), content?.deviceTypes) : { design: moveOnWall(design, key, to) };
  /** `held`: what stands on the floor stays on the sheet it is dragged on, also when it comes nearer to another wall. */
  const wallsOf = (now: Room, next: Moved, held?: { key: string; wall: string }): WallElevation[] => (content ? packageWalls(next.design, content, now.part.optionId, next.plan, held) : []);
  const commit = (now: Room, { design, plan }: Moved) => (plan && now.floor && plan !== now.floor.plan ? onPlace(now.floor.part, { plan, design }) : onMove(now.part.optionId, design));
  const pagesOf = (part: string) => [...(frame.current?.contentDocument?.querySelectorAll<HTMLElement>(".page") ?? [])].filter((p) => p.dataset.block === part);
  const svgOf = (d: Pick<Drag, "part" | "page">) => pagesOf(d.part)[d.page]?.querySelector<SVGSVGElement>(".fig > svg") ?? null;

  const mark = useCallback(() => {
    for (const g of frame.current?.contentDocument?.querySelectorAll<SVGGElement>(".el-device") ?? []) {
      const page = g.closest<HTMLElement>(".page");
      g.classList.toggle("on", !!picked.current && picked.current.key === keyOf(g) && picked.current.part === page?.dataset.block);
    }
  }, []);
  const picked = useRef(device);
  picked.current = device;
  useEffect(mark, [mark, device]);

  /** Draw one wall's sheet as it would be in another design, or as it is. The sheet doesn't shift or change scale meanwhile. */
  const draw = (d: Pick<Drag, "part" | "page"> & Partial<Pick<Drag, "key">>, next?: Moved) => {
    const now = partOf(d.part);
    const wall = now?.walls[d.page];
    const svg = svgOf(d);
    if (!now || !wall || !svg || !content) return;
    const { opts } = elevationLayout(wall, content.doc.unit, { paper: content.doc.paper });
    const shown = next ? wallsOf(now, next, d.key ? { key: d.key, wall: wall.key } : undefined).find((w) => w.key === wall.key) : wall;
    if (!shown) return;
    const drawn = new DOMParser().parseFromString(elevationSvg(shown, { ...opts, frame: elevationFrame(wall, opts), dims: now.part.dims }), "image/svg+xml").documentElement;
    // Only what is inside is replaced: the drawing itself holds the pointer.
    svg.replaceChildren(...[...drawn.childNodes].map((n) => svg.ownerDocument.importNode(n, true)));
    mark();
  };
  /** Draw what a device lines up with, over its sheet. */
  const showGuides = (d: Pick<Drag, "part" | "page">, guides: SnapGuide[]) => {
    taps.hold(snapKeys(guides));
    const wall = partOf(d.part)?.walls[d.page];
    const svg = svgOf(d);
    if (!wall || !svg || !content || !guides.length) return;
    const f = elevationFrame(wall, elevationLayout(wall, content.doc.unit, { paper: content.doc.paper }).opts);
    const zoom = Number(svg.ownerDocument.documentElement.style.zoom) || 1;
    const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("transform", `translate(${f.x} ${f.floor}) scale(${f.scale})`);
    g.innerHTML = guideLines(guides, 1 / (PX_PER_MM * zoom * f.scale));
    svg.append(g);
  };
  const end = (drop: boolean) => {
    taps.reset();
    const d = dragging.current;
    dragging.current = null;
    const now = d?.to && partOf(d.part);
    if (!d || !now) return;
    const wall = now.walls[d.page];
    if (drop && wall && d.to && Object.keys(d.to).length) commit(now, moved(now, wall, d.key, d.to));
    else draw(d);
  };

  // ── From the list ───────────────────────────────────────────────────────
  /** The device on a wall, at a spot on it or wherever it falls. */
  const hung = (now: Room, id: string, wall: Pick<WallChoice, "side" | "on">, at: WallMove = {}) => moved(now, wall, unitKey(id, 1), at, setObjectSurface(now.design, id, wall.side, designLookup(now.design)));
  /** The wall sheet under a point of the frame's window, with the device there. */
  const over = (h: Hang, x: number, y: number, free: boolean): Hang["over"] => {
    const now = partOf(h.part);
    if (!now || !content) return undefined;
    const { paper, unit } = content.doc;
    for (const [page, sheet] of pagesOf(h.part).entries()) {
      const wall = now.walls[page];
      const svg = sheet.querySelector<SVGSVGElement>(".fig > svg");
      if (!wall || !svg) continue;
      // Browsers differ on whether what is in a zoomed page measures itself before or after the zoom; the pointer is always after.
      const zoom = Number(sheet.ownerDocument.documentElement.style.zoom) || 1;
      const k = (SHEET_SIZES[paper].widthMm * PX_PER_MM * zoom) / sheet.getBoundingClientRect().width;
      const r = svg.getBoundingClientRect();
      const [left, top] = [r.left * k, r.top * k];
      if (x < left || y < top || x > left + r.width * k || y > top + r.height * k) continue;
      const frame = elevationFrame(wall, elevationLayout(wall, unit, { paper }).opts);
      const px = PX_PER_MM * zoom;
      const [xMm, heightMm] = [((x - left) / px - frame.x) / frame.scale, (frame.floor - (y - top) / px) / frame.scale];
      const usual = wallsOf(now, hung(now, h.id, wall)).flatMap((w) => w.devices).find((d) => d.id === h.id);
      const keep = usual && usual.height !== "none" && Math.abs(usual.heightMm - heightMm) * frame.scale * px <= USUAL_PX;
      const near = free ? -1 : SNAP_PX / (frame.scale * px);
      const { guides, ...to } = alignedOnWall(wall, unitKey(h.id, 1), usual?.size, xMm, keep ? usual.heightMm : heightMm, unit, near, { x: true, y: !keep }, (at) => wallsOf(now, hung(now, h.id, wall, at)).find((w) => w.key === wall.key));
      return { page, next: hung(now, h.id, wall, keep ? { alongWallMm: to.alongWallMm } : to), guides };
    }
    return undefined;
  };
  const endHang = (drop: boolean) => {
    const h = hang.current;
    hang.current = null;
    taps.reset();
    setCarried(null);
    const now = h?.over && partOf(h.part);
    if (!h?.over || !now) return;
    if (!drop) return draw({ part: h.part, page: h.over.page });
    commit(now, h.over.next);
    setDevice({ part: h.part, key: unitKey(h.id, 1) });
  };
  /** One of several walls on its side is only told by a place on it, so a device starts halfway along. */
  const middle = ({ on }: WallChoice): WallMove => (on && !on.whole ? { alongWallMm: Math.round(on.lengthMm / 2) } : {});
  const skipClick = useRef(false);
  /** Put a device that isn't on a wall yet on one. */
  const putOn = (part: string, id: string, wallKey?: string) => {
    const now = partOf(part);
    const wall = now && (now.choices.find((w) => w.key === wallKey) ?? now.choices[0]);
    if (!wall) return;
    commit(now, hung(now, id, wall, middle(wall)));
    setDevice({ part, key: unitKey(id, 1) });
  };
  /** For an item in the list: drag it onto a wall's sheet, or press it to put it on the first wall. */
  const fromList = (part: string, item: { id: string; ref: string; icon: DeviceIconKind }) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      skipClick.current = false;
      hang.current = { part, id: item.id, from: { x: e.clientX, y: e.clientY }, moved: false };
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const h = hang.current;
      if (!h || (!h.moved && Math.hypot(e.clientX - h.from.x, e.clientY - h.from.y) < HOLD_PX)) return;
      h.moved = true;
      // The click that follows a drag is not a press, also when Esc called it off.
      skipClick.current = true;
      const box = frame.current?.getBoundingClientRect();
      const inside = !!box && e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
      const was = h.over?.page;
      h.over = inside ? over(h, e.clientX - box.left, e.clientY - box.top, e.metaKey || e.ctrlKey) : undefined;
      if (was !== undefined && was !== h.over?.page) draw({ part, page: was });
      if (h.over) {
        draw({ part, page: h.over.page }, h.over.next);
        showGuides({ part, page: h.over.page }, h.over.guides);
      }
      setCarried(h.over ? null : { ref: item.ref, icon: item.icon, x: e.clientX, y: e.clientY });
    },
    onPointerUp: () => hang.current?.moved && endHang(true),
    onPointerCancel: () => endHang(false),
    onClick: () => {
      if (skipClick.current) return void (skipClick.current = false);
      hang.current = null;
      putOn(part, item.id, partOf(part)?.walls[0]?.key ?? "front");
    },
  });

  /** Whether the key was for a device. */
  const onKey = (e: KeyboardEvent): boolean => {
    if (e.key === "Escape" && hang.current) {
      endHang(false);
      e.preventDefault();
      return true;
    }
    if (!device || (e.target as Element | null)?.closest?.("input, textarea, select, [role='dialog']")) return false;
    // Delete means nothing for a device on its wall, and must not take the whole sheet away while one is picked.
    if (e.key !== "Escape" && e.key !== "Delete" && e.key !== "Backspace") return false;
    if (e.key === "Escape") {
      if (dragging.current) end(false);
      else setDevice(null);
    }
    e.preventDefault();
    return true;
  };

  // The frame keeps its listeners while the sheets are drawn again, so they always call what is current.
  const act = useRef({ down: (_: PointerEvent) => {}, move: (_: PointerEvent) => {}, end, onKey });
  act.current = {
    down: (e) => {
      const g = (e.target as Element).closest<SVGGElement>(".el-device");
      const page = g?.closest<HTMLElement>(".page");
      const part = page?.dataset.block;
      if (!g || !page || !part || !canEdit || e.button !== 0) return setDevice(null);
      e.preventDefault();
      frame.current?.contentWindow?.focus();
      const at = { part, key: keyOf(g) };
      dragging.current = { ...at, page: pagesOf(part).indexOf(page), x: e.clientX, y: e.clientY };
      svgOf(dragging.current)?.setPointerCapture(e.pointerId);
      onPickSheet(part);
      setDevice(at);
    },
    move: (e) => {
      const d = dragging.current;
      const now = d && partOf(d.part);
      const wall = now?.walls[d!.page];
      const device = wall?.devices.find((x) => unitKey(x.id, x.unit) === d!.key);
      if (!d || !wall || !device || !content) return;
      let [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
      if (!d.to && Math.hypot(dx, dy) < HOLD_PX) return;
      if (e.shiftKey) Math.abs(dx) >= Math.abs(dy) ? (dy = 0) : (dx = 0);
      // What stands on the floor only goes sideways.
      const stands = device.awayMm !== undefined;
      if (stands) dy = 0;
      const { paper, unit } = content.doc;
      const { opts } = elevationLayout(wall, unit, { paper });
      const zoom = Number(frame.current?.contentDocument?.documentElement.style.zoom) || 1;
      const mmPerPx = 1 / (PX_PER_MM * zoom * elevationFrame(wall, opts).scale);
      const near = e.metaKey || e.ctrlKey ? -1 : SNAP_PX * mmPerPx;
      const at = alignedOnWall(wall, d.key, device.size, device.xMm + dx * mmPerPx, device.heightMm - dy * mmPerPx, unit, near, { x: Math.abs(dx) >= (device.xSet ? NUDGE_PX : HOLD_PX), y: !stands && Math.abs(dy) >= (device.height === "set" ? NUDGE_PX : HOLD_PX) }, (to) => (!device.xSet && Math.abs(dx) < HOLD_PX ? wall : wallsOf(now, moved(now, wall, d.key, to), { key: d.key, wall: wall.key }).find((w) => w.key === wall.key)));
      // What it wasn't moved in stays as it was, so a usual height isn't written down as a chosen one.
      const kept = (axis: "x" | "y", px: number) => Math.abs(px) < HOLD_PX && !at.guides.some((g) => g.axis === axis);
      d.to = { ...(kept("x", dx) ? {} : { alongWallMm: at.alongWallMm }), ...(kept("y", dy) ? {} : { heightAffMm: at.heightAffMm }) };
      draw(d, moved(now, wall, d.key, d.to));
      showGuides(d, at.guides);
    },
    end,
    onKey,
  };
  const onDraw = useCallback(
    (el: HTMLIFrameElement) => {
      const d = el.contentDocument;
      if (d && heard.current !== d) {
        frame.current = el;
        heard.current = d;
        // While the drawing holds the pointer, the clicks are the drawing's too, so what was pressed is remembered.
        let onDevice = false;
        d.addEventListener("pointerdown", (e) => {
          onDevice = !!(e.target as Element).closest(".el-device");
          act.current.down(e);
        });
        d.addEventListener("pointermove", (e) => act.current.move(e));
        d.addEventListener("pointerup", () => act.current.end(true));
        d.addEventListener("pointercancel", () => act.current.end(false));
        d.addEventListener("keydown", (e) => void act.current.onKey(e));
        // Two quick presses on a device are not a wish to open the flowmap.
        d.addEventListener("dblclick", (e) => onDevice && e.stopPropagation(), true);
      }
      mark();
    },
    [mark],
  );

  const now = useMemo(() => {
    const p = device && partOf(device.part);
    for (const wall of p?.walls ?? []) {
      const d = wall.devices.find((x) => unitKey(x.id, x.unit) === device!.key);
      if (p && d) return { ...p, wall, device: d };
    }
    return null;
  }, [device, partOf]);
  const move = (to: WallMove) => now && commit(now, moved(now, now.wall, device!.key, to));
  /** The picked device goes on another wall. */
  const toWall = (key: string) => {
    const wall = now?.choices.find((w) => w.key === key);
    if (!now || !wall || key === now.wall.key) return;
    // What stands on the floor goes against the middle of the other wall.
    if (now.device.awayMm !== undefined) return wall.on && commit(now, moved(now, wall, device!.key, { alongWallMm: Math.round(wall.on.lengthMm / 2) }));
    const { id, unit } = unitOf(device!.key);
    if (unit === 1) return commit(now, hung(now, id, wall, middle(wall)));
    // Without a distance it would go back in with the others, so it starts halfway along the other wall.
    const alongWallMm = Math.round((wall.on?.lengthMm ?? now.walls.find((w) => w.key === key)?.lengthMm ?? ASSUMED_WALL_MM) / 2);
    if (wall.on) return commit(now, moved(now, wall, device!.key, { alongWallMm }));
    commit(now, { design: { ...now.design, objects: now.design.objects.map((o) => (o.id === id ? withUnitPlace(o, unit, { wall: wall.side, alongWallMm }) : o)) } });
  };
  return { picked: now, setDevice, move, toWall, putOn, fromList, carried, partOf, onKey, onDraw };
}
