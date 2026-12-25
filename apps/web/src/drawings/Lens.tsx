import type { CSSProperties, ReactNode } from "react";
import type { Point } from "@signal/core";

/** How wide the view is, how much closer it looks, and how far it stays from the pointer, in screen pixels. */
const [WIDE, CLOSER, OFF] = [144, 4, 28];

/**
 * The drawing seen closer, beside the pointer, while a corner or the back of a
 * wall is put in its place (Aditya, 2026-12-25). `at` is that place on the
 * stage, `image` the page as the stage has it, and `children` what is drawn on
 * it there.
 */
export function Lens({ at, size, src, image, children }: { at: Point; size: { w: number; h: number }; src: string; image: { x: number; y: number; width: number; height: number; deg: number }; children: ReactNode }) {
  const beside = (v: number, room: number, first: 1 | -1) => {
    const [after, before] = [v + OFF, v - OFF - WIDE];
    const [one, other] = first > 0 ? [after, before] : [before, after];
    return one >= 0 && one + WIDE <= room ? one : other;
  };
  const place: CSSProperties = { left: beside(at.x, size.w, 1), top: beside(at.y, size.h, -1), width: WIDE, height: WIDE };
  const half = WIDE / 2 / CLOSER;
  return (
    <div className="fp-lens" style={place} aria-hidden="true">
      <img
        src={src}
        alt=""
        draggable={false}
        style={{ left: WIDE / 2 + (image.x - at.x) * CLOSER, top: WIDE / 2 + (image.y - at.y) * CLOSER, width: image.width * CLOSER, height: image.height * CLOSER, ...(image.deg ? { transform: `rotate(${image.deg}deg)`, transformOrigin: "0 0" } : {}) }}
      />
      <svg width={WIDE} height={WIDE} viewBox={`${at.x - half} ${at.y - half} ${2 * half} ${2 * half}`}>
        {children}
      </svg>
    </div>
  );
}
