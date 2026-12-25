import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { SHEET_SIZES, type SheetSize } from "@signal/core";
import { PX_PER_MM, Thumb } from "../ui/PageView";

/** Clear space around the sheet, in screen pixels. */
const MARGIN = 32;
/** From the edges of the paper to just inside the sheet's frame, and just above its title block. */
const INSET_MM = 7.2;
const TITLE_MM = 26.2;

/** One sheet by itself on the desk, with something to work on where its drawing goes. */
export function OnSheet({ paper, head, html = "", children }: { paper: SheetSize; head: string; /** The sheet as it is now, for its frame and title block. */ html?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => setRoom({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { widthMm, heightMm } = SHEET_SIZES[paper];
  const px = Math.min((room.w - 2 * MARGIN) / widthMm, (room.h - 2 * MARGIN) / heightMm);
  return (
    <div ref={ref} className="fp-desk">
      {px > 0 && (
        <div className={`fp-sheet ${html ? "" : "bare"}`} style={{ width: widthMm * px, height: heightMm * px }}>
          <Thumb head={head} html={html} pxW={widthMm * PX_PER_MM} pxH={heightMm * PX_PER_MM} width={widthMm * px} />
          <div className="fp-paper" style={{ inset: `${INSET_MM * px}px ${INSET_MM * px}px ${TITLE_MM * px}px` }}>
            {children}
          </div>
        </div>
      )}
    </div>
  );
}
