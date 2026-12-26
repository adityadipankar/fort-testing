import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { easing, motion } from "@signal/tokens";
import { useExitAnimation } from "../ui/useExitAnimation";

/** How large something is on the screen. */
export interface Size {
  width: number;
  height: number;
}

/**
 * What the "Looking for rooms…" bar becomes when there are none (Aditya,
 * 2026-12-26): it grows from the bar's size, `from`, in the same place, the
 * middle of `canvas`. The drawing behind it stays as it is, picked.
 */
export function NoRooms({ from, canvas, onClose }: { from: Size | null; canvas: HTMLElement; onClose: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  const inside = useRef<HTMLDivElement>(null);
  const ok = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useExitAnimation(card);
  useLayoutEffect(() => {
    const place = () => {
      const r = canvas.getBoundingClientRect();
      Object.assign(card.current!.style, { left: `${r.left + r.width / 2}px`, top: `${r.top + r.height / 2}px` });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [canvas]);
  useLayoutEffect(() => {
    ok.current!.focus({ preventScroll: true });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { offsetWidth: width, offsetHeight: height } = card.current!;
    const timing = { duration: parseInt(motion.slow, 10), easing: easing.out };
    const grows = card.current!.animate(from ? [{ width: `${from.width}px`, height: `${from.height}px` }, { width: `${width}px`, height: `${height}px` }] : [{ opacity: 0 }, { opacity: 1 }], timing);
    const shows = inside.current!.animate([{ opacity: 0 }, { opacity: 1 }], timing);
    return () => (grows.cancel(), shows.cancel());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The drawing behind takes the same keys, and mustn't get these.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.key === "Tab") e.preventDefault();
      if (e.key !== "Escape" && e.key !== "Enter") return;
      e.preventDefault();
      close.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  return createPortal(
    <>
      <div className="fp-none-around" onPointerDown={onClose} />
      <div ref={card} className="fp-none" role="alertdialog" aria-modal="true" aria-labelledby="fp-none-title" aria-describedby="fp-none-how">
        <div ref={inside} className="fp-none-in">
          <h2 id="fp-none-title">No rooms found</h2>
          <p id="fp-none-how">You may trace rooms by hand.</p>
          <button ref={ok} type="button" className="btn primary" onClick={onClose}>
            Got it
          </button>
        </div>
      </div>
    </>,
    document.body,
  );
}
