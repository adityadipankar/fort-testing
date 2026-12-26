import { hasWalls, openingsOnWalls, type PlanWall } from "@signal/core";
import { palette } from "@signal/tokens";
import type { MiniPlan } from "./elevationMarks";
import { PLAN_BACK } from "./export";
import { eachRoom, openingShape, swing, wallShapes } from "./floorPlan";

/*
 * The room's floor plan in small, in the title block of its elevations and
 * close-ups, with the wall the page is of picked out (Aditya, 2026-12-26).
 * Only walls, doors and windows, the same way round as on the floor plan's own
 * sheet.
 */

const P = palette.print;
const SHOWN = palette.primary[700];
/** The most it takes of the title block, in millimetres of paper, with the room its arrows need. */
const WIDE = 35;
const HIGH = 17;
/** How wide its lines are: the wall it is about, the other walls, and doors and windows. */
const [THICK, WALL, THIN] = [0.8, 0.25, 0.15];
const DOT_R = 0.8;
/** The clear line around a dot. */
const RING = 0.35;
/** The arrow to a wall, outside it: how far off its tip stays, how long it is, and half as wide as its back is. */
const [OFF, LONG, HALF] = [0.5, 1.3, 0.8];

type Pt = { x: number; y: number };

/** Its place on the paper, or nothing when the room has no outline to draw. */
function placed({ plan }: MiniPlan) {
  const rooms = eachRoom(plan).filter(hasWalls);
  if (!rooms.length) return null;
  const turned = (p: Pt) => swing(p, plan.angle);
  // Doors that open out swing past the walls, so they count too.
  const swings = rooms.flatMap((r) => openingsOnWalls(r).flatMap(({ opening, from, to }) => (opening.kind === "door" && opening.flipY ? [from, to].map((p) => ({ p, by: Math.hypot(to.x - from.x, to.y - from.y) })) : [])));
  const at = [...rooms.flatMap((r) => r.room.map((p) => ({ p, by: 0 }))), ...swings].map(({ p, by }) => ({ ...turned(p), by }));
  const [x0, x1] = [Math.min(...at.map((p) => p.x - p.by)), Math.max(...at.map((p) => p.x + p.by))];
  const [y0, y1] = [Math.min(...at.map((p) => p.y - p.by)), Math.max(...at.map((p) => p.y + p.by))];
  // Outside every wall there is space for its arrow, so the plan is in the same place on each page.
  const edge = THICK / 2 + OFF + LONG;
  const scale = Math.min((WIDE - 2 * edge) / Math.max(x1 - x0, 1e-6), (HIGH - 2 * edge) / Math.max(y1 - y0, 1e-6));
  const on = (p: Pt): Pt => {
    const q = turned(p);
    return { x: edge + (q.x - x0) * scale, y: edge + (q.y - y0) * scale };
  };
  return { rooms, scale, on, width: (x1 - x0) * scale + 2 * edge, height: (y1 - y0) * scale + 2 * edge };
}

/** The small plan as a picture of its own, or nothing when there is none to draw. */
export function miniPlanSvg(mini: MiniPlan | undefined): string {
  const at = mini && placed(mini);
  if (!mini || !at) return "";
  const { rooms, scale, on, width, height } = at;
  const n = (v: number) => String(Math.round(v * 100) / 100);
  // Every wall is one line, along its room.
  const walls = rooms.map((r) => {
    const cut = openingsOnWalls(r);
    const { face } = wallShapes(r, cut, on, scale);
    const openings = cut.map((o) => openingShape(o, r.room, on, 0).thin).join("");
    return `<path d="${face}" fill="none" stroke="${P.line}" stroke-width="${WALL}" stroke-linejoin="round"/>${openings ? `<path d="${openings}" fill="none" stroke="${P.line}" stroke-width="${THIN}"/>` : ""}`;
  });
  // It ends flush with the walls it meets. Where the next one is picked too, the corner between them is filled.
  const picked = mini.walls.flatMap((wall) =>
    wall.edges.map(({ a, b }) => {
      const [p, q] = [on(a), on(b)];
      const long = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const u = { x: ((q.x - p.x) / long) * (WALL / 2), y: ((q.y - p.y) / long) * (WALL / 2) };
      return { p, q, line: `<line class="mp-wall" data-wall="${wall.key}" x1="${n(p.x - u.x)}" y1="${n(p.y - u.y)}" x2="${n(q.x + u.x)}" y2="${n(q.y + u.y)}" stroke="${SHOWN}" stroke-width="${THICK}"/>` };
    }),
  );
  const corners = picked.flatMap(({ q }, i) => picked.filter(({ p }, k) => k !== i && Math.hypot(p.x - q.x, p.y - q.y) < 0.01).map(() => `<rect class="mp-corner" x="${n(q.x - THICK / 2)}" y="${n(q.y - THICK / 2)}" width="${THICK}" height="${THICK}" fill="${SHOWN}"/>`));
  /** An arrow at the middle of a wall, or of its longest stretch, pointing at it from outside. */
  const arrows = mini.walls.map((wall) => {
    const e = wall.edges.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a));
    const m = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
    const [p, q] = [on(m), on({ x: m.x + e.out.x, y: m.y + e.out.y })];
    const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const out = { x: (q.x - p.x) / l, y: (q.y - p.y) / l };
    const xy = (o: number, s: number) => `${n(p.x + out.x * o - out.y * s)} ${n(p.y + out.y * o + out.x * s)}`;
    const tip = THICK / 2 + OFF;
    return `<path class="mp-arrow" d="M${xy(tip, 0)}L${xy(tip + LONG, HALF)}L${xy(tip + LONG, -HALF)}z" fill="${SHOWN}"/>`;
  });
  const dots = (mini.dots ?? []).map(on).map((p) => `<circle class="mp-dot" cx="${n(p.x)}" cy="${n(p.y)}" r="${DOT_R}" fill="${SHOWN}" stroke="${PLAN_BACK}" stroke-width="${RING}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="mini-plan" width="${n(width)}mm" height="${n(height)}mm" viewBox="0 0 ${n(width)} ${n(height)}">${walls.join("")}${picked.map((l) => l.line).join("")}${corners.join("")}${arrows.join("")}${dots.join("")}</svg>`;
}
