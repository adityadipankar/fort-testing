import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Point } from "@signal/core";
import { shapeAt, shapesIn, shapesLike, togetherWith, wholeGroups, writePlanShapes, type PlanShapes } from "./planShapes";

const NONE: ReadonlySet<number> = new Set();
const all = (l: PlanShapes, not: ReadonlySet<number>) => l.shapes.flatMap((_, i) => (not.has(i) ? [] : [i]));

/** Picking and deleting a page's lines, with every deletion undoable. `onChange` gets the file as it is after each. */
export function usePlanLines(active: boolean, onChange: (svg: string) => void) {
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
  const start = useCallback((l: PlanShapes | null) => (setLines(l), setApart(new Set()), setLit(null), setPicked(NONE), setSteps([NONE]), setAt(0)), []);

  const go = (to: number, list = steps) => {
    if (!lines || !list[to]) return;
    setSteps(list);
    setAt(to);
    setPicked(NONE);
    onChange(writePlanShapes(lines, list[to]));
  };
  const remove = (these: Iterable<number>) => {
    const next = new Set([...gone, ...these]);
    // An empty page is no floor plan.
    if (lines && next.size > gone.size && next.size < lines.shapes.length) go(at + 1, [...steps.slice(0, at + 1), next]);
  };
  const together = useMemo(() => (lines && picked.size ? [...wholeGroups(lines, gone, picked)].filter((g) => !apart.has(g)) : []), [lines, gone, picked, apart]);
  const ungroup = () => together.length && (setApart(new Set([...apart, ...together])), setPicked(NONE));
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
    lit,
    light: setLit,
    start,
    /** `piece`: only the line itself, not the block it is in. */
    pickAt: (p: Point, near: number, more: boolean, piece = false) => {
      const i = lines && shapeAt(lines, gone, p, near);
      if (i !== null) pick(piece ? [i] : togetherWith(lines!, gone, [i], apart), more && !piece);
      else if (!more) setPicked(NONE);
    },
    pickIn: (a: Point, b: Point, more: boolean) => lines && pick(shapesIn(lines, gone, a, b, apart), more),
    similar: () => lines && setPicked(shapesLike(lines, gone, picked)),
    ungroup: together.length ? ungroup : undefined,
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
