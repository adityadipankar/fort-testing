import { motion } from "@signal/tokens";
import { useLayoutEffect, useRef, type RefObject } from "react";

const EXIT_MS = parseInt(motion.normal, 10);

/**
 * Lets a floating element animate out however it is closed (Esc, a click
 * outside, picking an item, or its parent simply stopping rendering it).
 *
 * As React removes the element, a static copy of it is left in place with the
 * `exit-ghost` class; its CSS exit animation plays and the copy is removed.
 * The copy takes no clicks, so the UI underneath is usable at once.
 */
export function useExitAnimation(ref: RefObject<HTMLElement | null>) {
  const mountedAt = useRef(0);
  useLayoutEffect(() => {
    mountedAt.current = performance.now();
    const el = ref.current;
    return () => {
      // React's development double-mount runs this straight away: no ghost for that.
      if (!el || !el.isConnected || performance.now() - mountedAt.current < 50) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const r = el.getBoundingClientRect();
      const ghost = el.cloneNode(true) as HTMLElement;
      ghost.classList.add("exit-ghost");
      ghost.setAttribute("aria-hidden", "true");
      ghost.removeAttribute("id");
      Object.assign(ghost.style, { position: "fixed", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, right: "auto", bottom: "auto", maxHeight: "none" });
      document.body.appendChild(ghost);
      const done = () => ghost.remove();
      ghost.addEventListener("animationend", (e) => e.target === ghost && done());
      window.setTimeout(done, EXIT_MS + 100);
    };
  }, [ref]);
}
