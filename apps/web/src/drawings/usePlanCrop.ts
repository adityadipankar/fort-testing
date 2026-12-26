import { useCallback, useEffect, useRef, useState } from "react";
import { type FloorPlan, type PackagePart, type Placing } from "@signal/core";
import { drawsRoom, frameBox, isClean, outerCorners, paperToPlan, planOnSheet, planOutline, planPart, planRoom, planToPaper, turnedWith, turnOf, type PlanFrame } from "@signal/report";
import { palette } from "@signal/tokens";
import { CORNER_HANDLE_R, ROTATE_HANDLE_R } from "../ui/selectionStyle";
import { toast } from "../ui/Toast";
import { barButtons, cleansUp, type PlanBarAt } from "./PlanBar";
import { CORNERS, resizeCursor, TURN_PX } from "./planDrag";
import { rotateCursor } from "../ui/rotateCursor";
import { CROP_SIDES, handleAt, leastView, moveCrop, pullCrop, viewOf, type Crop, type CropSide, type CropView } from "./crop";
import type { usePlanPlacing } from "./usePlanPlacing";

/*
 * A floor plan's drawing on its own sheet (Aditya, 2026-12-24). It is locked
 * once added, so moving devices never moves it. Unlocked, a drag moves it
 * (usePlanMove.ts), and two presses put a frame round what the sheet keeps, to
 * pull, or to slide the drawing in. Its lock and handles only show while the
 * drawing itself is picked: a press anywhere else, or Esc, lets go of it
 * (Aditya, 2026-12-25). It is cropped where it is, at the size it has
 * there; only a picture that just landed fills the sheet. Pulled past the
 * edge, it zooms out.
 */

/** How near a handle or a side counts as on it. */
const NEAR_PX = 12;
const AZURE = palette.azure[600];

export const CROP_CSS =
  `.fp-lock{cursor:pointer;}.fp-lock circle{fill:${palette.print.paper};stroke:${AZURE};}.fp-lock path,.fp-lock rect{fill:none;stroke:${AZURE};stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;}` +
  `.fp-open{fill:none;stroke:${AZURE};stroke-dasharray:6 4;pointer-events:none;}` +
  `.fp-spin{fill:none;pointer-events:all;}.spinning .fp-lock{display:none;}` +
  `.fp-crop-hit{fill:transparent;}.fp-crop-frame{fill:transparent;stroke:${AZURE};stroke-width:2;cursor:grab;}.fp-crop-frame:active{cursor:grabbing;}.fp-crop-knob{fill:${palette.print.paper};stroke:${AZURE};stroke-width:2;}` +
  `.fp-hover{fill:none;stroke:${AZURE};stroke-width:1.5;vector-effect:non-scaling-stroke;pointer-events:none;}` +
  `[data-side=n],[data-side=s]{cursor:ns-resize;}[data-side=e],[data-side=w]{cursor:ew-resize;}[data-side=nw],[data-side=se]{cursor:nwse-resize;}[data-side=ne],[data-side=sw]{cursor:nesw-resize;}`;

interface Pull {
  /** "slide": the drawing moves under the frame, which stays where it is. */
  side: CropSide | "slide";
  /** The pointer now, in its window's pixels. */
  x: number;
  y: number;
  was: Crop;
  /** Where the pointer was when it was taken hold of. */
  began: { x: number; y: number };
  /** Where on the page it was taken hold of. */
  from: { x: number; y: number };
}
interface Cropping {
  part: string;
  crop: Crop;
  view: CropView;
  /** The view in which it is as big, and where, as it is on its sheet. It is shown so, and stays so (Aditya, 2026-12-26). None for one that just landed. */
  home?: CropView;
  /** Afterwards the kept part goes to the middle of the sheet at the size a room lands at: a picture just dropped (Aditya, 2026-12-25). */
  land?: boolean;
  /** On its way there: nothing to pull any more. */
  settling?: boolean;
}
/** Nearer to the edge of the drawing's space than this, a pull zooms out. */
const EDGE_PX = 24;
/** A handle right at that edge isn't pulled outwards until it has gone this far. */
const OUT_PX = 3;
/** How much smaller each time, and how often. */
const ZOOM_OUT = 0.97;
const TICK_MS = 30;
const SETTLE_MS = 160;
/** How long a cropped part takes to ease into its place on the sheet, so it doesn't look like a jump (Aditya, 2026-12-25). */
const LAND_MS = 300;
/** This near the middle of the sheet, of its size, a drawing is in the middle. */
const IN_MIDDLE = 0.02;

