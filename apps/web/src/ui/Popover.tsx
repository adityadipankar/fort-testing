import { gap, inset, size } from "@signal/tokens";
import { useEffect, useRef, type ReactNode } from "react";
import { useExitAnimation } from "./useExitAnimation";

export interface Anchor {
  x: number;
  y: number;
  /** Open upwards: `y` is the edge the popover's bottom sits just above (a toolbar's top). */
  above?: boolean;
  /** Start exactly at `y` and shrink to fit, rather than sliding up to make room. */
  held?: boolean;
}

/** A floating panel placed next to an anchor point, kept on screen; Esc or a click outside closes it. */
/** Popover widths from the design tokens: sm 240, md 300, lg 360. */
const WIDTH = { sm: size["popover-sm"], md: size["popover-md"], lg: size["popover-w"] } as const;

export function Popover({ anchor, onClose, children, width: w = "lg" }: { anchor: Anchor; onClose: () => void; children: ReactNode; width?: keyof typeof WIDTH }) {
  const width = WIDTH[w];
  const margin = inset.sm;
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const left = Math.max(margin, Math.min(anchor.x, window.innerWidth - width - margin));
  const place = anchor.above
    ? { bottom: window.innerHeight - anchor.y + gap.sm, maxHeight: Math.min(size["popover-max-h"], anchor.y - gap.sm - margin) }
    : anchor.held
    ? { top: anchor.y, maxHeight: Math.min(size["popover-max-h"], window.innerHeight - anchor.y - margin) }
    : { top: Math.max(margin, Math.min(anchor.y, window.innerHeight - size["popover-max-h"] - margin)) };
  return (
    <>
      <div className="popover-scrim" onMouseDown={onClose} />
      <div ref={ref} className={`popover ${anchor.above ? "above" : "below"}`} style={{ left, width, ...place }} onMouseDown={(e) => e.stopPropagation()}>
        {children}
      </div>
    </>
  );
}
