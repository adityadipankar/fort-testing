import type { TourId } from "@signal/core";
import { breakpoint, gap } from "@signal/tokens";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { track } from "../analytics";
import { api } from "../api";
import { getSession, setSession } from "../session";
import { useExitAnimation } from "../ui/useExitAnimation";
import { TourArt } from "./art";
import { placeBeside } from "./place";
import { TOURS, type TourStep } from "./steps";

/** How long a screen settles before its tour opens, and how often to look again while something is in the way. */
const SETTLE_MS = 800;

/** The part of the page a step points at, if it's on screen now. */
function targetOf(step: TourStep): HTMLElement | null {
  for (const name of step.target) {
    for (const el of document.querySelectorAll<HTMLElement>(`[data-tour~="${name}"]`)) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (step.scroll) return el;
      const x = (Math.max(0, r.left) + Math.min(window.innerWidth, r.right)) / 2;
      const y = (Math.max(0, r.top) + Math.min(window.innerHeight, r.bottom)) / 2;
      // Scrolled or panned out of sight counts as not there.
      if (document.elementsFromPoint(x, y).some((hit) => el.contains(hit))) return el;
    }
  }
  return null;
}

const stepsFor = (id: TourId, canEdit: boolean) => TOURS[id].filter((s) => canEdit || !s.edit);
const onScreen = (id: TourId, canEdit: boolean) => stepsFor(id, canEdit).filter(targetOf);

/** Something else has their attention: a dialog, the cookie question, or typing. */
const busy = () =>
  document.visibilityState !== "visible" ||
  !!document.querySelector(".modal-scrim:not(.exit-ghost), .popover-scrim, #rigg-consent") ||
  !!document.activeElement?.matches("input, textarea, [contenteditable='true']");

/**
 * A screen's guided tour. It opens by itself the first time someone comes to
 * the screen (once per account, on any computer), and `start` replays it.
 */
export function useTour(id: TourId | undefined, canEdit: boolean) {
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const start = () => {
    if (!id) return;
    const found = onScreen(id, canEdit);
    setSteps(found.length ? found : null);
    if (found.length) track("tour_start", { tour: id, replay: true });
  };
  useEffect(() => {
    // Older servers don't say what was shown: then leave tours to the ? menu.
    const seen = getSession()?.user.toursSeen;
    if (!id || !seen || seen.includes(id) || window.innerWidth <= breakpoint.tablet) return;
    const timer = setInterval(() => {
      if (busy()) return;
      const found = onScreen(id, canEdit);
      // One lone step isn't a tour (a file they can only look at).
      if (found.length < 2) return;
      clearInterval(timer);
      const s = getSession();
      if (!s?.user.toursSeen || s.user.toursSeen.includes(id)) return;
      setSession({ ...s, user: { ...s.user, toursSeen: [...s.user.toursSeen, id] } });
      void api.tourSeen(id).catch(() => undefined);
      track("tour_start", { tour: id, replay: false });
      setSteps(found);
    }, SETTLE_MS);
    return () => clearInterval(timer);
  }, [id, canEdit]);
  return { available: !!id && stepsFor(id, canEdit).length > 0, start, element: id && steps && <Tour id={id} steps={steps} onClose={() => setSteps(null)} /> };
}

function Tour({ id, steps, onClose }: { id: TourId; steps: TourStep[]; onClose: () => void }) {
  const [n, setN] = useState(0);
  const end = (done: boolean) => {
    track(done ? "tour_done" : "tour_skip", { tour: id, step: n + 1 });
    onClose();
  };
  const next = () => {
    // Pass over a step whose control has gone since the tour started.
    const to = steps.findIndex((s, i) => i > n && targetOf(s));
    if (to < 0) end(true);
    else setN(to);
  };
  const skip = useRef(end);
  skip.current = end;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Esc closes whatever is open on top first.
      if (e.key !== "Escape" || document.querySelector(".modal-scrim:not(.exit-ghost), .popover-scrim, .ctx-menu:not(.exit-ghost)")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      skip.current(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  // On the body, so the popup isn't cut off by the panel its ? button sits in.
  return createPortal(<Step key={n} step={steps[n]!} n={n} of={steps.length} onNext={next} onSkip={() => end(false)} />, document.body);
}

function Step({ step, n, of, onNext, onSkip }: { step: TourStep; n: number; of: number; onNext: () => void; onSkip: () => void }) {
  const pop = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const nextBtn = useRef<HTMLButtonElement>(null);
  useExitAnimation(pop);
  const last = n === of - 1;

  // Follows its control as panels resize, the page scrolls or the map moves.
  useLayoutEffect(() => {
    let el = targetOf(step);
    if (step.scroll) el?.scrollIntoView({ block: "center" });
    let raf = 0;
    const follow = () => {
      if (!el?.isConnected) el = targetOf(step);
      const p = pop.current;
      const o = ring.current;
      if (el && p && o) {
        const r = el.getBoundingClientRect();
        const at = placeBeside(r, { width: p.offsetWidth, height: p.offsetHeight }, { width: window.innerWidth, height: window.innerHeight }, step.side);
        p.dataset.side = at.side;
        p.style.left = `${at.left}px`;
        p.style.top = `${at.top}px`;
        p.style.setProperty("--tour-arrow", `${at.arrow}px`);
        // A whole canvas or panel is ringed just inside its edge, a control just outside.
        const out = at.side === "inside" || r.height > window.innerHeight / 2 ? -gap.xs : gap.xs;
        // Kept off the window's edge, where one side of the ring would be cut off.
        const left = Math.max(gap.xs, r.left - out);
        const top = Math.max(gap.xs, r.top - out);
        o.style.left = `${left}px`;
        o.style.top = `${top}px`;
        o.style.width = `${Math.min(window.innerWidth - gap.xs, r.right + out) - left}px`;
        o.style.height = `${Math.min(window.innerHeight - gap.xs, r.bottom + out) - top}px`;
      }
      raf = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(raf);
  }, [step]);

  useEffect(() => {
    if (!document.activeElement?.matches("input, textarea, [contenteditable='true']")) nextBtn.current?.focus({ preventScroll: true });
  }, []);

  return (
    <>
      <div ref={ring} className="tour-ring" aria-hidden />
      {/* Keys pressed on its buttons stay here: the editors' shortcuts don't also act on them. */}
      <div ref={pop} className="tour-pop" role="dialog" aria-labelledby="tour-title" aria-describedby="tour-body" onKeyDown={(e) => (e.key === " " || e.key === "Enter") && e.stopPropagation()}>
        <span className="tour-arrow" aria-hidden />
        <TourArt art={step.art} />
        <div className="tour-copy">
          <h2 id="tour-title" className="text-body w-semibold">
            {step.title}
          </h2>
          <p id="tour-body" className="text-body-sm muted">
            {step.body}
          </p>
          <div className="tour-foot">
            <span className="faint text-caption grow">
              {n + 1} of {of}
            </span>
            {!last && (
              <button type="button" className="btn ghost" onClick={onSkip}>
                Skip tour
              </button>
            )}
            <button ref={nextBtn} type="button" className="btn primary" onClick={onNext}>
              {last ? "Done" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
