import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { SHEET_SIZES, type SheetSize } from "@signal/core";
import { PX_PER_MM, Thumb } from "../ui/PageView";

/** Clear space around a sheet that isn't among the pages yet, in screen pixels. */
const MARGIN = 32;
/** What is worked on stays this far inside the sheet's frame, so that its line shows. */
export const INSIDE_MM = 0.2;
/** From the edges of the paper to there, and to just above its title block. */
const INSET_MM = 7 + INSIDE_MM;
const TITLE_MM = 7 + 19 + INSIDE_MM;
/** A wheel that counts in lines moves this much for each. */
const LINE_PX = 16;

interface Place {
  x: number;
  y: number;
  /** Screen pixels for a millimeter of paper. */
  px: number;
}

/**
 * One sheet, with something to work on where its drawing goes. It lies right
 * over its page in the preview and moves along with it, so nothing on the
 * screen shifts or changes size when the work starts and ends.
 */
export function OnSheet({
  paper,
  head,
  html = "",
  over,
  partId,
  fresh,
  children,
}: {
  paper: SheetSize;
  head: string;
  /** The sheet as it is now, for its frame and title block. */
  html?: string;
  /** The preview's window. */
  over: () => HTMLIFrameElement | null;
  /** The part whose page this is. Without one, the sheet is by itself on the desk. */
  partId?: string;
  /** A file just added: all of the sheet is brought into view, to pick from. */
  fresh?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<(Place & { alone: boolean }) | null>(null);
  const { widthMm, heightMm } = SHEET_SIZES[paper];
  const frame = useRef(over);
  frame.current = over;
  const drawn = !!html;
  useLayoutEffect(() => {
    const el = ref.current!;
    const win = frame.current()?.contentWindow;
    // Double-clicked in the preview, that has the keyboard, and Delete and Esc would go there.
    if (document.activeElement === frame.current()) (document.activeElement as HTMLElement).blur();
    const doc = win?.document;
    const page = () => (partId ? doc?.querySelector(`.page[data-block="${CSS.escape(partId)}"]`) : null);
    /** Where the page is on the screen. Browsers differ on whether the preview's zoom is counted in, so go by its width. */
    const onPage = (): Place | null => {
      const r = page()?.getBoundingClientRect();
      if (!doc || !r?.width) return null;
      const width = widthMm * PX_PER_MM * (Number(doc.documentElement.style.zoom) || 1);
      const k = width / r.width;
      return { x: r.left * k, y: r.top * k, px: width / widthMm };
    };
    const measure = () => {
      const p = onPage();
      if (p) return setPlace({ ...p, alone: false });
      const px = Math.min((el.clientWidth - 2 * MARGIN) / widthMm, (el.clientHeight - 2 * MARGIN) / heightMm);
      setPlace(px > 0 ? { x: (el.clientWidth - widthMm * px) / 2, y: (el.clientHeight - heightMm * px) / 2, px, alone: true } : null);
    };
    // Opened from the list or the settings, its page may be somewhere else.
    const p = onPage();
    if (p) {
      const h = heightMm * p.px;
      const shown = Math.min(p.y + h, el.clientHeight) - Math.max(p.y, 0);
      if (shown < Math.min(h, el.clientHeight) * (fresh ? 0.99 : 0.5)) page()!.scrollIntoView({ block: "center", behavior: "instant" });
    }
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (doc) ro.observe(doc.body);
    win?.addEventListener("scroll", measure);
    // And when the pages have been fitted to another size.
    win?.addEventListener("resize", measure);
    const onWheel = (e: WheelEvent) => {
      const at = e.target as Element;
      // The drawing pans by itself when zoomed in, and lists on the sheet scroll by themselves.
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || (at.closest(".fp-paper") && !at.closest(".fp-stage, .fp-above.bar"))) return;
      win?.scrollBy({ top: e.deltaMode ? e.deltaY * LINE_PX : e.deltaY, behavior: "instant" });
      measure();
    };
    el.addEventListener("wheel", onWheel);
    return () => {
      ro.disconnect();
      win?.removeEventListener("scroll", measure);
      win?.removeEventListener("resize", measure);
      el.removeEventListener("wheel", onWheel);
    };
  }, [partId, drawn, widthMm, heightMm]);
  return (
    <div ref={ref} className={`fp-desk${place && !place.alone ? " over" : ""}`}>
      {place && (
        <div className={`fp-sheet${html ? "" : " bare"}`} style={{ left: place.x, top: place.y, width: widthMm * place.px, height: heightMm * place.px }}>
          {/* Over its page, the preview shows the frame and title block; a copy would hide the drawing until its pictures load. */}
          {place.alone && <Thumb head={head} html={html} pxW={widthMm * PX_PER_MM} pxH={heightMm * PX_PER_MM} width={widthMm * place.px} />}
          <div className="fp-paper" style={{ inset: `${INSET_MM * place.px}px ${INSET_MM * place.px}px ${TITLE_MM * place.px}px` }}>
            {children}
          </div>
        </div>
      )}
    </div>
  );
}
