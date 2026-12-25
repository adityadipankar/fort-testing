import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Point } from "@signal/core";
import { shapeAt, shapesIn, shapesLike, togetherWith, wholeGroups, writePlanShapes, type PlanShapes } from "./planShapes";

const NONE: ReadonlySet<number> = new Set();
const all = (l: PlanShapes, not: ReadonlySet<number>) => l.shapes.flatMap((_, i) => (not.has(i) ? [] : [i]));

/** Picking and deleting a page's lines, with every deletion undoable. `onChange` gets the file as it is after each. */
export function usePlanLines(active: boolean, onChange: (svg: string, gone: ReadonlySet<number>) => void) {
  const [lines, setLines] = useState<PlanShapes | null>(null);
  const [picked, setPicked] = useState(NONE);
  /** What was gone after each deletion, and how far back they are. */
  const [steps, setSteps] = useState<ReadonlySet<number>[]>([NONE]);
  const [at, setAt] = useState(0);
  const gone = steps[at]!;
  /** The layer pointed at in the list. */
  const [lit, setLit] = useState<string | null>(null);
  /** Blocks and dimensions taken apart, to pick their lines one by one. */
  const [apart, setApart] = useState<ReadonlySet<string>>(new Set());
  /** What a press would pick. */
  const [aimed, setAimed] = useState(NONE);
  const aimedAlike = useRef(false);
  /** `without`: what is gone from the start. */
  const start = useCallback((l: PlanShapes | null, without = NONE) => (setLines(l), setApart(new Set()), setLit(null), setAimed(NONE), setPicked(NONE), setSteps([without]), setAt(0)), []);

  const go = (to: number, list = steps) => {
    if (!lines || !list[to]) return;
    setSteps(list);
    setAt(to);
    setPicked(NONE);
    setAimed(NONE);
    onChange(writePlanShapes(lines, list[to]), list[to]);
  };
  const remove = (these: Iterable<number>) => {
    const next = new Set([...gone, ...these]);
    // An empty page is no floor plan.
    if (lines && next.size > gone.size && next.size < lines.shapes.length) go(at + 1, [...steps.slice(0, at + 1), next]);
  };
  /** `alike`: with everything drawn the same way. */
  const thingAt = (p: Point, near: number, alike: boolean): ReadonlySet<number> => {
    const i = lines && shapeAt(lines, gone, p, near);
    if (i === null) return NONE;
    if (aimed.has(i) && aimedAlike.current === alike) return aimed;
    aimedAlike.current = alike;
    const thing = new Set(togetherWith(lines!, gone, [i], apart));
    return alike ? shapesLike(lines!, gone, thing) : thing;
  };
  const together = useMemo(() => (lines && picked.size ? [...wholeGroups(lines, gone, picked)].filter((g) => !apart.has(g)) : []), [lines, gone, picked, apart]);
  /** Two corners of what is picked, on the page. */
  const over = useMemo((): Point[] | null => {
    if (!lines || !picked.size) return null;
    let [x1, y1, x2, y2] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const i of picked) {
      const b = lines.shapes[i]!.box;
      [x1, y1, x2, y2] = [Math.min(x1, b[0]), Math.min(y1, b[1]), Math.max(x2, b[2]), Math.max(y2, b[3])];
    }
    return [{ x: x1 / lines.steps, y: y1 / lines.steps }, { x: x2 / lines.steps, y: y2 / lines.steps }];
  }, [lines, picked]);
  const ungroup = () => together.length && (setApart(new Set([...apart, ...together])), setAimed(NONE), setPicked(NONE));
  const pick = (these: Iterable<number>, more: boolean) =>
    setPicked((was) => {
      if (!more) return new Set(these);
      const next = new Set(was);
      const list = [...these];
      // Pressed again with Shift, one is let go of.
      if (list.length && list.every((i) => was.has(i))) list.forEach((i) => next.delete(i));
      else list.forEach((i) => next.add(i));
      return next;
    });

  const onKey = useRef((_: KeyboardEvent) => {});
  onKey.current = (e) => {
    if (!lines || (e.target as Element).closest?.("input:not([type=checkbox]), select")) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    if ((key === "delete" || key === "backspace") && !mod) remove(picked);
    else if (mod && key === "z") go(e.shiftKey ? at + 1 : at - 1);
    else if (mod && key === "y") go(at + 1);
    else if (mod && key === "a") setPicked(new Set(all(lines, gone)));
    else if (mod && e.shiftKey && key === "g") ungroup();
    else if (key === "escape" && picked.size) setPicked(NONE);
    else return;
    // The package under the window has keys of its own.
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  useEffect(() => {
    if (!active) return;
    const listen = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", listen, true);
    return () => window.removeEventListener("keydown", listen, true);
  }, [active]);

  return {
    lines,
    gone,
    picked,
    over,
    lit,
    light: setLit,
    aimed,
    aim: (p: Point | null, near: number, alike: boolean) => setAimed(p ? thingAt(p, near, alike) : NONE),
    start,
    /** The same lines on a page that was turned. What is gone stays gone. */
    swap: (l: PlanShapes) => (setLines(l), setPicked(NONE), setAimed(NONE)),
    /** `piece`: only the line itself, not the block it is in. */
    pickAt: (p: Point, near: number, { more = false, alike = false, piece = false }) => {
      const i = lines && shapeAt(lines, gone, p, near);
      if (i !== null) pick(piece ? [i] : thingAt(p, near, alike), more && !piece);
      else if (!more) setPicked(NONE);
    },
    /** What a box would pick, shown while it is drawn. */
    aimIn: (a: Point, b: Point) => lines && setAimed(new Set(shapesIn(lines, gone, a, b, apart))),
    pickIn: (a: Point, b: Point, more: boolean) => lines && (setAimed(NONE), pick(shapesIn(lines, gone, a, b, apart), more)),
    letGo: () => (setPicked(NONE), setAimed(NONE)),
    similar: () => lines && setPicked(shapesLike(lines, gone, picked)),
    ungroup: together.length ? ungroup : undefined,
    showAll: () => gone.size && go(at + 1, [...steps.slice(0, at + 1), NONE]),
    removePicked: () => remove(picked),
    keepPicked: () => lines && remove(all(lines, picked)),
    /** Show or hide layers; hidden ones are deleted, and can be shown again until this is closed. */
    showLayers: (names: ReadonlySet<string>, on: boolean) => {
      if (!lines) return;
      const next = new Set(gone);
      for (const [i, { layer }] of lines.shapes.entries()) if (layer !== undefined && names.has(layer)) on ? next.delete(i) : next.add(i);
      go(at + 1, [...steps.slice(0, at + 1), next]);
    },
    undo: at > 0 ? () => go(at - 1) : undefined,
    redo: at < steps.length - 1 ? () => go(at + 1) : undefined,
  };
}
export type PlanLines = ReturnType<typeof usePlanLines>;
