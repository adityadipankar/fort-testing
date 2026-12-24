import { gap, size } from "@signal/tokens";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../ui/Icon";
import { Popover, type Anchor } from "../ui/Popover";

/** Less room than this below the button and the popup opens upwards. */
const ROOM = 320;

/**
 * The icon beside an item's dropdown, and the popup it opens with the item's
 * values for this job (price, cost, margin…), so the panel stays short
 * (Aditya, 2026-12-24).
 */
export function ItemValues({ label = "Price and details", startOpen, onStarted, children }: { label?: string; /** Open by itself once: a device just started from scratch has everything to fill in. */ startOpen?: boolean; onStarted?: () => void; children: ReactNode }) {
  const button = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<Anchor | null>(null);
  const open = () => {
    const r = button.current!.getBoundingClientRect();
    const above = window.innerHeight - r.bottom < ROOM;
    // Its right edge under the button's; Popover keeps it on screen.
    setAt({ x: r.right - size["popover-w"], y: above ? r.top : r.bottom + gap.xs, above, held: !above });
  };
  const close = useCallback(() => {
    // Keep what was being typed: a field saves when it's left.
    if (body.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    setAt(null);
  }, []);
  useEffect(() => {
    if (!startOpen) return;
    open();
    onStarted?.();
  }, [startOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = !!at;
  useEffect(() => {
    if (!shown) return;
    body.current?.focus();
    // The map's own keys rest meanwhile: Esc closes the popup, not the selection, and Delete leaves the device alone.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // The brand field's list closes first.
        if (e.target instanceof Element && e.target.getAttribute("aria-expanded") === "true" && body.current?.contains(e.target)) return;
        e.stopImmediatePropagation();
        setAt(null);
      } else if (!e.metaKey && !e.ctrlKey && !(e.target instanceof Element && e.target.matches("input, select, textarea"))) e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [shown]);
  return (
    <>
      <button ref={button} type="button" className={`icon-btn item-values-btn${shown ? " on" : ""}`} title={label} aria-label={label} aria-haspopup="dialog" aria-expanded={shown} onClick={() => (shown ? close() : open())}>
        <Icon name="sliders" />
      </button>
      {at &&
        createPortal(
          <Popover anchor={at} onClose={close}>
            <div ref={body} className="panel item-values" role="dialog" aria-label={label} tabIndex={-1}>
              <div className="section">
                <h3>{label}</h3>
                {children}
              </div>
            </div>
          </Popover>,
          document.body,
        )}
    </>
  );
}
