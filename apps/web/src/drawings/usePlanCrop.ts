import { useCallback, useEffect, useRef, useState } from "react";
import type { FloorPlan, PackagePart, Placing } from "@signal/core";
import { planFrame, planOutline } from "@signal/report";
import { palette } from "@signal/tokens";
import { CORNER_HANDLE_R, ROTATE_HANDLE_R } from "../ui/selectionStyle";
import { CROP_SIDES, handleAt, moveCrop, pullCrop, type Crop, type CropSide } from "./crop";
import type { usePlanPlacing } from "./usePlanPlacing";

/*
 * A floor plan's drawing on its own sheet (Aditya, 2026-12-24). It is locked
 * once added, so moving devices never moves it. Unlocked, a press on it shows
 * the whole page with a frame round what the sheet keeps, to pull or move.
 */

/** How near a handle or a side counts as on it. */
const NEAR_PX = 12;
const AZURE = palette.azure[600];

export const CROP_CSS =
  `.fp-lock{cursor:pointer;}.fp-lock circle{fill:${palette.print.paper};stroke:${AZURE};}.fp-lock path,.fp-lock rect{fill:none;stroke:${AZURE};stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;}` +
  `.fp-open{fill:none;stroke:${AZURE};stroke-dasharray:6 4;pointer-events:none;}.unlocked image{cursor:pointer;}` +
  `.fp-crop-hit{fill:transparent;}.fp-crop-frame{fill:transparent;stroke:${AZURE};stroke-width:2;cursor:move;}.fp-crop-knob{fill:${palette.print.paper};stroke:${AZURE};stroke-width:2;}` +
  `[data-side=n],[data-side=s]{cursor:ns-resize;}[data-side=e],[data-side=w]{cursor:ew-resize;}[data-side=nw],[data-side=se]{cursor:nwse-resize;}[data-side=ne],[data-side=sw]{cursor:nesw-resize;}`;

interface Pull {
  side: CropSide | "move";
  x: number;
  y: number;
  was: Crop;
  /** Plan units to one pixel. */
  per: number;
}

