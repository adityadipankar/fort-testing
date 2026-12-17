import { useEffect, type ReactNode } from "react";

export interface Anchor {
  x: number;
  y: number;
}

/** A floating panel placed next to an anchor point, kept on screen; Esc or a click outside closes it. */
export function Popover({ anchor, onClose, children, width = 360 }: { anchor: Anchor; onClose: () => void; children: ReactNode; width?: number }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const left = Math.max(8, Math.min(anchor.x, window.innerWidth - width - 8));
  const top = Math.max(8, Math.min(anchor.y, window.innerHeight - 560 - 8));
  return (
    <>
      <div className="popover-scrim" onMouseDown={onClose} />
      <div className="popover" style={{ left, top, width }} onMouseDown={(e) => e.stopPropagation()}>
        {children}
      </div>
    </>
  );
}
