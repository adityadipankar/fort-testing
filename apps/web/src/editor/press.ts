import type { Tool } from "./Canvas";

/** What pressing the mouse on the map starts. `null` leaves the press to what's under it (a text field). */
export type Press = "marquee" | "item" | "pan" | null;

/**
 * With the select tool a left drag moves what's under it or draws a selection
 * box, and never pans: panning is the hand tool, Space, the middle button or
 * scrolling. So a drag on anything that can't move (a locked area or card, a
 * rack's body, a view-only map) draws a box, as in Figma.
 */
export function pressOf(o: {
  tool: Tool;
  button: number;
  /** On a text field or menu. */
  field: boolean;
  /** On a button. */
  control: boolean;
  /** On a drag handle that may move. */
  movable: boolean;
  /** Shift held inside an area: a box around the cards in it, not a move of the area. */
  boxInArea: boolean;
  /** Whether the map can select several things at all. */
  canBox: boolean;
}): Press {
  if (o.tool !== "select" || o.button !== 0) return "pan";
  if (o.field) return null;
  if (o.movable && !o.control && !(o.boxInArea && o.canBox)) return "item";
  return o.canBox ? "marquee" : "pan";
}