export function usePlanCrop({
  placing,
  selected,
  canEdit,
  onPlace,
  onLock,
}: {
  placing: ReturnType<typeof usePlanPlacing>;
  /** The part whose sheet is picked. */
  selected: string | undefined;
  canEdit: boolean;
  onPlace: (part: PackagePart, next: Placing) => void;
  onLock: (part: string, locked: boolean) => void;
}) {
  const [cropping, setCropping] = useState<{ part: string; crop: Crop } | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const heard = useRef<Document | null>(null);
  const pull = useRef<Pull | null>(null);
  const { sheetOf, svgOf, drawingBox, setDevice } = placing;

  /** The whole page as it is laid out on the sheet while cropping. */
  const whole = (s: NonNullable<ReturnType<typeof sheetOf>>) => {
    const plan: FloorPlan = { ...s.plan, crop: { x: 0, y: 0, width: s.plan.width, height: s.plan.height } };
    return { plan, at: planFrame(plan, s.space, s.unit) };
  };

  const start = (part: string) => {
    const s = canEdit ? sheetOf(part) : null;
    if (!s?.plan.unlocked) return;
    setDevice(null);
    setCropping({ part, crop: s.plan.crop });
  };
  const finish = (keep: boolean) => {
    pull.current = null;
    if (!cropping) return;
    setCropping(null);
    const s = sheetOf(cropping.part);
    if (keep && s && JSON.stringify(cropping.crop) !== JSON.stringify(s.plan.crop)) onPlace(s.part, { plan: { ...s.plan, crop: cropping.crop }, design: s.design });
  };
  const wholePage = () => {
    const s = cropping && sheetOf(cropping.part);
    if (s) setCropping({ part: s.part.id, crop: whole(s).plan.crop });
  };

  // ── Drawn over the sheet, never part of it ──────────────────────────────
  const paint = useRef(() => {});
  paint.current = () => {
    const d = frame.current?.contentDocument;
    d?.querySelectorAll(".fp-tools").forEach((g) => g.remove());
    d?.querySelectorAll(".page.unlocked").forEach((p) => p.classList.remove("unlocked"));
    const s = canEdit && selected ? sheetOf(selected) : null;
    const svg = s && svgOf(s.part.id);
    const b = s && drawingBox(s);
    if (!s || !svg || !b) return;
    const px = 1 / b.px;
    let html: string;
    if (cropping?.part === s.part.id) {
      const { plan, at } = whole(s);
      const c = cropping.crop;
      const kept = { x: at.x + c.x * at.perUnit, y: at.y + c.y * at.perUnit, width: c.width * at.perUnit, height: c.height * at.perUnit };
      const image = svg.querySelector("image")?.cloneNode() as SVGImageElement | undefined;
      for (const [k, v] of Object.entries({ x: at.x, y: at.y, width: at.width, height: at.height })) image?.setAttribute(k, String(v));
      const f: Crop = { x: kept.x * b.px, y: kept.y * b.px, width: kept.width * b.px, height: kept.height * b.px };
      const box = (x: number, y: number, w: number, h: number, cls: string) => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
      html =
        `<rect width="${s.space.width}" height="${s.space.height}" fill="${palette.print.paper}"/>${image?.outerHTML ?? ""}` +
        `<g pointer-events="none">${(s.devices?.placed ?? []).map((x) => planOutline(plan, at, x.size, x)).join("")}` +
        `<path fill="${palette.print.paper}" fill-opacity="0.5" fill-rule="evenodd" d="M0 0H${s.space.width}V${s.space.height}H0zM${kept.x} ${kept.y}h${kept.width}v${kept.height}h${-kept.width}z"/></g>` +
        `<g transform="scale(${px})">${box(f.x, f.y, f.width, f.height, "fp-crop-frame")}${CROP_SIDES.map((side) => {
          const p = handleAt(side, f);
          const corner = side.length === 2;
          const flat = side === "n" || side === "s";
          const [w, h] = corner ? [2 * NEAR_PX, 2 * NEAR_PX] : flat ? [f.width, NEAR_PX] : [NEAR_PX, f.height];
          return `<g data-side="${side}">${box(p.x - w / 2, p.y - h / 2, w, h, "fp-crop-hit")}${corner ? `<circle class="fp-crop-knob" cx="${p.x}" cy="${p.y}" r="${CORNER_HANDLE_R}"/>` : ""}</g>`;
        }).join("")}</g>`;
    } else {
      const f = s.frame;
      const open = !!s.plan.unlocked;
      svg.closest(".page")?.classList.toggle("unlocked", open);
      // Beside the drawing's top corner, or in it where the drawing fills the sheet.
      const r = ROTATE_HANDLE_R;
      const x = Math.min((f.x + f.width) * b.px + r + 8, s.space.width * b.px - r - 1);
      const y = Math.max(f.y * b.px + r, r + 1);
      html =
        `<g transform="scale(${px})">${open ? `<rect class="fp-open" x="${f.x * b.px}" y="${f.y * b.px}" width="${f.width * b.px}" height="${f.height * b.px}"/>` : ""}` +
        `<g class="fp-lock"><title>${open ? "Lock the floor plan" : "Unlock the floor plan to crop it"}</title><circle cx="${x}" cy="${y}" r="${r}"/>` +
        `<rect x="${x - 5}" y="${y - 1}" width="10" height="7" rx="1"/><path d="M${open ? x + 2 : x - 3},${y - 1} v-2.5 a3,3 0 0 1 6,0${open ? "" : " v2.5"}"/></g></g>`;
    }
    const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "fp-tools");
    g.innerHTML = html;
    // Under the device's turn handle, which it may meet.
    svg.insertBefore(g, cropping ? null : svg.querySelector(".fp-turn"));
  };
  useEffect(() => paint.current());

  // Going to another sheet keeps the crop as it is.
  useEffect(() => {
    if (cropping && cropping.part !== selected) finish(true);
  });

  const onKey = (e: KeyboardEvent): boolean => {
    if (!cropping || (e.target as Element | null)?.closest?.("input, textarea, select, button, [role='dialog']")) return false;
    if (e.key === "Escape") finish(false);
    else if (e.key === "Enter") finish(true);
    // Delete would take the whole sheet away.
    else if (e.key !== "Delete" && e.key !== "Backspace") return false;
    e.preventDefault();
    return true;
  };

  /** The press just ended a crop, so its click doesn't start another. */
  const ended = useRef(false);
  const act = useRef({ down: (_: PointerEvent) => {}, move: (_: PointerEvent) => {}, up: () => {}, click: (_: MouseEvent) => {}, onKey });
  act.current = {
    down: (e) => {
      ended.current = false;
      if (!cropping || e.button !== 0) return;
      const t = e.target as Element;
      const side = t.closest<SVGGElement>("[data-side]")?.dataset.side as CropSide | undefined;
      const s = sheetOf(cropping.part);
      const b = s && drawingBox(s);
      if (!s || !b || (!side && !t.closest(".fp-crop-frame"))) {
        ended.current = true;
        return finish(true);
      }
      e.preventDefault();
      frame.current?.contentWindow?.focus();
      svgOf(s.part.id)?.setPointerCapture(e.pointerId);
      pull.current = { side: side ?? "move", x: e.clientX, y: e.clientY, was: cropping.crop, per: 1 / (b.px * whole(s).at.perUnit) };
    },
    move: (e) => {
      const p = pull.current;
      const s = p && cropping && sheetOf(cropping.part);
      if (!p || !s) return;
      const [dx, dy] = [(e.clientX - p.x) * p.per, (e.clientY - p.y) * p.per];
      setCropping({ part: s.part.id, crop: p.side === "move" ? moveCrop(p.was, dx, dy, s.plan) : pullCrop(p.was, p.side, dx, dy, s.plan) });
    },
    up: () => void (pull.current = null),
    click: (e) => {
      const t = e.target as Element;
      const part = t.closest<HTMLElement>(".page")?.dataset.block;
      if (!part || ended.current || cropping || !canEdit) return;
      if (t.closest(".fp-lock")) onLock(part, !!sheetOf(part)?.plan.unlocked);
      else if (t.closest("image")) start(part);
    },
    onKey,
  };
  const onDraw = useCallback((el: HTMLIFrameElement) => {
    const d = el.contentDocument;
    if (d && heard.current !== d) {
      frame.current = el;
      heard.current = d;
      d.addEventListener("pointerdown", (e) => act.current.down(e));
      d.addEventListener("pointermove", (e) => act.current.move(e));
      d.addEventListener("pointerup", () => act.current.up());
      d.addEventListener("pointercancel", () => act.current.up());
      // Ahead of the click that picks the sheet, which draws the tools again.
      d.addEventListener("click", (e) => act.current.click(e), true);
      d.addEventListener("keydown", (e) => void act.current.onKey(e));
      // The handles keep their size on screen when the sheets are drawn bigger or smaller.
      d.defaultView?.addEventListener("resize", () => setTimeout(() => paint.current(), 60));
      // On a floor plan two quick presses are two presses.
      d.addEventListener("dblclick", (e) => (e.target as Element).closest(".fp-tools, image") && e.stopPropagation(), true);
    }
    paint.current();
  }, []);

  return { cropping, start, finish, wholePage, onKey, onDraw };
}
