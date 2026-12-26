import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { areaOf, closedAt, inOutline, isClosedRoom, MOST_FILL_CORNERS, MOST_FILL_HOLES, nearestWall, withinWall, type FillColor, type FloorPlan, type PlanArea, type PlanFill, type Point } from "@signal/core";
import { drawsRoom, fillPath, fillRings, FILLS, isClean, paperToPlan, roomUnder, wallRun, wallThick } from "@signal/report";
import { palette } from "@signal/tokens";
import { toast } from "../ui/Toast";
import { closedAreasOf, openStoredPlan } from "./planFile";
import type { usePlanPlacing } from "./usePlanPlacing";
import type { SheetTool } from "./useSheetTools";

/*
 * The sheet's Fill tool (Aditya, 2026-12-26): any closed area on a floor plan
 * takes a solid color with a click, be it a room, a wall drawn as a thin
 * rectangle or a table, traced or not. The area under the pointer shows before
 * it is clicked. The tool stays in hand for the next one, until a click that
 * fills nothing.
 */

/** What a click would fill. */
interface Target {
  rings: Point[][];
  traced?: PlanFill["traced"];
}

export const FILLS_CSS = `.fp-fill-hover{pointer-events:none;}.fp-fill-hover path{stroke:${palette.azure[600]};stroke-width:1.5;vector-effect:non-scaling-stroke;fill-opacity:0.7;}`;

/** Of a traced room, how much an area of the picture in it can take up and still be a thing in the room rather than its floor. */
const THING = 0.5;
/** An area this much larger than the traced room it is in has run out of it. */
const RUN_OUT = 1.3;
/** How alike in size two areas at one place are the same one. */
const SAME = 0.8;

const sizeOf = (rings: readonly Point[][]) => rings.slice(1).reduce((sum, r) => sum - areaOf(r), areaOf(rings[0]!));
/** Whether a place is in what is covered: a wall's pieces add up, an area's holes are left out. */
const covers = ({ rings, traced }: Target, p: Point) => (traced ? rings.some((r) => inOutline(r, p)) : rings.filter((r) => inOutline(r, p)).length % 2 === 1);

/** The traced floor or wall at a place. */
function tracedAt(whole: FloorPlan, p: Point): Target | null {
  if (!drawsRoom(whole)) return null;
  const plan = roomUnder(whole, p);
  if (isClosedRoom(plan) && inOutline(plan.room, p)) return { rings: [plan.room], traced: "room" };
  const near = nearestWall(plan.room, p, plan.walls);
  if (!near || !withinWall(near, wallThick(plan, near.wall), 0)) return null;
  const wall: Target = { rings: wallRun(plan, p), traced: "wall" };
  return covers(wall, p) ? wall : null;
}

/** What a click on a plan fills. `areas` are the closed ones of its drawing. */
export function fillTarget(plan: FloorPlan, areas: readonly PlanArea[], p: Point): Target | null {
  const traced = tracedAt(plan, p);
  if (isClean(plan) || traced?.traced === "wall") return traced;
  const area = closedAt(areas, p);
  const drawn = area && { rings: [area.ring, ...area.holes] };
  if (!traced || !drawn) return traced ?? drawn;
  const share = areaOf(drawn.rings[0]!) / areaOf(traced.rings[0]!);
  // A picture's own idea of the room is rougher than the trace; a drawing's lines are exact.
  return share < THING || (!plan.picture && share < RUN_OUT) ? drawn : traced;
}

/** The last color put at a place, which is the one that shows. */
const fillAt = (plan: FloorPlan, p: Point): number =>
  (plan.fills ?? []).findLastIndex((f) => {
    const rings = fillRings(plan, f);
    return !!rings && covers({ rings, traced: f.traced }, p);
  });

const round = (v: number) => +v.toFixed(3);
/** As it is kept: in no more corners and holes than a package takes. */
const keptRings = (rings: readonly Point[][]): Point[][] => {
  const [ring, ...holes] = rings;
  const fewer = (r: Point[]) => (r.length <= MOST_FILL_CORNERS ? r : r.filter((_, i) => i % Math.ceil(r.length / MOST_FILL_CORNERS) === 0));
  return [ring!, ...holes.sort((a, b) => areaOf(b) - areaOf(a)).slice(0, MOST_FILL_HOLES)].map((r) => fewer(r).map((p) => ({ x: round(p.x), y: round(p.y) })));
};

