import type { Point } from "@signal/core";

/** How the flowmap draws cables: in full, as short stubs that open on hover, or not at all. */
export type CableMode = "show" | "hint" | "hide";
export const CABLE_MODES: { id: CableMode; label: string }[] = [
  { id: "show", label: "Show" },
  { id: "hint", label: "Hint" },
  { id: "hide", label: "Hide" },
];

/** Show → Hint → Hide → Show (⇧C). */
export const nextCableMode = (m: CableMode): CableMode => (m === "show" ? "hint" : m === "hint" ? "hide" : "show");

/** The first `len` of a polyline, walking from its first point; the whole line if it is shorter. */
export function lead(points: Point[], len: number): Point[] {
  if (points.length < 2 || len <= 0) return points.slice(0, 1);
  const out: Point[] = [points[0]!];
  let left = len;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d >= left) {
      const t = d === 0 ? 0 : left / d;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      return out;
    }
    out.push(b);
    left -= d;
  }
  return out;
}

/** A cable's two stubs in Hint mode: `len` from each end, each starting at its port. */
export const stubs = (points: Point[], len: number): [Point[], Point[]] => [lead(points, len), lead([...points].reverse(), len)];

/** In Hint mode a cable opens in full while one of its ports or its stub is hovered, or while it (or a card it joins) is selected. */
export function revealed(c: { id: string; from: string; to: string }, at: { hoverPort?: string | null; hoverCable?: string | null; active?: boolean }): boolean {
  return !!at.active || at.hoverCable === c.id || (!!at.hoverPort && (at.hoverPort === c.from || at.hoverPort === c.to));
}
