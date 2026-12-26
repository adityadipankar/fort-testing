import { useCallback, useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { formatRotation, normaliseDeg, type PackagePart, type Placing } from "@signal/core";
import { middleOf, middleOff, paperToPlan, planOnSheet, planPart, planScales, planTurned, turnOf } from "@signal/report";
import { palette } from "@signal/tokens";
import { rotateCursor } from "../ui/rotateCursor";
import { bearing } from "../ui/selectionStyle";
import { showAngle } from "./AngleField";
import { moveOnSheet, resizeTurned, spunTo, type Corner } from "./planDrag";
import { guideLines } from "./sheetSnap";
import type { usePlanPlacing } from "./usePlanPlacing";

/*
 * An unlocked floor plan is moved by dragging it on its sheet, and resized by
 * its corners, smoothly (Aditya, 2026-12-25), holding on to the standard scales
 * it passes. With Alt held it grows from its middle. Just outside a corner the
 * pointer turns it around its middle (Aditya, 2026-12-25). The devices belong to the plan, so they go along. While it is dragged the sheet
 * only looks at it from elsewhere; it is drawn again once it is let go of.
 */

/** A press that moves less than this is a click. */
const HOLD_PX = 4;
const AZURE = palette.azure[600];

export const MOVE_CSS =
  // The move cursor only once the drawing is selected (Aditya, 2026-12-25); before that, the arrow.
  `.unlocked.held .fig>svg{cursor:move;}` +
  `.fp-scale{pointer-events:none;font-family:'JetBrains Mono Variable','JetBrains Mono',ui-monospace,monospace;font-size:12px;}.fp-scale rect{fill:${palette.print.paper};stroke:${AZURE};}.fp-scale text{fill:${palette.print.ink};text-anchor:middle;dominant-baseline:central;}`;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Drag {
  part: string;
  corner: Corner | null;
  /** The pointer when it was pressed, in its window's pixels. */
  from: { x: number; y: number };
  was: Box;
  scale: number;
  /** Where the pointer was last, for a key pressed or let go of while it rests. */
  last?: Pick<PointerEvent, "clientX" | "clientY" | "pointerId">;
  to?: Box & { scale: number };
}

/** The plan being turned by a corner. */
interface Spin {
  part: string;
  /** Its middle in the window's pixels, and the pointer's bearing from it when the corner was taken. */
  centre: { x: number; y: number };
  grab: number;
  press: { x: number; y: number };
  from: number;
  /** Not before the pointer went anywhere. */
  to?: number;
  last?: Pick<PointerEvent, "clientX" | "clientY" | "pointerId">;
}

export function usePlanMove({
  placing,
  selected,
  canEdit,
  onPlace,
}: {
  placing: ReturnType<typeof usePlanPlacing>;
  /** The part whose sheet is picked. */
  selected: string | undefined;
  canEdit: boolean;
  onPlace: (part: PackagePart, next: Placing) => void;
}) {
  const { sheetOf, svgOf, drawingBox } = placing;
  const drag = useRef<Drag | null>(null);
  const spin = useRef<Spin | null>(null);
  const heard = useRef<Document | null>(null);
  type Sheet = NonNullable<ReturnType<typeof sheetOf>>;

  const scaleOf = (s: Sheet) => s.plan.mmPerUnit / s.frame.perUnit;
  const put = (s: Sheet, to: Box, scale: number) => onPlace(s.part, { plan: planOnSheet(s.plan, s.kept, to, scale), design: s.design });
  /** The scale it has when it fits the sheet, as it is written. */
  const fitLabel = (part: string) => sheetOf(part)?.fitLabel ?? "";
  /** Draw it to another scale around its own middle, or fit it to the sheet again. */
  const scaleTo = (part: string, scale: number | null) => {
    const s = sheetOf(part);
    if (!s) return;
    if (scale === null) {
      const { sheet: _was, ...plan } = s.plan;
      return onPlace(s.part, { plan, design: s.design });
    }
    const f = s.frame;
    const by = scaleOf(s) / scale;
    put(s, { x: f.x + (f.width * (1 - by)) / 2, y: f.y + (f.height * (1 - by)) / 2, width: f.width * by, height: f.height * by }, scale);
  };

  /** Turn it around the middle of what the sheet shows, to this many degrees from how it was drawn. */
  const turnTo = (part: string, deg: number) => {
    const s = sheetOf(part);
    const angle = normaliseDeg(deg);
    if (s && angle !== (s.plan.angle ?? 0)) onPlace(s.part, { plan: planTurned(s.plan, s, angle), design: s.design });
  };
  /** The sheet as it would be with the plan turned this far. Only the drawing is kept and turned: it is the slow part, and everything written stays level. */
  const showTurned = (s: Sheet, t: Spin) => {
    const svg = svgOf(t.part);
    if (!svg) return;
    svg.classList.toggle("spinning", t.to !== undefined);
    svg.querySelectorAll(".fp-scale").forEach((g) => g.remove());
    const to = t.to ?? t.from;
    const made = new DOMParser().parseFromString(s.draw(planTurned(s.plan, s, to)), "text/html").querySelector("svg")!;
    const [now, next] = [svg.querySelector(":scope > .fp-drawing"), made.querySelector(":scope > .fp-drawing")];
    const turn = next?.getAttribute("transform");
    if (now && turn) now.setAttribute("transform", turn);
    else now?.removeAttribute("transform");
    const tools = [...svg.children].filter((g) => g !== now && (g as Element).matches(".fp-tools, .fp-turn, .fp-ghost, .sh-ghost"));
    for (const g of [...svg.children]) if (g !== now && !tools.includes(g)) g.remove();
    const written = [...made.children].filter((g) => g !== next).map((g) => svg.ownerDocument.importNode(g, true));
    if (now) now.after(...written);
    else svg.prepend(...written);
    const f = { ...s.frame, angle: to - t.from };
    for (const g of tools) if (g.matches(".fp-tools")) g.setAttribute("transform", turnOf(f));
    const b = drawingBox(s);
    if (t.to === undefined || !b) return;
    const label = formatRotation(t.to);
    const c = middleOf(s.frame);
    pill(svg, label, c.x * b.px, c.y * b.px, `scale(${1 / b.px})`);
  };
  const pill = (svg: SVGSVGElement, label: string, x: number, y: number, transform: string) => {
    const w = label.length * 7.4 + 20;
    const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "fp-scale");
    g.setAttribute("transform", transform);
    g.innerHTML = `<rect x="${x - w / 2}" y="${y - 13}" width="${w}" height="26" rx="13"/><text x="${x}" y="${y}">${label.replace(/"/g, "&quot;")}</text>`;
    svg.append(g);
  };
  const endSpin = (drop: boolean) => {
    const t = spin.current;
    spin.current = null;
    const s = t && sheetOf(t.part);
    if (!t || !s) return;
    svgOf(t.part)?.style.removeProperty("cursor");
    if (t.to === undefined) return;
    if (drop && t.to !== t.from) {
      flushSync(() => turnTo(t.part, t.to!));
      return svgOf(t.part)?.classList.remove("spinning");
    }
    t.to = undefined;
    showTurned(s, t);
  };

  /** Look at the sheet so that the plan seems to be where it would go. */
  const preview = (s: Sheet, d: Drag) => {
    const svg = svgOf(d.part);
    if (!svg) return;
    svg.querySelectorAll(".fp-scale, .fp-centered").forEach((g) => g.remove());
    const { width, height } = s.space;
    svg.classList.toggle("moving", !!d.to);
    if (!d.to) return svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const k = d.to.width / d.was.width;
    const at = { x: d.was.x - d.to.x / k, y: d.was.y - d.to.y / k };
    svg.setAttribute("viewBox", `${at.x} ${at.y} ${width / k} ${height / k}`);
    const b = drawingBox(s);
    if (!b) return;
    if (!d.corner) {
      // With the room in the middle of the sheet, a line shows it. Upright, it runs down to the strip, behind the legend: that is lower than the space kept for all the devices (Aditya, 2026-12-26).
      const off = middleOff(s.plan, s.frame);
      const mid = (from: number, long: number, o: number, room: number) => Math.abs(from + long / 2 + o - room / 2) < 0.01;
      const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("class", "fp-centered");
      g.setAttribute("transform", `translate(${at.x} ${at.y})`);
      g.innerHTML = guideLines([...(mid(d.to.x, d.to.width, off.x, width) ? [{ axis: "x" as const, at: width / 2, from: 0, to: s.space.height + s.below }] : []), ...(mid(d.to.y, d.to.height, off.y, s.fit.height) ? [{ axis: "y" as const, at: s.fit.height / 2, from: 0, to: width }] : [])], 1 / b.px);
      svg.append(g);
      return;
    }
    // Without a scale there is none to tell.
    if (s.plan.unscaled) return;
    // What it would be drawn to, in the middle of it, or of what can be seen of it.
    const label = planScales(s.unit).find((x) => x.n === d.to!.scale)?.label ?? `1:${d.to.scale}`;
    const mid = (from: number, long: number, room: number) => ((Math.max(0, from) + Math.min(room, from + long)) / 2) * b.px;
    pill(svg, label, mid(d.to.x, d.to.width, width), mid(d.to.y, d.to.height, height), `translate(${at.x} ${at.y}) scale(${1 / (k * b.px)})`);
  };
  const end = (drop: boolean) => {
    if (spin.current) {
      endSpin(drop);
      return showAngle(null);
    }
    const d = drag.current;
    drag.current = null;
    const s = d && sheetOf(d.part);
    if (!d || !s) return;
    const to = d.to;
    // The sheet with the plan in its new place takes over from the one that only looked that way, in one go.
    if (drop && to) {
      flushSync(() => put(s, to, to.scale));
      return svgOf(d.part)?.classList.remove("moving");
    }
    d.to = undefined;
    preview(s, d);
  };
  const onKey = (e: KeyboardEvent): boolean => {
    if (e.key !== "Escape" || (!drag.current?.to && spin.current?.to === undefined)) return false;
    end(false);
    e.preventDefault();
    return true;
  };

  type Held = Pick<PointerEvent, "clientX" | "clientY" | "pointerId" | "altKey" | "metaKey" | "ctrlKey" | "shiftKey">;
  const act = useRef({ down: (_: PointerEvent) => {}, move: (_: Held) => {}, held: (_: KeyboardEvent) => {}, end, onKey });
  act.current = {
    down: (e) => {
      const t = e.target as Element;
      const part = t.closest<HTMLElement>(".page")?.dataset.block;
      const s = part && part === selected && canEdit ? sheetOf(part) : null;
      // A press on a door or window, or its handles, is theirs (useSheetOpenings.ts).
      if (!s?.plan.unlocked || e.button !== 0 || e.defaultPrevented || t.closest(".fp-device, .fp-turn, .fp-lock")) return;
      const b = drawingBox(s);
      if (!b || !svgOf(s.part.id)?.contains(t)) return;
      const corner = (t.closest<SVGGElement>("[data-size]")?.dataset.size as Corner | undefined) ?? null;
      const f = s.frame;
      const at = { x: (e.clientX - b.left) / b.px, y: (e.clientY - b.top) / b.px };
      if (t.closest("[data-spin]")) {
        const c = middleOf(f);
        const centre = { x: b.left + c.x * b.px, y: b.top + c.y * b.px };
        e.preventDefault();
        t.ownerDocument.defaultView?.focus();
        spin.current = { part: s.part.id, centre, grab: bearing(centre, { x: e.clientX, y: e.clientY }), press: { x: e.clientX, y: e.clientY }, from: f.angle ?? 0 };
        return;
      }
      const [on, shown] = [paperToPlan(s.plan, f, at), planPart(s.plan)];
      if (!corner && (on.x < shown.x || on.y < shown.y || on.x > shown.x + shown.width || on.y > shown.y + shown.height)) return;
      e.preventDefault();
      t.ownerDocument.defaultView?.focus();
      drag.current = { part: s.part.id, corner, from: { x: e.clientX, y: e.clientY }, was: { x: f.x, y: f.y, width: f.width, height: f.height }, scale: scaleOf(s) };
    },
    move: (e) => {
      const t = spin.current;
      const turning = t && sheetOf(t.part);
      if (t && turning) {
        t.last = { clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId };
        if (t.to === undefined) {
          if (Math.hypot(e.clientX - t.press.x, e.clientY - t.press.y) < HOLD_PX) return;
          svgOf(t.part)?.setPointerCapture(e.pointerId);
        }
        const now = bearing(t.centre, { x: e.clientX, y: e.clientY });
        t.to = spunTo(t.from, now - t.grab, e.shiftKey);
        showAngle({ id: t.part, deg: t.to });
        // The sheet holds the pointer, so it says what that looks like.
        svgOf(t.part)!.style.cursor = rotateCursor(now);
        return showTurned(turning, t);
      }
      const d = drag.current;
      const s = d && sheetOf(d.part);
      const b = s && drawingBox(s);
      if (!d || !s || !b) return;
      d.last = { clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId };
      const [dx, dy] = [e.clientX - d.from.x, e.clientY - d.from.y];
      if (!d.to) {
        if (Math.hypot(dx, dy) < HOLD_PX) return;
        // Not before: a pointer that is held sends its clicks elsewhere, and two of those crop.
        svgOf(d.part)?.setPointerCapture(e.pointerId);
      }
      d.to = d.corner ? resizeTurned(d.was, d.scale, d.corner, dx / b.px, dy / b.px, planScales(s.unit), !!s.plan.unscaled || e.metaKey || e.ctrlKey, e.altKey, s.frame.angle) : { ...moveOnSheet(d.was, dx / b.px, dy / b.px, s.fit, e.metaKey || e.ctrlKey, middleOff(s.plan, s.frame)), scale: d.scale };
      preview(s, d);
    },
    held: (e) => {
      const t = spin.current;
      if (e.key === "Shift" && t?.to !== undefined && t.last) return act.current.move({ ...t.last, shiftKey: e.type === "keydown", altKey: e.altKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey });
      const d = drag.current;
      if (e.key !== "Alt" || !d?.to || !d.last) return;
      // Or it would open the browser's menu.
      e.preventDefault();
      act.current.move({ ...d.last, altKey: e.type === "keydown", metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey });
    },
    end,
    onKey,
  };
  // Drawn again under a drag, the sheet would show the plan where it was.
  useEffect(() => {
    const d = drag.current;
    const s = d?.to && sheetOf(d.part);
    if (d && s) preview(s, d);
    const t = spin.current;
    const turning = t?.to !== undefined && sheetOf(t.part);
    if (t && turning) showTurned(turning, t);
  });
  const onDraw = useCallback((el: HTMLIFrameElement) => {
    const d = el.contentDocument;
    if (!d || heard.current === d) return;
    heard.current = d;
    d.addEventListener("pointerdown", (e) => act.current.down(e));
    d.addEventListener("pointermove", (e) => act.current.move(e));
    d.addEventListener("pointerup", () => act.current.end(true));
    d.addEventListener("pointercancel", () => act.current.end(false));
    d.addEventListener("keydown", (e) => act.current.held(e));
    d.addEventListener("keyup", (e) => act.current.held(e));
    // Ahead of the others: Esc here only calls off the drag.
    d.addEventListener("keydown", (e) => act.current.onKey(e) && e.stopImmediatePropagation(), true);
  }, []);

  return { scaleTo, turnTo, fitLabel, onKey, onDraw };
}
