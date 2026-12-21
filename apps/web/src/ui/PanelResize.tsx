import { useCallback, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { size } from "@signal/tokens";

/**
 * Side panels you can drag wider or narrower (Figma-style), remembered per browser.
 * The workspace grid reads the widths from --left-w and --right-w; the handles sit
 * on the panels' inner edges. Double-click a handle to go back to the default.
 */
export type PanelSide = "left" | "right" | "site";

const KEY = "rigg.panelWidths";
const DEFAULTS: Record<PanelSide, number> = { left: size["panel-w"], right: size["panel-w"], site: size["site-panel-w"] };
/** Narrowest a panel goes. The widest leaves the map room for its toolbar (MAP_MIN). */
const MIN = size["popover-sm"];
const MAP_MIN = size["modal-w"];

const read = (): Partial<Record<PanelSide, number>> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Record<PanelSide, number>>;
  } catch {
    return {};
  }
};

export function usePanelWidths() {
  const [widths, setWidths] = useState<Partial<Record<PanelSide, number>>>(read);
  const width = (side: PanelSide) => widths[side] ?? DEFAULTS[side];
  const set = useCallback((side: PanelSide, w: number | null) => {
    setWidths((cur) => {
      const next = { ...cur };
      if (w === null) delete next[side];
      else next[side] = Math.round(w);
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
  const left = side === "left";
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
      const max = Math.max(MIN, host.width - other - MAP_MIN);
      onResize(Math.min(max, Math.max(MIN, raw)));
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
      aria-label={left ? "Resize Layers" : "Resize the right panel"}
      title="Drag to resize · double-click to reset"
      onPointerDown={down}
      onDoubleClick={() => onResize(null)}
    />
  );
}