/** The plan with a place filled, or with the color there taken off (null). The same plan when that changes nothing. */
export function withFill(plan: FloorPlan, target: Target | null, p: Point, color: FillColor | null): FloorPlan {
  const fills = plan.fills ?? [];
  const top = fillAt(plan, p);
  const keep = (next: PlanFill[]): FloorPlan => ({ ...plan, fills: next.length ? next : undefined });
  if (!color) return top < 0 ? plan : keep(fills.filter((_, i) => i !== top));
  if (!target) return plan;
  const size = sizeOf(target.rings);
  /** The colors this one takes the place of. */
  const same = fills.map((f) => {
    if (f.traced !== target.traced) return false;
    if (f.traced === "room" && !plan.moreRooms?.length) return true;
    const rings = fillRings(plan, f);
    if (!rings || !covers({ rings, traced: f.traced }, p)) return false;
    return !!f.traced || Math.min(size, sizeOf(rings)) / Math.max(size, sizeOf(rings)) > SAME;
  });
  if (top >= 0 && same[top] && fills[top]!.color === color) return plan;
  const fill: PlanFill = { color, at: { x: round(p.x), y: round(p.y) }, ...(target.traced ? { traced: target.traced } : { rings: keptRings(target.rings) }) };
  return keep([...fills.filter((_, i) => !same[i]), fill]);
}

