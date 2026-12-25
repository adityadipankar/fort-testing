import type { PackageDoc, PlacesPatch } from "@signal/core";
import { mergePlaces } from "@signal/core";

/*
 * Undo and redo for a drawing package (Aditya, 2026-12-25): its pages, what is
 * on them, and where devices are. The package is kept whole on both sides of a
 * step; devices belong to the flowmaps, which others may be changing too, so
 * for those a step only has what it moved.
 */

export interface Step {
  before: PackageDoc;
  after: PackageDoc;
  /** By flowmap. */
  back: Record<string, PlacesPatch>;
  forth: Record<string, PlacesPatch>;
  /** Changes with the same one, close together, are one step: a slider's, or a name's as it is typed. */
  tag?: string;
  at: number;
}
export interface History {
  past: Step[];
  future: Step[];
}
export const NO_HISTORY: History = { past: [], future: [] };

const MOST = 100;
const TOGETHER_MS = 1000;
/** What a slider changes on a plan. */
const SLID = new Set(["around", "crop", "cropShape", "fade", "aroundFade"]);

/** What makes a change one of a run. Undefined for one that stands by itself. */
export function runTag(before: PackageDoc, after: PackageDoc): string | undefined {
  if (before.title !== after.title) return "title";
  if (before.parts.length !== after.parts.length) return undefined;
  const differ = after.parts.filter((p, i) => p !== before.parts[i]);
  const [now] = differ;
  const was = now && before.parts.find((p) => p.id === now.id);
  if (differ.length !== 1 || !was) return undefined;
  if (was.name !== now.name) return `name:${now.id}`;
  if (!was.plan || !now.plan) return undefined;
  const [a, b] = [was.plan as Record<string, unknown>, now.plan as Record<string, unknown>];
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  return keys.some((k) => k === "around" || k === "aroundFade" || k === "fade") && keys.every((k) => SLID.has(k)) ? `slide:${now.id}` : undefined;
}

const merged = (a: Record<string, PlacesPatch>, b: Record<string, PlacesPatch>) => {
  const all = { ...a };
  for (const [id, p] of Object.entries(b)) all[id] = mergePlaces(all[id], p);
  return all;
};

/** The history with one more change. `joined`: it came with the one before it, as when a device moves on its plan and on its wall. */
export function recorded(h: History, step: Step, joined = false): History {
  const last = h.past.at(-1);
  if (last && (joined || (step.tag && step.tag === last.tag && step.at - last.at < TOGETHER_MS)))
    return { past: [...h.past.slice(0, -1), { ...last, after: step.after, back: merged(step.back, last.back), forth: merged(last.forth, step.forth), at: step.at }], future: [] };
  return { past: [...h.past, step].slice(-MOST), future: [] };
}

export function undone(h: History): { history: History; step: Step } | null {
  const step = h.past.at(-1);
  // What is done next is a step of its own, however soon.
  return step ? { step, history: { past: h.past.slice(0, -1), future: [{ ...step, tag: undefined }, ...h.future] } } : null;
}
export function redone(h: History): { history: History; step: Step } | null {
  const [step, ...future] = h.future;
  return step ? { step, history: { past: [...h.past, step], future } } : null;
}

/** The part a step is about, to show it: one that comes back, else one that looks different. */
export function shownBy(from: PackageDoc, to: PackageDoc): string | undefined {
  const was = new Map(from.parts.map((p) => [p.id, p]));
  return (to.parts.find((p) => !was.has(p.id)) ?? to.parts.find((p) => was.get(p.id) !== p))?.id;
}
