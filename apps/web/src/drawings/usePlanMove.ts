import { useCallback, useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import type { PackagePart, Placing } from "@signal/core";
import { planOnSheet, planScales } from "@signal/report";
import { palette } from "@signal/tokens";
import { moveOnSheet, resizeOnSheet, type Corner } from "./planDrag";
import { guideLines } from "./sheetSnap";
import type { usePlanPlacing } from "./usePlanPlacing";

/*
 * An unlocked floor plan is moved by dragging it on its sheet, and resized by
 * its corners, smoothly (Aditya, 2026-12-25), holding on to the standard scales
 * it passes. With Alt held it grows from its middle. The devices belong to the plan, so they go along. While it is dragged the sheet
 * only looks at it from elsewhere; it is drawn again once it is let go of.
 */

/** A press that moves less than this is a click. */
const HOLD_PX = 4;
const AZURE = palette.azure[600];

export const MOVE_CSS =
  `.unlocked .fig>svg{cursor:move;}.fp-tools [data-size=nw],.fp-tools [data-size=se]{cursor:nwse-resize;}.fp-tools [data-size=ne],.fp-tools [data-size=sw]{cursor:nesw-resize;}` +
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
      // In the middle of the sheet, a line shows it.
      const mid = (from: number, long: number, room: number) => Math.abs(from + long / 2 - room / 2) < 0.01;
      const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("class", "fp-centered");
      g.setAttribute("transform", `translate(${at.x} ${at.y})`);
      g.innerHTML = guideLines([...(mid(d.to.x, d.to.width, width) ? [{ axis: "x" as const, at: width / 2, from: 0, to: s.fit.height }] : []), ...(mid(d.to.y, d.to.height, s.fit.height) ? [{ axis: "y" as const, at: s.fit.height / 2, from: 0, to: width }] : [])], 1 / b.px);
      svg.append(g);
      return;
    }
    // Without a scale there is none to tell.
    if (s.plan.unscaled) return;
    // What it would be drawn to, in the middle of it, or of what can be seen of it.
    const label = planScales(s.unit).find((x) => x.n === d.to!.scale)?.label ?? `1:${d.to.scale}`;
    const mid = (from: number, long: number, room: number) => ((Math.max(0, from) + Math.min(room, from + long)) / 2) * b.px;
    const [x, y, w] = [mid(d.to.x, d.to.width, width), mid(d.to.y, d.to.height, height), label.length * 7.4 + 20];
    const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "fp-scale");
    g.setAttribute("transform", `translate(${at.x} ${at.y}) scale(${1 / (k * b.px)})`);
    g.innerHTML = `<rect x="${x - w / 2}" y="${y - 13}" width="${w}" height="26" rx="13"/><text x="${x}" y="${y}">${label.replace(/"/g, "&quot;")}</text>`;
    svg.append(g);
  };
  const end = (drop: boolean) => {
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
    if (e.key !== "Escape" || !drag.current?.to) return false;
    end(false);
    e.preventDefault();
    return true;
  };

  type Held = Pick<PointerEvent, "clientX" | "clientY" | "pointerId" | "altKey" | "metaKey" | "ctrlKey">;
  const act = useRef({ down: (_: PointerEvent) => {}, move: (_: Held) => {}, held: (_: KeyboardEvent) => {}, end, onKey });
  act.current = {
    down: (e) => {
      const t = e.target as Element;
      const part = t.closest<HTMLElement>(".page")?.dataset.block;
      const s = part && part === selected && canEdit ? sheetOf(part) : null;
      if (!s?.plan.unlocked || e.button !== 0 || t.closest(".fp-device, .fp-turn, .fp-lock, .fp-bar")) return;
      const b = drawingBox(s);
      if (!b || !svgOf(s.part.id)?.contains(t)) return;
      const corner = (t.closest<SVGGElement>("[data-size]")?.dataset.size as Corner | undefined) ?? null;
      const f = s.frame;
      const at = { x: (e.clientX - b.left) / b.px, y: (e.clientY - b.top) / b.px };
      if (!corner && (at.x < f.x || at.y < f.y || at.x > f.x + f.width || at.y > f.y + f.height)) return;
      e.preventDefault();
      t.ownerDocument.defaultView?.focus();
      drag.current = { part: s.part.id, corner, from: { x: e.clientX, y: e.clientY }, was: { x: f.x, y: f.y, width: f.width, height: f.height }, scale: scaleOf(s) };
    },
    move: (e) => {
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
      d.to = d.corner ? resizeOnSheet(d.was, d.scale, d.corner, dx / b.px, dy / b.px, planScales(s.unit), !!s.plan.unscaled || e.metaKey || e.ctrlKey, e.altKey) : { ...moveOnSheet(d.was, dx / b.px, dy / b.px, s.fit, e.metaKey || e.ctrlKey), scale: d.scale };
      preview(s, d);
    },
    held: (e) => {
      const d = drag.current;
      if (e.key !== "Alt" || !d?.to || !d.last) return;
      // Or it would open the browser's menu.
      e.preventDefault();
      act.current.move({ ...d.last, altKey: e.type === "keydown", metaKey: e.metaKey, ctrlKey: e.ctrlKey });
    },
    end,
    onKey,
  };
  // Drawn again under a drag, the sheet would show the plan where it was.
  useEffect(() => {
    const d = drag.current;
    const s = d?.to && sheetOf(d.part);
    if (d && s) preview(s, d);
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

  return { scaleTo, fitLabel, onKey, onDraw };
}
