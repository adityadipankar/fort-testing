import { useCallback, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { size } from "@signal/tokens";

/**
 * Side panels you can drag wider or narrower (Figma-style), remembered per browser.
 * Every editor uses this: the flowmap and
 * sketch share "left" and "right", the flowmap's Sketch and History tabs use "site",
 * proposals use "pages" and "doc", and invoices share "doc" with them.
 * The workspace grid reads the widths from --left-w and --right-w; the handles sit
 * on the panels' inner edges. Double-click a handle to go back to the default.
 */
export type PanelSide = "left" | "right" | "site" | "pages" | "doc";

const KEY = "rigg.panelWidths";
const DEFAULTS: Record<PanelSide, number> = {
  left: size["panel-w"],
  right: size["panel-w"],
  site: size["site-panel-w"],
  pages: size["sidebar-w"],
  doc: size["site-panel-w"],
};
const LABEL: Record<PanelSide, string> = {
  left: "Resize Layers",
  right: "Resize the right panel",
  site: "Resize the right panel",
  pages: "Resize Pages",
  doc: "Resize the right panel",
};
const onLeft = (side: PanelSide) => side === "left" || side === "pages";

/** What stays free for the middle: a canvas needs room for its toolbar; a page preview scales to fit, so it needs less. */
const canvasMin = size["canvas-min-w"];
const pageMin = size["preview-min-w"];

/** A width kept within the pane's limits, and, when `room` (the workspace less the other pane) is known, leaving the middle its share. */
export function clampPanel(side: PanelSide, w: number, room = Infinity): number {
  const min = size[side === "doc" ? "pane-form-min-w" : "pane-min-w"];
  const cap = size[onLeft(side) ? "pane-left-max-w" : "pane-right-max-w"];
  const middle = side === "pages" || side === "doc" ? pageMin : canvasMin;
  return Math.round(Math.max(min, Math.min(cap, room - middle, w)));
}

const read = (): Partial<Record<PanelSide, number>> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Record<PanelSide, number>>;
  } catch {
    return {};
  }
};

export function usePanelWidths() {
  const [widths, setWidths] = useState<Partial<Record<PanelSide, number>>>(read);
  const width = (side: PanelSide) => clampPanel(side, widths[side] ?? DEFAULTS[side]);
  const set = useCallback((side: PanelSide, w: number | null) => {
    setWidths((cur) => {
      const next = { ...cur };
      if (w === null) delete next[side];
      else next[side] = clampPanel(side, w);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* private mode: widths last for this visit only */
      }
      return next;
    });
  }, []);
  return { width, set };
}

/** A handle on a panel's inner edge. `side` is which panel it resizes; `other` is the opposite panel's width (0 if hidden). */
export function PanelHandle({ side, width, other, onResize }: { side: PanelSide; width: number; other: number; onResize: (w: number | null) => void }) {
  const left = onLeft(side);
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    const host = el.parentElement!.getBoundingClientRect();
    el.setPointerCapture(e.pointerId);
    el.classList.add("dragging");
    document.body.classList.add("col-resizing");
    const move = (ev: PointerEvent) => {
      const raw = left ? ev.clientX - host.left : host.right - ev.clientX;
      onResize(clampPanel(side, raw, host.width - other));
    };
    const up = () => {
      el.classList.remove("dragging");
      document.body.classList.remove("col-resizing");
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  const style = { [left ? "--handle-left" : "--handle-right"]: `${width}px` } as CSSProperties;
  return (
    <div
      className={`panel-handle ${left ? "left" : "right"}`}
      style={style}
      role="separator"
      aria-orientation="vertical"
      aria-label={LABEL[side]}
      title="Drag to resize · double-click to reset"
      onPointerDown={down}
      onDoubleClick={() => onResize(null)}
    />
  );
}