const sameView = (a: CropView, b: CropView) => a.x === b.x && a.y === b.y && a.perUnit === b.perUnit;

export function usePlanCrop({
  placing,
  selected,
  canEdit,
  onPlace,
  landedFrame,
  onLock,
  onRemove,
  onShape,
  onOpen,
  onPickSheet,
  messy,
  tracing,
  hovering,
}: {
  placing: ReturnType<typeof usePlanPlacing>;
  /** The part whose picture is being traced (Aditya, 2026-12-25): it is held still, with no handles, lock or toolbar of its own. */
  tracing: string | null;
  /** Whether a drawing under the pointer is to show its box, where a click would pick it: with Select in hand. */
  hovering: () => boolean;
  /** Whether anything is drawn inside a plan's room, by its key, once that is known. */
  messy: Record<string, boolean>;
  /** The part whose sheet is picked. */
  selected: string | undefined;
  canEdit: boolean;
  /** With `land`, the plan is to be laid out afresh in the middle of the sheet. */
  onPlace: (part: PackagePart, next: Placing, land?: boolean) => void;
  /** Where a plan would be laid out by landing it, so that the kept part can ease there first. */
  landedFrame?: (part: PackagePart, plan: FloorPlan) => PlanFrame | undefined;
  onLock: (part: string, locked: boolean) => void;
  /** Delete was pressed with the drawing picked: it goes, its sheet stays. */
  onRemove: (part: PackagePart) => void;
  /** Crop a plan that isn't cropped to a rectangle. */
  onShape: (part: PackagePart) => void;
  /** Double-clicked. False when it is cropped right here. */
  onOpen: (part: PackagePart) => boolean;
  onPickSheet: (id: string) => void;
}) {
  const [cropping, show] = useState<Cropping | null>(null);
  /** The same, for what runs between two renders. */
  const live = useRef(cropping);
  const setCropping = (c: Cropping | null) => {
    live.current = c;
    show(c);
  };
  /** The part whose drawing is picked, not only its sheet. */
  const [held, setHeld] = useState<string | null>(null);
  const hold = (part: string | null) => setHeld(part);
  /** The drawing under the pointer, whose box shows. */
  const hovered = useRef<string | null>(null);
  /** Where the toolbar above it goes, in pixels of the window the sheets are in. */
  const [bar, setBar] = useState<PlanBarAt | null>(null);
  const timer = useRef(0);
  const settling = useRef(0);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const heard = useRef<Document | null>(null);
  const pull = useRef<Pull | null>(null);
  /** The frame as it was before each time it was pulled, and after the ones taken back. */
  const [past, setPast] = useState<Crop[]>([]);
  const [future, setFuture] = useState<Crop[]>([]);
  const { sheetOf, svgOf, drawingBox, setDevice } = placing;

  type Sheet = NonNullable<ReturnType<typeof sheetOf>>;
  /** The whole page as it is laid out on the sheet while cropping. Most of it may be past the edges. */
  const whole = (s: Sheet, v: CropView) => {
    const plan: FloorPlan = { ...s.plan, clean: undefined, crop: { x: 0, y: 0, width: s.plan.width, height: s.plan.height } };
    const at: PlanFrame = { x: s.space.width / 2 - v.x * v.perUnit, y: s.space.height / 2 - v.y * v.perUnit, width: plan.width * v.perUnit, height: plan.height * v.perUnit, perUnit: v.perUnit, scaleLabel: "" };
    return { plan, at };
  };
  const stop = () => {
    clearInterval(timer.current);
    cancelAnimationFrame(settling.current);
  };
  useEffect(() => stop, []);
  /** Ease the view to `to`, then `then`. Quickly enough not to wait for and slowly enough to follow. */
  const glide = (to: CropView, ms: number, then?: () => void) => {
    stop();
    if (!live.current) return;
    const from = live.current.view;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setCropping({ ...live.current, view: to }), then?.();
    const began = performance.now();
    const step = () => {
      if (!live.current) return;
      const t = Math.min(1, (performance.now() - began) / ms);
      const e = 1 - (1 - t) ** 3;
      const mix = (a: number, b: number) => a + (b - a) * e;
      setCropping({ ...live.current, view: { x: mix(from.x, to.x), y: mix(from.y, to.y), perUnit: mix(from.perUnit, to.perUnit) } });
      if (t < 1) settling.current = requestAnimationFrame(step);
      else then?.();
    };
    step();
  };
  /** Whether all of the kept part is on the sheet in a view. */
  const inView = (crop: Crop, v: CropView, space: { width: number; height: number }) =>
    Math.abs(crop.x + crop.width / 2 - v.x) + crop.width / 2 <= space.width / 2 / v.perUnit && Math.abs(crop.y + crop.height / 2 - v.y) + crop.height / 2 <= space.height / 2 / v.perUnit;
  /** Once a pull ends: one that just landed fills the sheet again, any other goes back to its own size and place if that shows all of it. */
  const settle = () => {
    const c = live.current;
    const s = c && sheetOf(c.part);
    if (!s || !c) return;
    if (!c.home) return glide(viewOf(c.crop, s.space), SETTLE_MS);
    if (sameView(c.view, c.home)) return;
    if (inView(c.crop, c.home, s.space)) glide(c.home, SETTLE_MS);
    else if (!inView(c.crop, c.view, s.space)) glide(viewOf(c.crop, s.space), SETTLE_MS);
  };
  /** The view that shows the plan where its frame is on the sheet. */
  const viewAt = (s: Sheet, f: PlanFrame, crop: Crop): CropView => ({ perUnit: f.perUnit, x: (s.space.width / 2 - (f.x - crop.x * f.perUnit)) / f.perUnit, y: (s.space.height / 2 - (f.y - crop.y * f.perUnit)) / f.perUnit });

  const start = (part: string, land = false) => {
    const s = canEdit ? sheetOf(part) : null;
    // A traced plan has no page to crop: it is the room.
    if (!s?.plan.unlocked || isClean(s.plan)) return false;
    setDevice(null);
    hold(part);
    // An odd shape is changed corner by corner.
    if (s.plan.cropShape) return onShape(s.part), true;
    // It is cropped at the size and place it has on its sheet (Aditya, 2026-12-25); one just dropped fills the space.
    const home = land ? undefined : viewAt(s, s.frame, s.plan.crop);
    const view = home ?? viewOf(s.plan.crop, s.space);
    setPast([]);
    setFuture([]);
    setCropping({ part, crop: s.plan.crop, view, home, ...(land ? { land } : {}) });
    return true;
  };
  const finish = (keep: boolean) => {
    if (!cropping || cropping.settling) return;
    pull.current = null;
    stop();
    const s = sheetOf(cropping.part);
    if (!s) return setCropping(null);
    const changed = JSON.stringify(cropping.crop) !== JSON.stringify(s.plan.crop);
    const next: Placing = { plan: { ...s.plan, crop: cropping.crop }, design: s.design };
    // A picture that just landed and is kept whole stays at the size and place it was shown at; a cropped part is laid out in the middle of the sheet (Aditya, 2026-12-25).
    if (!(keep && changed)) {
      setCropping(null);
      return void (cropping.land && onPlace(s.part, { plan: s.plan, design: s.design }, false));
    }
    const { home, crop } = cropping;
    if (home) {
      const was = viewAt(s, s.frame, s.plan.crop);
      // Slid under its frame, the drawing is somewhere else on the sheet, and the frame is where it was.
      const slid = Math.hypot(home.x - was.x, home.y - was.y) * home.perUnit > 0.01;
      const size = { w: crop.width * home.perUnit, h: crop.height * home.perUnit };
      const mid = { x: s.frame.x + s.frame.width / 2, y: s.frame.y + s.frame.height / 2 };
      // Still in the middle of the sheet, where it was put when it was added, the kept part goes there too; moved from there by hand, it stays (Aditya, 2026-12-26).
      const middle = slid ? undefined : [s.space, s.fit].find((a) => Math.abs(mid.x - a.width / 2) <= a.width * IN_MIDDLE && Math.abs(mid.y - a.height / 2) <= a.height * IN_MIDDLE);
      const at = middle ? { x: (middle.width - size.w) / 2, y: (middle.height - size.h) / 2 } : { x: s.space.width / 2 + (crop.x - home.x) * home.perUnit, y: s.space.height / 2 + (crop.y - home.y) * home.perUnit };
      if (slid || middle) next.plan = planOnSheet(next.plan, s.kept, at, s.plan.mmPerUnit / home.perUnit);
      const to = viewAt(s, { ...s.frame, ...at }, crop);
      const done = () => (setCropping(null), onPlace(s.part, next));
      if (sameView(cropping.view, to)) return done();
      setCropping({ ...cropping, settling: true });
      return glide(to, LAND_MS, done);
    }
    // The kept part eases to where it lands, rather than jumping there (Aditya, 2026-12-25).
    const frame = cropping.land ? landedFrame?.(s.part, next.plan) : undefined;
    if (!frame) return setCropping(null), onPlace(s.part, next, cropping.land);
    setCropping({ ...cropping, settling: true });
    glide(viewAt(s, frame, cropping.crop), LAND_MS, () => (setCropping(null), onPlace(s.part, next, true)));
  };
  /** A step back or forward while cropping. */
  const travel = (back: boolean) => {
    const to = back ? past.at(-1) : future[0];
    if (!cropping || !to || pull.current) return;
    setPast(back ? past.slice(0, -1) : [...past, cropping.crop]);
    setFuture(back ? [cropping.crop, ...future] : future.slice(1));
    setCropping({ ...cropping, crop: to });
    settle();
  };
  const wholePage = () => {
    const s = cropping && sheetOf(cropping.part);
    if (!s || !cropping) return;
    setCropping({ ...cropping, crop: { x: 0, y: 0, width: s.plan.width, height: s.plan.height } });
    settle();
  };

  // ── The toolbar above it ────────────────────────────────────────────────
  const putBar = useRef(() => {});
  putBar.current = () => {
    const s = canEdit && held && held === selected && (!cropping || cropping.part === held) ? sheetOf(held) : null;
    const b = s && drawingBox(s);
    // Out of the way while the drawing is moved, resized or turned.
    const busy = s && svgOf(s.part.id)?.matches(".moving, .spinning");
    let next: PlanBarAt | null = null;
    if (s && b && cropping) {
      // "Crop to this" just above the frame, or under it, as the sheet allows (Aditya, 2026-12-25).
      const { at } = whole(s, cropping.view);
      const c = cropping.crop;
      const kept = { x: at.x + c.x * at.perUnit, y: at.y + c.y * at.perUnit, width: c.width * at.perUnit, height: c.height * at.perUnit };
      const [left, right] = [Math.max(0, kept.x), Math.min(s.space.width, kept.x + kept.width)];
      const [top, bottom] = [Math.max(0, kept.y), Math.min(s.space.height, kept.y + kept.height)];
      // Just the button, like the other toolbars over a selected object (Aditya, 2026-12-25): no words under it.
      next = { part: s.part.id, buttons: [{ tool: "cropDone", label: "Crop to this", title: cropping.land ? "Keep what is inside the frame (Enter). Esc keeps the whole picture" : "Keep what is inside the frame (Enter). Esc puts it back", main: true }], room: { x: b.left + left * b.px, y: b.top + top * b.px, width: (right - left) * b.px, bottom: b.top + bottom * b.px }, sheet: { x: b.left, y: b.top, width: s.space.width * b.px, height: s.space.height * b.px } };
    } else if (s?.part.plan && b && !busy) {
      const f = frameBox(s.frame);
      // As much of it as can be seen.
      const [left, right] = [Math.max(0, f.x), Math.min(s.space.width, f.x + f.width)];
      const buttons = barButtons({ open: !!s.plan.unlocked, unscaled: !!s.plan.unscaled, crops: !!s.plan.page || !isClean(s.plan), cropped: s.plan.room.length >= 3 || s.plan.crop.width < s.plan.width - 1 || s.plan.crop.height < s.plan.height - 1, cleans: cleansUp(s.plan), messy: messy[s.plan.key], rooms: !!s.plan.page && s.plan.room.length >= 3 && s.plan.key.endsWith(".svg"), traces: s.plan.page && tracing !== s.part.id ? (drawsRoom(s.plan) ? "editTrace" : s.plan.moreRooms?.length ? undefined : "trace") : undefined, autoTraces: !!s.plan.page && !s.plan.picture && s.plan.room.length >= 3 && s.plan.key.endsWith(".svg") && !drawsRoom(s.plan) });
      next = { part: s.part.id, buttons, hint: "", room: { x: b.left + left * b.px, y: b.top + Math.max(0, f.y) * b.px, width: (right - left) * b.px }, sheet: { x: b.left, y: b.top, width: s.space.width * b.px } };
    }
    setBar((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
  };
  useEffect(() => putBar.current());

  // ── Drawn over the sheet, never part of it ──────────────────────────────
  const paint = useRef(() => {});
  paint.current = () => {
    const d = frame.current?.contentDocument;
    // The page under the frame is kept from one frame to the next: a big drawing takes a while to draw.
    const page = cropping && d?.querySelector<SVGSVGElement>(".fp-crop-page");
    d?.querySelectorAll(".fp-tools").forEach((g) => g.remove());
    if (!cropping) d?.querySelectorAll(".fp-crop-page").forEach((g) => g.remove());
    d?.querySelectorAll(".page.unlocked, .page.held").forEach((p) => p.classList.remove("unlocked", "held"));
    const s = canEdit && selected ? sheetOf(selected) : null;
    const svg = s && svgOf(s.part.id);
    const b = s && drawingBox(s);
    if (!s || !svg || !b) return;
    const px = 1 / b.px;
    let html: string;
    if (cropping?.part === s.part.id) {
      const { plan, at } = whole(s, cropping.view);
      const c = cropping.crop;
      const kept = { x: at.x + c.x * at.perUnit, y: at.y + c.y * at.perUnit, width: c.width * at.perUnit, height: c.height * at.perUnit };
      let under = page;
      if (!under) {
        under = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "svg");
        under.setAttribute("class", "fp-crop-page");
        under.setAttribute("overflow", "hidden");
        under.innerHTML = `<rect width="${s.space.width}" height="${s.space.height}" fill="${palette.print.paper}"/>`;
        const image = svg.querySelector("image")?.cloneNode();
        if (image) under.append(image);
        svg.append(under);
      }
      for (const [k, v] of Object.entries({ width: s.space.width, height: s.space.height })) under.setAttribute(k, String(v));
      for (const [k, v] of Object.entries({ x: at.x, y: at.y, width: at.width, height: at.height })) {
        const image = under.querySelector("image");
        if (image?.getAttribute(k) !== String(v)) image?.setAttribute(k, String(v));
      }
      const f: Crop = { x: kept.x * b.px, y: kept.y * b.px, width: kept.width * b.px, height: kept.height * b.px };
      const box = (x: number, y: number, w: number, h: number, cls: string) => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
      html =
        `<svg width="${s.space.width}" height="${s.space.height}" overflow="hidden" pointer-events="none">${planRoom(plan, at)}${(s.devices?.placed ?? []).map((x) => planOutline(plan, at, x.size, x)).join("")}` +
        `<path fill="${palette.print.paper}" fill-opacity="0.5" fill-rule="evenodd" d="M0 0H${s.space.width}V${s.space.height}H0zM${kept.x} ${kept.y}h${kept.width}v${kept.height}h${-kept.width}z"/></svg>` +
        `<g transform="scale(${px})">${box(f.x, f.y, f.width, f.height, "fp-crop-frame")}${CROP_SIDES.map((side) => {
          const p = handleAt(side, f);
          const corner = side.length === 2;
          const flat = side === "n" || side === "s";
          const [w, h] = corner ? [2 * NEAR_PX, 2 * NEAR_PX] : flat ? [f.width, NEAR_PX] : [NEAR_PX, f.height];
          return `<g data-side="${side}">${box(p.x - w / 2, p.y - h / 2, w, h, "fp-crop-hit")}${corner ? `<circle class="fp-crop-knob" cx="${p.x}" cy="${p.y}" r="${CORNER_HANDLE_R}"/>` : ""}</g>`;
        }).join("")}</g>`;
    } else {
      // On its room's floor plan, a ceiling plan is changed there.
      if (!s.part.plan) return;
      // The upright box around it, which is all of it unless it is turned.
      const f = frameBox(s.frame);
      const open = !!s.plan.unlocked;
      svg.closest(".page")?.classList.toggle("unlocked", open);
      svg.closest(".page")?.classList.toggle("held", held === s.part.id);
      // Being traced, it is held still: no handles or lock to take hold of.
      if (held !== s.part.id || tracing === s.part.id) return;
      // Beside the drawing's top corner, or in it where the drawing fills the sheet.
      const r = ROTATE_HANDLE_R;
      // Clear of where the corner turns the drawing.
      const off = r + (open ? TURN_PX + 2 : 16);
      const x = Math.min((f.x + f.width) * b.px + off, s.space.width * b.px - r - 1);
      const beside = (f.x + f.width) * b.px + off <= x;
      // A corner right on the sheet's frame has its handle just inside, where all of it shows.
      const inside = (at: number, long: number) => (at < -1 || at > long + 1 ? at : Math.min(Math.max(at, CORNER_HANDLE_R + 1), long - CORNER_HANDLE_R - 1));
      const y = Math.max(f.y * b.px + r + (beside || !open ? 0 : 16), r + 1);
      const turned: PlanFrame = { ...s.frame, x: s.frame.x * b.px, y: s.frame.y * b.px, width: s.frame.width * b.px, height: s.frame.height * b.px };
      const corners = CORNERS.map((side) => {
        const c = turnedWith(turned, handleAt(side, turned));
        const p = { x: inside(c.x, s.space.width * b.px), y: inside(c.y, s.space.height * b.px) };
        return { side, p, cut: p.x !== c.x || p.y !== c.y, deg: { ne: 45, se: 135, sw: 225, nw: 315 }[side] + (turned.angle ?? 0) };
      });
      html =
        `<g transform="scale(${px})">${open ? `<rect class="fp-open"${turned.angle ? ` transform="${turnOf(turned)}"` : ""} x="${turned.x}" y="${turned.y}" width="${turned.width}" height="${turned.height}"/>${corners.map(({ p, deg, cut }) => {
          // All around the corner except inside the drawing, where a press moves it. At the edge of the sheet, inside it too.
          const [q, w] = [deg - 45, TURN_PX];
          const around = cut ? `<circle r="${w}"/>` : `<path transform="rotate(${q})" d="M0 0H${-w}A${w} ${w} 0 1 1 0 ${w}z"/>`;
          return `<g class="fp-spin" data-spin="" transform="translate(${p.x} ${p.y})" style="${`cursor:${rotateCursor(deg)}`.replace(/"/g, "&quot;")}"><title>Drag to turn. Shift turns in 15° steps</title>${around}</g>`;
        }).join("")}${corners.map(({ side, p, deg }) => {
          return `<g data-size="${side}" style="cursor:${resizeCursor(deg)}"><title>Resize</title><circle class="fp-crop-hit" cx="${p.x}" cy="${p.y}" r="${NEAR_PX}"/><circle class="fp-crop-knob" cx="${p.x}" cy="${p.y}" r="${CORNER_HANDLE_R}"/></g>`;
        }).join("")}` : ""}` +
        `<g class="fp-lock"><title>${open ? "Lock the floor plan" : "Unlock the floor plan to move or crop it"}</title><circle cx="${x}" cy="${y}" r="${r}"/>` +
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
    if (held && held !== selected) hold(null);
  });

  const onKey = (e: KeyboardEvent): boolean => {
    // Also just after a button was clicked, or the whole sheet would go.
    if ((e.key === "Delete" || e.key === "Backspace") && canEdit && !cropping && held && held === selected && held !== tracing && !placing.device && !e.defaultPrevented && !(e.target as Element | null)?.closest?.("input, textarea, select, [role='dialog']")) {
      const s = sheetOf(held);
      if (!s?.part.plan) return false;
      e.preventDefault();
      if (s.part.plan.unlocked) {
        hold(null);
        onRemove(s.part);
      } else toast("It's locked. Unlock it to delete it.", { label: "Unlock", run: () => onLock(s.part.id, false) });
      return true;
    }
    if ((e.target as Element | null)?.closest?.("input, textarea, select, button, [role='dialog']")) return false;
    if (!cropping) {
      if (e.key !== "Escape" || !held || held === tracing || placing.device || e.defaultPrevented) return false;
      hold(null);
      e.preventDefault();
      return true;
    }
    const key = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && !e.altKey && (key === "z" || (key === "y" && !e.shiftKey))) travel(key === "z" && !e.shiftKey);
    else if (e.key === "Escape") finish(false);
    else if (e.key === "Enter") finish(true);
    // Delete would take the whole sheet away.
    else if (e.key !== "Delete" && e.key !== "Backspace") return false;
    e.preventDefault();
    return true;
  };

  /** The part whose drawing a press is on: the plan itself or its handles, not a device on it or the paper around it. */
  const pressed = (e: PointerEvent): string | null => {
    const t = e.target as Element;
    const part = t.closest<HTMLElement>(".page")?.dataset.block;
    const s = part && canEdit ? sheetOf(part) : null;
    const b = s && drawingBox(s);
    if (!s || !b || !svgOf(s.part.id)?.contains(t) || t.closest(".fp-device, .fp-turn")) return null;
    if (t.closest(".fp-tools")) return s.part.id;
    const p = paperToPlan(s.plan, s.frame, { x: (e.clientX - b.left) / b.px, y: (e.clientY - b.top) / b.px });
    const at = planPart(s.plan);
    return p.x >= at.x && p.y >= at.y && p.x <= at.x + at.width && p.y <= at.y + at.height ? s.part.id : null;
  };
  /** Where the pointer is on the page, as it is in view now. */
  const pageAt = (s: Sheet, v: CropView, x: number, y: number) => {
    const b = drawingBox(s);
    return b ? { x: v.x + ((x - b.left) / b.px - s.space.width / 2) / v.perUnit, y: v.y + ((y - b.top) / b.px - s.space.height / 2) / v.perUnit } : null;
  };
  /** The frame follows the pointer. */
  const follow = (view: CropView) => {
    const p = pull.current;
    const c = live.current;
    const s = c && sheetOf(c.part);
    const to = s && p && pageAt(s, view, p.x, p.y);
    if (!p || !c || !s || !to) return;
    const [dx, dy] = [to.x - p.from.x, to.y - p.from.y];
    if (p.side !== "slide") return setCropping({ ...c, view, crop: pullCrop(p.was, p.side, dx, dy, s.plan) });
    // What was taken hold of stays under the pointer, and the view goes along with the crop.
    const crop = moveCrop(c.crop, -dx, -dy, s.plan);
    const along = (v: CropView): CropView => ({ ...v, x: v.x + crop.x - c.crop.x, y: v.y + crop.y - c.crop.y });
    setCropping({ ...c, crop, view: along(view), home: c.home && along(c.home) });
  };
  /** Held at the edge of the sheet's space, there is more of the page to come into view. */
  const zoomOut = () => {
    const p = pull.current;
    const c = live.current;
    const s = c && sheetOf(c.part);
    const b = s && drawingBox(s);
    if (!p || !c || !s || !b) return;
    const [x, y] = [p.x - b.left, p.y - b.top];
    const { crop } = c;
    // Pulled out towards an edge of the sheet, where the page goes on: a handle that only happens to be there stays (Aditya, 2026-12-26).
    const pulls = (side: string, out: number, more: number) => p.side !== "slide" && p.side.includes(side) && out > OUT_PX && (more > 0 || !inView(crop, c.view, s.space));
    const past =
      (x < EDGE_PX && pulls("w", p.began.x - p.x, crop.x)) ||
      (x > s.space.width * b.px - EDGE_PX && pulls("e", p.x - p.began.x, s.plan.width - crop.x - crop.width)) ||
      (y < EDGE_PX && pulls("n", p.began.y - p.y, crop.y)) ||
      (y > s.space.height * b.px - EDGE_PX && pulls("s", p.y - p.began.y, s.plan.height - crop.y - crop.height));
    const least = leastView(s.plan, s.space);
    if (past && c.view.perUnit > least) follow({ ...c.view, perUnit: Math.max(least, c.view.perUnit * ZOOM_OUT) });
  };

  /** The press just ended a crop, so its click doesn't start another. */
  const ended = useRef(false);
  const tick = useRef(zoomOut);
  tick.current = zoomOut;
  /** The whole drawing lights up under the pointer, where a click would pick it (Aditya, 2026-12-25): its kept frame, or the room's outside once the picture is hidden. */
  const paintHover = (part: string | null) => {
    if (hovered.current === part) return;
    hovered.current = part;
    frame.current?.contentDocument?.querySelectorAll(".fp-hover").forEach((g) => g.remove());
    const s = part ? sheetOf(part) : null;
    const svg = s && svgOf(s.part.id);
    if (!s || !svg) return;
    const f = frameBox(s.frame);
    const shape = isClean(s.plan) && !s.plan.moreRooms?.length ? outerCorners(s.plan).map((p) => planToPaper(s.plan, s.frame, p)) : [{ x: f.x, y: f.y }, { x: f.x + f.width, y: f.y }, { x: f.x + f.width, y: f.y + f.height }, { x: f.x, y: f.y + f.height }];
    const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "polygon");
    g.setAttribute("class", "fp-hover");
    g.setAttribute("points", shape.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join(" "));
    svg.append(g);
  };
  const act = useRef({ down: (_: PointerEvent) => {}, move: (_: PointerEvent) => {}, up: () => {}, click: (_: MouseEvent) => {}, twice: (_: MouseEvent) => {}, onKey });
  act.current = {
    down: (e) => {
      ended.current = false;
      if (e.button !== 0) return;
      if (!cropping) {
        // A press on a door or window, or its handles, is theirs (useSheetOpenings.ts); the drawing stays held.
        if (e.defaultPrevented) return;
        const part = pressed(e);
        paintHover(null);
        // While a picture is traced, the paper around it is no way to let go of it: the tools need the room.
        if (!part && tracing && (e.target as Element).closest<HTMLElement>(".page")?.dataset.block === tracing) return;
        hold(part);
        if (part && part !== selected) onPickSheet(part);
        return;
      }
      if (cropping.settling) return;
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
      stop();
      const from = pageAt(s, cropping.view, e.clientX, e.clientY);
      if (!from) return;
      pull.current = { side: side ?? "slide", x: e.clientX, y: e.clientY, began: { x: e.clientX, y: e.clientY }, was: cropping.crop, from };
      timer.current = window.setInterval(() => tick.current(), TICK_MS);
    },
    move: (e) => {
      const p = pull.current;
      if (!p || !live.current) {
        const part = hovering() && canEdit && !cropping && !(e.target as Element).closest("[data-corner], [data-wall], .fp-found-one, .fp-op-knob, .note, .sh-dim") ? pressed(e) : null;
        paintHover(part && part !== held ? part : null);
        return;
      }
      [p.x, p.y] = [e.clientX, e.clientY];
      follow(live.current.view);
    },
    up: () => {
      if (!pull.current) return;
      const { was } = pull.current;
      pull.current = null;
      if (live.current && JSON.stringify(live.current.crop) !== JSON.stringify(was)) (setPast([...past, was]), setFuture([]));
      settle();
    },
    click: (e) => {
      const t = e.target as Element;
      const part = t.closest<HTMLElement>(".page")?.dataset.block;
      if (!part || ended.current || cropping || !canEdit) return;
      if (t.closest(".fp-lock")) onLock(part, !!sheetOf(part)?.plan.unlocked);
    },
    twice: (e) => {
      const t = e.target as Element;
      const part = t.closest<HTMLElement>(".page")?.dataset.block;
      if (t.closest(".fp-tools, .fp-crop-page, image")) e.stopPropagation();
      if (part && !cropping && canEdit && part !== tracing && t.closest("image")) {
        const s = sheetOf(part);
        if (!s?.plan.unlocked || !onOpen(s.part)) start(part);
      }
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
      d.defaultView?.addEventListener("resize", () => setTimeout(() => (paint.current(), putBar.current()), 60));
      d.defaultView?.addEventListener("scroll", () => putBar.current());
      new MutationObserver(() => putBar.current()).observe(d, { subtree: true, attributeFilter: ["class"] });
      d.addEventListener("dblclick", (e) => act.current.twice(e), true);
    }
    paint.current();
    putBar.current();
  }, []);

  return { cropping, bar, held, hold, start, finish, wholePage, onKey, onDraw };
}
