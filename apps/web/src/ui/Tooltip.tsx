import { gap, size } from "@signal/tokens";
import { useEffect, useRef, useState } from "react";

/**
 * One app-wide tooltip in place of the browser's native `title` bubble.
 *
 * Any element with a `title` gets it: on hover the title moves to `data-tip`
 * (and to `aria-label` when the element has no accessible name of its own),
 * so the native bubble never shows. A trailing "(V)" or "(⌘Z)" becomes a
 * shortcut hint in grey, like "Select and move  V".
 *
 * The first tip waits a moment; moving straight on to a neighbour shows the
 * next one at once, so scanning a toolbar feels quick.
 */
const DELAY = 500;
const WARM = 600;
const SHORTCUT = /\s*\(([^()]{1,8})\)$/;

interface Tip {
  text: string;
  key?: string;
  x: number;
  y: number;
  above: boolean;
}

function tipTarget(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) return null;
  const el = node.closest<HTMLElement>("[title], [data-tip]");
  if (!el || el.matches("input, textarea, select, iframe")) return null;
  const title = el.getAttribute("title");
  if (title) {
    el.dataset.tip = title;
    el.removeAttribute("title");
    if (!el.getAttribute("aria-label") && !el.textContent?.trim()) el.setAttribute("aria-label", title.replace(SHORTCUT, ""));
  }
  return el.dataset.tip ? el : null;
}

export function Tooltip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const timer = useRef<number>(0);
  const warmUntil = useRef(0);
  const current = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const hide = () => {
      window.clearTimeout(timer.current);
      if (current.current) warmUntil.current = Date.now() + WARM;
      current.current = null;
      setTip(null);
    };
    const show = (el: HTMLElement) => {
      if (!el.isConnected) return;
      const r = el.getBoundingClientRect();
      const raw = el.dataset.tip ?? "";
      const m = raw.match(SHORTCUT);
      const above = r.top > window.innerHeight / 2;
      // In a two-row toolbar the bubble clears the whole bar, so a bottom button's name never covers the button above it.
      const edge = el.closest(".toolbar.two-row")?.getBoundingClientRect() ?? r;
      setTip({ text: m ? raw.slice(0, m.index) : raw, key: m?.[1], x: r.left + r.width / 2, y: above ? edge.top - gap.sm : edge.bottom + gap.sm, above });
    };
    const over = (e: PointerEvent) => {
      const el = tipTarget(e.target);
      if (el === current.current) return;
      hide();
      if (!el) return;
      current.current = el;
      if (Date.now() < warmUntil.current) show(el);
      else timer.current = window.setTimeout(() => show(el), DELAY);
    };
    const out = (e: PointerEvent) => {
      if (current.current && !current.current.contains(e.relatedTarget as Node | null)) hide();
    };
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("pointerdown", hide, true);
    document.addEventListener("keydown", hide, true);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("blur", hide);
    return () => {
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("keydown", hide, true);
      document.removeEventListener("pointerdown", hide, true);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", hide);
      window.clearTimeout(timer.current);
    };
  }, []);

  if (!tip) return null;
  // Keep the bubble inside the window; CSS centres it on x and lifts it above y when needed.
  const half = size["popover-sm"] / 2;
  const x = Math.min(Math.max(tip.x, half), window.innerWidth - half);
  return (
    <div className={`tip ${tip.above ? "above" : "below"}`} role="tooltip" style={{ left: x, top: tip.y }}>
      {tip.text}
      {tip.key && <span className="tip-key">{tip.key}</span>}
    </div>
  );
}
