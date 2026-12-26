import { hasWalls, openingsOnWalls, type PlanWall } from "@signal/core";
import { palette } from "@signal/tokens";
import type { MiniPlan } from "./elevationMarks";
import { eachRoom, outerCorners, swing, wallShapes, wallThick } from "./floorPlan";

/*
 * The room's floor plan in small, at the top left of its elevations and
 * close-ups, with the wall the page is of picked out (Aditya, 2026-12-26).
 * Only walls, doors and windows, the same way round as on the floor plan's own
 * sheet.
 */

const P = palette.print;
const SHOWN = palette.primary[700];
/** The most it takes of a sheet with this much space across, in millimetres of paper. A larger sheet has a larger one. */
const WIDE = 45;
const HIGH = 34;
const ACROSS = 396;
/** Space between it and the drawing. */
const CLEAR = 6;
/** How thick the wall it is about is drawn at least. */
const THICK = 1.1;
const DOT_R = 1;

type Pt = { x: number; y: number };
interface Space {
  width: number;
  height: number;
}

/** Its place on the paper, or nothing when the room has no outline to draw. */
function placed({ plan }: MiniPlan, area: Space) {
  const rooms = eachRoom(plan).filter(hasWalls);
  if (!rooms.length) return null;
  const turned = (p: Pt) => swing(p, plan.angle);
  // Doors that open out swing past the walls, so they count too.
  const swings = rooms.flatMap((r) => openingsOnWalls(r).flatMap(({ opening, from, to }) => (opening.kind === "door" && opening.flipY ? [from, to].map((p) => ({ p, by: Math.hypot(to.x - from.x, to.y - from.y) })) : [])));
  const at = [...rooms.flatMap((r) => [...r.room, ...outerCorners(r)].map((p) => ({ p, by: 0 }))), ...swings].map(({ p, by }) => ({ ...turned(p), by }));
  const [x0, x1] = [Math.min(...at.map((p) => p.x - p.by)), Math.max(...at.map((p) => p.x + p.by))];
  const [y0, y1] = [Math.min(...at.map((p) => p.y - p.by)), Math.max(...at.map((p) => p.y + p.by))];
  const k = area.width / ACROSS;
  // Half the picked wall's line may stick out past the plan.
  const edge = THICK / 2;
  const scale = Math.min((WIDE * k - 2 * edge) / Math.max(x1 - x0, 1e-6), (HIGH * k - 2 * edge) / Math.max(y1 - y0, 1e-6));
  const on = (p: Pt): Pt => {
    const q = turned(p);
    return { x: edge + (q.x - x0) * scale, y: edge + (q.y - y0) * scale };
  };
  return { rooms, scale, on, width: (x1 - x0) * scale + 2 * edge, height: (y1 - y0) * scale + 2 * edge };
}

/** The small plan, drawn from the space's top left corner. */
export function miniPlanSvg(mini: MiniPlan | undefined, area: Space): string {
  const at = mini && placed(mini, area);
  if (!mini || !at) return "";
  const { rooms, scale, on } = at;
  const n = (v: number) => String(Math.round(v * 100) / 100);
  const walls = rooms.map((r) => {
    const { fill, openings, face, back } = wallShapes(r, openingsOnWalls(r), on, scale);
    return (
      `<path d="${fill}" fill="${P.line}" fill-rule="evenodd" stroke="none"/><path d="${face}${back}" fill="none" stroke="${P.grey}" stroke-width="0.1"/>` +
      `<path d="${openings.map((o) => o.jambs + o.thin).join("")}" fill="none" stroke="${P.grey}" stroke-width="0.1"/>`
    );
  });
  /** Down the middle of the wall, so it covers both its sides. */
  const picked = (wall: PlanWall) =>
    wall.edges.map(({ a, b, out, index }) => {
      const half = wallThick(eachRoom(mini.plan)[wall.room]!, index) / 2;
      const [p, q] = [a, b].map((e) => on({ x: e.x + out.x * half, y: e.y + out.y * half })) as [Pt, Pt];
      return `<line class="mp-wall" data-wall="${wall.key}" x1="${n(p.x)}" y1="${n(p.y)}" x2="${n(q.x)}" y2="${n(q.y)}" stroke="${SHOWN}" stroke-width="${n(Math.max(THICK, 2 * half * scale))}"/>`;
    });
  const dots = (mini.dots ?? []).map(on).map((p) => `<circle class="mp-dot" cx="${n(p.x)}" cy="${n(p.y)}" r="${DOT_R}" fill="${SHOWN}" stroke="${P.white}" stroke-width="0.35"/>`);
  return `<g class="mini-plan" pointer-events="none">${walls.join("")}${mini.walls.flatMap(picked).join("")}${dots.join("")}</g>`;
}

/**
 * The largest a drawing can be next to the small plan. `fit` lays it out in a
 * space: how large it comes, and where its own left and top edges are. It has
 * the whole sheet while it stays clear of the small plan there, else what is to
 * the right of that or under it.
 */
export function besideMiniPlan<F extends { scale: number }>(mini: MiniPlan | undefined, area: Space, fit: (space: Space) => F, edges: (f: F) => { left: number; top: number }, move: (f: F, dx: number, dy: number) => F): F {
  const whole = fit(area);
  const at = mini && placed(mini, area);
  if (!at) return whole;
  const [w, h] = [at.width + CLEAR, at.height + CLEAR];
  const { left, top } = edges(whole);
  if (left >= w - 1e-6 || top >= h - 1e-6) return whole;
  const right = move(fit({ width: area.width - w, height: area.height }), w, 0);
  const under = move(fit({ width: area.width, height: area.height - h }), 0, h);
  return under.scale > right.scale + 1e-9 ? under : right;
}
