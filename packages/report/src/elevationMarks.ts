import { closeUps, designLookup, planDevices, planElevations, planOfPart, planWalls, planWallOpenings, wallElevations, type CloseUp, type FloorPlan, type PackageContent, type PackagePart, type PlanElevations, type PlanWall, type RoomDesign, type WallElevation } from "@signal/core";
import { fontFamily, palette } from "@signal/tokens";
import { esc } from "./svg";

/*
 * A room's walls as a package draws them, and the marks on its floor plan that
 * say which elevation each wall is on (Aditya, 2026-12-26): a circle with the
 * sheet's number and an arrow to the wall, as on an architect's plan.
 */

const P = palette.print;
const MONO = fontFamily.mono.replace(/"/g, "'");

/** The room's floor plan as its elevations show it in small: the walls the page is about, and where its items are, in the plan's units. */
export interface MiniPlan {
  plan: FloorPlan;
  walls: readonly PlanWall[];
  dots?: readonly { x: number; y: number }[];
}
/** What a sheet of one wall or one item draws, with the small plan beside it. */
export type SheetWall = WallElevation & { mini?: MiniPlan };
export type SheetCloseUp = CloseUp & { mini?: MiniPlan };

/** Which way a wall is seen doesn't need a scale, so one can be picked out before the plan has it. */
const allWalls = (plan: FloorPlan, design: RoomDesign) => planWalls({ ...plan, unscaled: undefined }, design);

/** The walls a package draws for one of its flowmaps, a sheet each, and the wall devices nobody has put on one. `plan` stands in for the room's floor plan, to see what a change of it does. */
export function packageElevations(design: RoomDesign, content: Pick<PackageContent, "sizes" | "deviceTypes" | "walls" | "miniPlans"> & Partial<Pick<PackageContent, "doc">>, optionId?: string, plan = floorOf(content, optionId)?.plan, held?: { key: string; wall: string }): Omit<PlanElevations, "walls"> & { walls: (PlanElevations["walls"][number] & { mini?: MiniPlan })[] } {
  const drawn = elevationsOf(design, content, plan, held);
  if (!plan || !content.miniPlans) return drawn;
  const all = allWalls(plan, design);
  // Without walls of its own, the plan's side stands for the flowmap's.
  return { ...drawn, walls: drawn.walls.map((w) => ({ ...w, mini: { plan, walls: w.on ? [w.on] : all.filter((x) => !x.room && x.side === w.side) } })) };
}
function elevationsOf(design: RoomDesign, content: Pick<PackageContent, "sizes" | "deviceTypes" | "walls">, plan: FloorPlan | undefined, held?: { key: string; wall: string }): PlanElevations {
  const lookup = content.sizes ? designLookup(design) : () => undefined;
  if (plan && content.walls) return planElevations(plan, design, lookup, content.deviceTypes, held);
  const all = wallElevations(design, lookup, content.deviceTypes, { sizes: !!content.sizes });
  if (!plan) return all;
  // The doors and windows of the room's floor plan, on its walls (Aditya, 2026-12-25).
  const openings = planWallOpenings(plan, design);
  return { ...all, walls: all.walls.map((w) => (openings[w.side]?.length ? { ...w, openings: openings[w.side] } : w)) };
}
export const packageWalls = (...args: Parameters<typeof packageElevations>) => packageElevations(...args).walls;

/** The close-ups that follow a part's walls, a sheet each. */
export function packageCloseUps(design: RoomDesign, content: Pick<PackageContent, "sizes" | "walls" | "closeUps" | "miniPlans" | "deviceTypes" | "doc">, part: Pick<PackagePart, "closeUps" | "optionId">): SheetCloseUp[] {
  if (!content.closeUps) return [];
  const lookup = designLookup(design);
  const list = closeUps(design, lookup, content.deviceTypes, part.closeUps);
  const plan = content.miniPlans ? floorOf(content, part.optionId)?.plan : undefined;
  if (!plan || !list.length) return list;
  const { walls } = packageElevations(design, content, part.optionId, plan);
  const spots = (["floor", "ceiling"] as const).flatMap((layer) => planDevices(plan, design, lookup, content.deviceTypes, layer).placed);
  return list.map((c) => {
    const has = new Set(c.items.map((i) => i.id));
    const on = walls.filter((w) => w.devices.some((d) => has.has(d.id))).flatMap((w) => w.mini?.walls ?? []);
    return { ...c, mini: { plan, walls: on, dots: spots.filter((p) => has.has(p.id)).map(({ x, y }) => ({ x, y })) } };
  });
}

/** The room's floor plan in the package, and the part it is on. */
export function floorOf({ doc }: Partial<Pick<PackageContent, "doc">>, optionId?: string) {
  const part = optionId ? doc?.parts.find((p) => p.kind === "floor" && p.optionId === optionId) : undefined;
  const plan = part && planOfPart(doc!, part);
  return plan && { part, plan };
}

/** A wall of a floor plan and the number of the sheet its elevation is on. */
export interface ElevationMark {
  number: string;
  wall: PlanWall;
}

const made = new WeakMap<PackageContent, Map<string, ElevationMark[]>>();
/** The marks of one flowmap's floor plan. The elevations are numbered through the whole package, in the order of its parts. */
export function elevationMarks(content: PackageContent, optionId: string, numberOf: (n: number) => string): ElevationMark[] {
  if (!content.walls) return [];
  let all = made.get(content);
  if (!all) {
    all = new Map();
    let n = 0;
    for (const part of content.doc.parts) {
      const f = part.kind === "elevations" ? content.flowmaps[part.optionId] : undefined;
      if (!f) continue;
      const marks = packageWalls(f.design, content, part.optionId).flatMap((w) => {
        const number = numberOf(++n);
        return w.on ? [{ number, wall: w.on }] : [];
      });
      // Its close-ups take the numbers after its walls.
      n += packageCloseUps(f.design, content, part).length;
      if (!all.has(part.optionId)) all.set(part.optionId, marks);
    }
    made.set(content, all);
  }
  return all.get(optionId) ?? [];
}

type Pt = { x: number; y: number };
interface Box extends Pt {
  w: number;
  h: number;
}
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const n2 = (v: number) => +v.toFixed(2);

/** The marks as they print: inside the room, near the middle of their wall, clear of what is there. `size` is how large lengths are written on the sheet. */
export function marksSvg(marks: readonly ElevationMark[], plan: Pick<FloorPlan, "mmPerUnit">, on: (p: Pt) => Pt, inside: (p: Pt) => boolean, taken: readonly Box[], size: number): string {
  const text = size * 0.72;
  const busy = [...taken];
  return marks
    .map(({ number, wall }) => {
      const r = (number.length * text * 0.62) / 2 + text * 0.45;
      const tip = r * 1.5;
      const edge = wall.edges.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a));
      const [a, b] = [on(edge.a), on(edge.b)];
      const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const u = { x: (b.x - a.x) / long, y: (b.y - a.y) / long };
      // Which way out is on the paper, on a plan that may be turned.
      const far = on({ x: edge.a.x + edge.out.x / plan.mmPerUnit, y: edge.a.y + edge.out.y / plan.mmPerUnit });
      const l = Math.hypot(far.x - a.x, far.y - a.y) || 1;
      const out = { x: (far.x - a.x) / l, y: (far.y - a.y) / l };
      const spots = [size * 1.6, size * 1.6 + r * 2, size * 1.6 + r * 4, 0].flatMap((off, row) =>
        [0.5, 0.35, 0.65, 0.2, 0.8].map((t, i) => {
          const c = { x: a.x + u.x * long * t - out.x * (tip + off), y: a.y + u.y * long * t - out.y * (tip + off) };
          const box = { x: c.x - r, y: c.y - r, w: 2 * r, h: 2 * r };
          const lost = [0, 1, 2, 3].filter((k) => !inside({ x: c.x + r * Math.cos((k * Math.PI) / 2), y: c.y + r * Math.sin((k * Math.PI) / 2) })).length;
          return { c, box, cost: busy.reduce((sum, x) => sum + overlap(box, x), 0) * 10 + lost * 50 + row * 4 + i };
        }),
      );
      const { c, box } = spots.reduce((p, q) => (q.cost < p.cost - 1e-6 ? q : p));
      busy.push(box);
      const side = { x: -out.y, y: out.x };
      const p = (o: number, s: number) => `${n2(c.x + out.x * o + side.x * s)} ${n2(c.y + out.y * o + side.y * s)}`;
      // The arrow's sides touch the circle.
      const h = r * Math.SQRT1_2;
      return (
        `<g class="fp-mark" data-wall="${esc(wall.key)}"><title>${esc(`${wall.label}: elevation ${number}`)}</title><path d="M${p(tip, 0)}L${p(h, h)}L${p(h, -h)}z" fill="${P.ink}"/>` +
        `<circle cx="${n2(c.x)}" cy="${n2(c.y)}" r="${n2(r)}" fill="${P.white}" stroke="${P.ink}" stroke-width="0.25"/><text x="${n2(c.x)}" y="${n2(c.y + text * 0.35)}" font-size="${n2(text)}" font-family="${MONO}" text-anchor="middle" fill="${P.ink}">${esc(number)}</text></g>`
      );
    })
    .join("");
}
