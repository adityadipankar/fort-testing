import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { moveOnWall, snapToWall, unitKey, type PackageContent, type RoomDesign, type WallMove } from "@signal/core";
import { elevationFrame, elevationLayout, elevationSvg, packageWalls } from "@signal/report";
import { PX_PER_MM } from "../ui/PageView";

/*
 * Moving devices on the wall elevation sheets, the same way as on a floor plan
 * (Aditya, 2026-12-24): sideways along the wall, which moves them on the floor
 * plan too, and up or down to change their height. The sheet's measurements
 * follow while dragging. The styles are the floor plan's, in PLACING_CSS.
 */

/** A press that moves less than this is a click, and closer than this a drag keeps the height or distance it started from. */
const HOLD_PX = 6;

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

  const partOf = useCallback(
    (id: string) => {
      const part = content?.doc.parts.find((p) => p.id === id && p.kind === "elevations");
      const design = part && content?.flowmaps[part.optionId]?.design;
      return content && part && design ? { part, design, walls: packageWalls(design, content) } : null;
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

  /** Draw one wall's sheet with a device somewhere else on it, or as it is. The sheet doesn't shift or change scale meanwhile. */
  const draw = (d: Drag, to: WallMove | undefined) => {
    const now = partOf(d.part);
    const wall = now?.walls[d.page];
    const svg = svgOf(d);
    if (!now || !wall || !svg || !content) return;
    const { opts } = elevationLayout(wall, content.doc.unit, { paper: content.doc.paper });
    const shown = to ? packageWalls(moveOnWall(now.design, d.key, to), content).find((w) => w.side === wall.side) : wall;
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
    else draw(d, undefined);
  };

  /** Whether the key was for a device. */
  const onKey = (e: KeyboardEvent): boolean => {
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
      draw(d, d.to);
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
        // Two quick presses on a device are not a wish to open the elevations page.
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
  return { picked: now, setDevice, move, onKey, onDraw };
}
