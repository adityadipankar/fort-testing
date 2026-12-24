interface Pt {
  x: number;
  y: number;
}
interface Size {
  w: number;
  h: number;
}
/** Between the box and the line, and between the box and the edge of the view. */
const GAP = 16;

/** The part of a line that is in view. All of it, if none is. */
function inView(a: Pt, b: Pt, view: Size): [Pt, Pt] {
  let [from, to] = [0, 1];
  const d = { x: b.x - a.x, y: b.y - a.y };
  for (const [p, q] of [[-d.x, a.x], [d.x, view.w - a.x], [-d.y, a.y], [d.y, view.h - a.y]] as const) {
    if (!p) {
      if (q < 0) return [a, b];
    } else if (p < 0) from = Math.max(from, q / p);
    else to = Math.min(to, q / p);
  }
  if (from > to) return [a, b];
  const on = (t: number) => ({ x: a.x + t * d.x, y: a.y + t * d.y });
  return [on(from), on(to)];
}

/**
 * The top left corner of a box that asks about a line, right beside its middle:
 * above a level line and to the right of an upright one, or on the other side
 * where that has no room. It never covers the line unless neither side has room.
 */
export function besideLine(a: Pt, b: Pt, box: Size, view: Size): Pt {
  const [p, q] = inView(a, b, view);
  const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  // Square to the line, pointing up, or right where the line is upright.
  let n = long ? { x: (b.y - a.y) / long, y: (a.x - b.x) / long } : { x: 0, y: -1 };
  if (Math.abs(n.y) < 0.01 ? n.x < 0 : n.y > 0) n = { x: -n.x, y: -n.y };
  const away = (Math.abs(n.x) * box.w + Math.abs(n.y) * box.h) / 2 + GAP;
  const [first, other] = [1, -1].map((side) => {
    const free = { x: mid.x + side * n.x * away - box.w / 2, y: mid.y + side * n.y * away - box.h / 2 };
    const kept = { x: Math.max(GAP, Math.min(free.x, view.w - box.w - GAP)), y: Math.max(GAP, Math.min(free.y, view.h - box.h - GAP)) };
    // Being pushed along the line does no harm: only toward it.
    return { kept, pushed: Math.max(0, side * ((free.x - kept.x) * n.x + (free.y - kept.y) * n.y)) };
  }) as [{ kept: Pt; pushed: number }, { kept: Pt; pushed: number }];
  return (first.pushed <= other.pushed ? first : other).kept;
}
