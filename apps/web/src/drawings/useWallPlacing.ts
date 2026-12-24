import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ASSUMED_WALL_MM, designLookup, moveOnWall, setObjectSurface, SHEET_SIZES, snapToWall, unitKey, unitOf, withUnitPlace, type DeviceIconKind, type PackageContent, type RoomDesign, type WallMove, type WallSide } from "@signal/core";
import { elevationFrame, elevationLayout, elevationSvg, packageElevations, packageWalls } from "@signal/report";
import { PX_PER_MM } from "../ui/PageView";

/*
 * Moving devices on the wall elevation sheets, the same way as on a floor plan
 * (Aditya, 2026-12-24): sideways along the wall, which moves them on the floor
 * plan too, and up or down to change their height. The sheet's measurements
 * follow while dragging. The styles are the floor plan's, in PLACING_CSS.
 */

/** A press that moves less than this is a click, and closer than this a drag keeps the height or distance it started from. */
const HOLD_PX = 6;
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
  /** The sheet it is over, and the flowmap with it there. */
  over?: { page: number; design: RoomDesign };
}

const keyOf = (g: SVGGElement) => unitKey(g.dataset.id ?? "", Number(g.dataset.unit ?? 1));

export function useWallPlacing({
  content,
  canEdit,
  onMove,
  onPickSheet,
}: {
  /** The package as it is drawn. */
  content: PackageContent | null;
  canEdit: boolean;
  onMove: (optionId: string, next: RoomDesign) => void;
  onPickSheet: (part: string) => void;
}) {
  const [device, setDevice] = useState<PickedOnWall | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const heard = useRef<Document | null>(null);
  const dragging = useRef<Drag | null>(null);
  const hang = useRef<Hang | null>(null);
  /** The tag that follows the pointer from the list until it is over a wall. */
  const [carried, setCarried] = useState<{ ref: string; icon: DeviceIconKind; x: number; y: number } | null>(null);

  const partOf = useCallback(
    (id: string) => {
      const part = content?.doc.parts.find((p) => p.id === id && p.kind === "elevations");
      const design = part && content?.flowmaps[part.optionId]?.design;
      return content && part && design ? { part, design, ...packageElevations(design, content) } : null;
    },
    [content],
  );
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
  const draw = (d: Pick<Drag, "part" | "page">, design?: RoomDesign) => {
    const now = partOf(d.part);
    const wall = now?.walls[d.page];
    const svg = svgOf(d);
    if (!now || !wall || !svg || !content) return;
    const { opts } = elevationLayout(wall, content.doc.unit, { paper: content.doc.paper });
    const shown = design ? packageWalls(design, content).find((w) => w.side === wall.side) : wall;
    if (!shown) return;
    const next = new DOMParser().parseFromString(elevationSvg(shown, { ...opts, frame: elevationFrame(wall, opts) }), "image/svg+xml").documentElement;
    // Only what is inside is replaced: the drawing itself holds the pointer.
    svg.replaceChildren(...[...next.childNodes].map((n) => svg.ownerDocument.importNode(n, true)));
    mark();
  };
  const end = (drop: boolean) => {
    const d = dragging.current;
    dragging.current = null;
    const now = d?.to && partOf(d.part);
    if (!d || !now) return;
    if (drop && d.to && Object.keys(d.to).length) onMove(now.part.optionId, moveOnWall(now.design, d.key, d.to));
    else draw(d);
  };

  // ── From the list ───────────────────────────────────────────────────────
  /** The device on a wall, at a spot on it or wherever it falls. */
  const hung = (design: RoomDesign, id: string, side: WallSide, at: WallMove = {}) => moveOnWall(setObjectSurface(design, id, side, designLookup(design)), unitKey(id, 1), at);
  /** The wall sheet under a point of the frame's window, with the device there. */
  const over = (h: Hang, x: number, y: number): Hang["over"] => {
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
      const to = snapToWall(wall, ((x - left) / px - frame.x) / frame.scale, (frame.floor - (y - top) / px) / frame.scale, unit);
      const usual = packageWalls(hung(now.design, h.id, wall.side), content).find((w) => w.side === wall.side)?.devices.find((d) => d.id === h.id);
      const keep = usual && usual.height !== "none" && Math.abs(usual.heightMm - to.heightAffMm) * frame.scale * px <= USUAL_PX;
      return { page, design: hung(now.design, h.id, wall.side, keep ? { alongWallMm: to.alongWallMm } : to) };
    }
    return undefined;
  };
  const endHang = (drop: boolean) => {
    const h = hang.current;
    hang.current = null;
    setCarried(null);
    const now = h?.over && partOf(h.part);
    if (!h?.over || !now) return;
    if (!drop) return draw({ part: h.part, page: h.over.page });
    onMove(now.part.optionId, h.over.design);
    setDevice({ part: h.part, key: unitKey(h.id, 1) });
  };
  const skipClick = useRef(false);
  /** Put a device that isn't on a wall yet on one. */
  const putOn = (part: string, id: string, side: WallSide) => {
    const now = partOf(part);
    if (!now) return;
    onMove(now.part.optionId, hung(now.design, id, side));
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
      h.over = inside ? over(h, e.clientX - box.left, e.clientY - box.top) : undefined;
      if (was !== undefined && was !== h.over?.page) draw({ part, page: was });
      if (h.over) draw({ part, page: h.over.page }, h.over.design);
      setCarried(h.over ? null : { ref: item.ref, icon: item.icon, x: e.clientX, y: e.clientY });
    },
    onPointerUp: () => hang.current?.moved && endHang(true),
    onPointerCancel: () => endHang(false),
    onClick: () => {
      if (skipClick.current) return void (skipClick.current = false);
      hang.current = null;
      putOn(part, item.id, partOf(part)?.walls[0]?.side ?? "front");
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
      const { paper, unit } = content.doc;
      const { opts } = elevationLayout(wall, unit, { paper });
      const zoom = Number(frame.current?.contentDocument?.documentElement.style.zoom) || 1;
      const mmPerPx = 1 / (PX_PER_MM * zoom * elevationFrame(wall, opts).scale);
      const at = snapToWall(wall, device.xMm + dx * mmPerPx, device.heightMm - dy * mmPerPx, unit);
      // What it wasn't moved in stays as it was, so a usual height isn't written down as a chosen one.
      d.to = { ...(Math.abs(dx) < HOLD_PX ? {} : { alongWallMm: at.alongWallMm }), ...(Math.abs(dy) < HOLD_PX ? {} : { heightAffMm: at.heightAffMm }) };
      draw(d, moveOnWall(now.design, d.key, d.to));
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
  const move = (to: WallMove) => now && onMove(now.part.optionId, moveOnWall(now.design, device!.key, to));
  /** The picked device goes on another wall. */
  const toWall = (side: WallSide) => {
    if (!now || side === now.wall.side) return;
    const { id, unit } = unitOf(device!.key);
    if (unit === 1) return onMove(now.part.optionId, setObjectSurface(now.design, id, side, designLookup(now.design)));
    // Without a distance it would go back in with the others, so it starts halfway along the other wall.
    const alongWallMm = Math.round((now.walls.find((w) => w.side === side)?.lengthMm ?? ASSUMED_WALL_MM) / 2);
    onMove(now.part.optionId, { ...now.design, objects: now.design.objects.map((o) => (o.id === id ? withUnitPlace(o, unit, { wall: side, alongWallMm }) : o)) });
  };
  return { picked: now, setDevice, move, toWall, putOn, fromList, carried, partOf, onKey, onDraw };
}
