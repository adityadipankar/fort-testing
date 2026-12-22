import { shapeVertices, type Point, type Shape } from "@signal/core";

/** The two-headed resize pointers, named as in CSS (`ew` = `ew-resize`). */
export type ResizeCursor = "ew" | "ns" | "nwse" | "nesw";

/** The resize pointer nearest to a direction on screen (y down), so it turns with whatever is being resized. */
export function resizeCursor(dx: number, dy: number): ResizeCursor {
  const eighth = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  return (["ew", "nwse", "ns", "nesw"] as const)[((eighth % 4) + 4) % 4]!;
}

/**
 * The resize pointer for a drawn shape's own handle: along the diagonal at a
 * rectangle's corner, outwards at any other corner, along a line at its ends,
 * and along the radius at a circle's edge. Matches the handles SurveyCanvas
 * draws (a circle's only handle is point 1).
 */
export function vertexCursor(s: Shape, index: number): ResizeCursor {
  const pts = shapeVertices(s);
  const at = pts[index]!;
  if (s.kind === "circle") return resizeCursor(at.x - pts[0]!.x, at.y - pts[0]!.y);
  if (s.kind === "rectangle") return index % 2 ? "nesw" : "nwse";
  const open = s.kind === "line" || !s.closed;
  const prev = pts[index - 1] ?? (open ? undefined : pts[pts.length - 1]);
  const next = pts[index + 1] ?? (open ? undefined : pts[0]);
  const unit = (p?: Point) => {
    if (!p) return { x: 0, y: 0 };
    const len = Math.hypot(at.x - p.x, at.y - p.y) || 1;
    return { x: (at.x - p.x) / len, y: (at.y - p.y) / len };
  };
  const a = unit(prev);
  const b = unit(next);
  const out = { x: a.x + b.x, y: a.y + b.y };
  // Partway along a straight side there is no corner to point out of: pull across the side.
  return Math.hypot(out.x, out.y) < 0.01 ? resizeCursor(-a.y, a.x) : resizeCursor(out.x, out.y);
}
