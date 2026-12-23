import { mergeDesigns } from "./merge";
import { RoomDesign } from "@signal/core";

/** One edit made on this device. Undo takes back only what it changed, so a teammate's synced edits stay. */
interface Step {
  before: RoomDesign;
  after: RoomDesign;
}

export interface SketchHistory {
  past: Step[];
  present: RoomDesign;
  future: Step[];
}

const LIMIT = 100;

/**
 * The change `from` → `to`, made on `onto` instead, keeping everything else in
 * `onto`. Parsed first: a server copy has every default filled in, and an item
 * without them would look like it had been edited.
 */
export function replay(from: RoomDesign, to: RoomDesign, onto: RoomDesign): RoomDesign {
  return onto === from ? to : mergeDesigns(RoomDesign.parse(from), RoomDesign.parse(to), RoomDesign.parse(onto));
}

export const startHistory = (d: RoomDesign): SketchHistory => ({ past: [], present: d, future: [] });

export function addStep(h: SketchHistory, before: RoomDesign, after: RoomDesign): SketchHistory {
  if (before === after) return h;
  return { past: [...h.past, { before, after }].slice(-LIMIT), present: after, future: [] };
}

/** Show the copy a sync brought in; what can be undone stays. */
export const withSynced = (h: SketchHistory, synced: RoomDesign): SketchHistory => ({ ...h, present: synced });

export function undoStep(h: SketchHistory): SketchHistory {
  const step = h.past.at(-1);
  if (!step) return h;
  return { past: h.past.slice(0, -1), present: replay(step.after, step.before, h.present), future: [step, ...h.future] };
}

export function redoStep(h: SketchHistory): SketchHistory {
  const [step, ...rest] = h.future;
  if (!step) return h;
  return { past: [...h.past, step], present: replay(step.before, step.after, h.present), future: rest };
}
