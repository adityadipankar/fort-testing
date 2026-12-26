import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { TipId } from "@signal/core";
import { gap } from "@signal/tokens";
import { api } from "../api";
import { getSession, setSession } from "../session";
import { useExitAnimation } from "../ui/useExitAnimation";

/** How long a tip they know stays up. */
const KNOWN_MS = 5000;

const WORDS: Record<TipId, string> = {
  trace_mark: "Mark the corners right inside the walls for best results. You can add doors, windows and gaps at any time.",
  trace_found: "Rigg traced the room. Drag a corner or a wall to change it, or press Clear to click the corners yourself.",
  trace_auto: "Rigg draws the walls, doors and windows from your drawing, and hides the drawing under them. Press Edit trace to change anything, or bring the drawing back from the right pane.",
  trace_done: "Draw the room over the picture: its walls, doors and windows, in any order. Press Done when you're finished. The picture is then hidden, and you can bring it back from the right pane.",
};

/**
 * Above the tracing toolbar (Aditya, 2026-12-25): the first time it waits for
 * "Got it", which is remembered with the account, and later it goes by itself.
 */
export function TraceTip({ id, onClose }: { id: TipId; onClose: () => void }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  useExitAnimation(pop);
  // Older servers don't say what was shown: then it is taken as known.
  const [known] = useState(() => getSession()?.user.toursSeen?.includes(id) ?? true);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!known) return;
    const timer = setTimeout(() => close.current(), KNOWN_MS);
    return () => clearTimeout(timer);
  }, [known]);
  const gotIt = () => {
    const s = getSession();
    if (s?.user.toursSeen && !s.user.toursSeen.includes(id)) setSession({ ...s, user: { ...s.user, toursSeen: [...s.user.toursSeen, id] } });
    void api.tourSeen(id).catch(() => undefined);
    onClose();
  };
  // Goes along with the toolbar. On the body, as the sheet the toolbar is on cuts off what is beyond it.
  useLayoutEffect(() => {
    let raf = 0;
    const follow = () => {
      const bar = anchor.current?.parentElement?.getBoundingClientRect();
      const p = pop.current;
      if (bar && p) {
        const above = bar.top - p.offsetHeight - gap.sm;
        p.style.left = `${Math.max(gap.sm, Math.min(window.innerWidth - p.offsetWidth - gap.sm, (bar.left + bar.right - p.offsetWidth) / 2))}px`;
        p.style.top = `${above >= gap.sm ? above : bar.bottom + gap.sm}px`;
      }
      raf = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <>
      <span ref={anchor} hidden />
      {createPortal(
        <div ref={pop} className="trace-tip" role="status">
          <p>{WORDS[id]}</p>
          {!known && (
            <button type="button" className="btn primary" onClick={(e) => (e.currentTarget.blur(), gotIt())}>
              Got it
            </button>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