export function useSheetFills({ placing, on, tool, linkOf, onChange, onPickSheet, onAway }: { placing: ReturnType<typeof usePlanPlacing>; on: boolean; tool: SheetTool; /** A link to a stored drawing. */ linkOf: (key: string) => string | undefined; onChange: (part: string, plan: FloorPlan) => void; onPickSheet: (part: string) => void; /** A click that fills nothing puts the tool away (Aditya, 2026-12-26). */ onAway: () => void }) {
  const { sheetOf, svgOf, drawingBox } = placing;
  type Sheet = NonNullable<ReturnType<typeof sheetOf>>;
  const [color, setColor] = useState<FillColor | null>("green");
  const filling = on && tool === "fill";
  /** The areas of the drawings looked at so far. */
  const known = useRef(new Map<string, PlanArea[] | "reading">());
  const [reading, setReading] = useState(false);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const heard = useRef<Document | null>(null);
  /** Where the pointer is, and a click that came before the drawing was read. */
  const pointer = useRef<{ part: string; at: Point } | null>(null);
  const early = useRef<{ part: string; at: Point } | null>(null);

  const keyOf = ({ plan }: Sheet) => `${plan.key} ${JSON.stringify(plan.crop)} ${plan.unscaled ? "" : plan.mmPerUnit}`;
  /** Null until they are read, which starts the first time. A room shown without its picture has none to wait for. */
  const areasOf = (s: Sheet): PlanArea[] | null => {
    if (isClean(s.plan)) return [];
    const key = keyOf(s);
    const have = known.current.get(key);
    if (have) return have === "reading" ? null : have;
    const link = linkOf(s.plan.key);
    if (!link) return null;
    known.current.set(key, "reading");
    const { plan } = s;
    void openStoredPlan(plan, link)
      .then((page) => closedAreasOf(page, plan.crop, plan.unscaled && plan.picture ? null : plan.mmPerUnit, !!plan.unscaled).finally(() => page.url !== link && URL.revokeObjectURL(page.url)))
      .then(
        (areas) => known.current.set(key, areas),
        () => (known.current.set(key, []), toast("Rigg couldn't read the lines of this drawing.")),
      )
      .finally(() => {
        const click = early.current;
        early.current = null;
        if (click && act.current.filling) act.current.fill(click.part, click.at);
        act.current.paint();
      });
    return null;
  };

  const paint = () => {
    frame.current?.contentDocument?.querySelectorAll(".fp-fill-hover").forEach((g) => g.remove());
    const { current: p } = pointer;
    const s = filling && p ? sheetOf(p.part) : null;
    const areas = s && areasOf(s);
    setReading(!!s && !areas);
    const svg = s && svgOf(s.part.id);
    if (!s || !p || !svg || !areas) return;
    const old = color ? null : s.plan.fills?.[fillAt(s.plan, p.at)];
    const rings = color ? fillTarget(s.plan, areas, p.at)?.rings : old && fillRings(s.plan, old);
    if (!rings) return;
    const g = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "fp-fill-hover");
    const way = color ? (fillTarget(s.plan, areas, p.at)?.traced ? "nonzero" : "evenodd") : old?.traced ? "nonzero" : "evenodd";
    g.innerHTML = `<path d="${fillPath(s.plan, s.frame, rings)}" fill="${color ? FILLS[color] : palette.print.paper}" fill-rule="${way}"/>`;
    svg.append(g);
  };
  const fill = (part: string, at: Point) => {
    const s = sheetOf(part);
    if (!s) return;
    const areas = color ? areasOf(s) : [];
    if (!areas) return void (early.current = { part, at });
    const target = color ? fillTarget(s.plan, areas, at) : null;
    if (color && !target) toast("This area isn't closed, so it can't be filled.");
    if (color ? !target : fillAt(s.plan, at) < 0) return onAway();
    const next = withFill(s.plan, target, at, color);
    if (next !== s.plan) flushSync(() => onChange(part, next));
  };
  /** The plan sheet under the pointer, and where on the plan that is. Null off what the sheet shows of it. */
  const under = (e: PointerEvent): { part: string; at: Point } | null => {
    const t = e.target as Element;
    const part = t.closest?.<HTMLElement>(".page")?.dataset.block;
    const s = part ? sheetOf(part) : null;
    const b = s && drawingBox(s);
    if (!s || !b || !svgOf(s.part.id)?.contains(t)) return null;
    const at = paperToPlan(s.plan, s.frame, { x: (e.clientX - b.left) / b.px, y: (e.clientY - b.top) / b.px });
    const { crop } = s.plan;
    return !isClean(s.plan) && (at.x < crop.x || at.y < crop.y || at.x > crop.x + crop.width || at.y > crop.y + crop.height) ? null : { part: part!, at };
  };
  const act = useRef({ filling, fill, paint, under, onPickSheet, onAway });
  act.current = { filling, fill, paint, under, onPickSheet, onAway };

  // Again after each change: the sheet was drawn anew, or another color was picked.
  useEffect(() => act.current.paint());
  useEffect(() => {
    if (!filling) return void ((pointer.current = null), (early.current = null));
    // Beside the sheets too, but for the toolbars, where the colors are.
    const away = (e: PointerEvent) => e.button === 0 && !(e.target as Element).closest?.('[role="toolbar"]') && act.current.onAway();
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [filling]);

  const onDraw = useCallback((el: HTMLIFrameElement) => {
    const d = el.contentDocument;
    if (d && heard.current !== d) {
      frame.current = el;
      heard.current = d;
      // Ahead of everything else on the sheets: with the bucket in hand, a press is for it.
      d.addEventListener(
        "pointerdown",
        (e) => {
          if (!act.current.filling || e.button !== 0) return;
          e.preventDefault();
          el.contentWindow?.focus();
          e.stopImmediatePropagation();
          const p = act.current.under(e);
          if (!p) return act.current.onAway();
          pointer.current = p;
          act.current.onPickSheet(p.part);
          act.current.fill(p.part, p.at);
        },
        true,
      );
      d.addEventListener("dblclick", (e) => act.current.filling && e.stopImmediatePropagation(), true);
      d.addEventListener(
        "pointermove",
        (e) => {
          if (!act.current.filling) return;
          pointer.current = act.current.under(e);
          act.current.paint();
        },
        true,
      );
      d.documentElement.addEventListener("pointerleave", () => ((pointer.current = null), act.current.paint()));
    }
    act.current.paint();
  }, []);

  const hint = !filling ? "" : reading ? "Reading the drawing…" : color ? "Click inside a closed area to fill it" : "Click a filled area to remove its color";
  return { color, setColor, hint, onDraw };
}
