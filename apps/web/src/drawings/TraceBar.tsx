import type { ReactNode } from "react";
import type { LengthUnit } from "@signal/core";
import { Select } from "../ui/Select";
import { ToolButton, Toolbar, ToolSep } from "../ui/Toolbar";
import { OpeningWidth } from "./OpeningTools";
import type { RoomLook } from "./planFile";
import { OPENING_KINDS, type OpeningKind, type Openings } from "./useOpenings";

/** What Trace marks: the room first, as the rest goes in its walls. */
export type Marking = "room" | OpeningKind;
const ADDS: { id: OpeningKind; icon: "window" | "door" | "wallGap"; label: string; title: string }[] = [
  { id: "door", icon: "door", label: "Door", title: "Add a door (D)" },
  { id: "window", icon: "window", label: "Window", title: "Add a window (W)" },
  { id: "gap", icon: "wallGap", label: "Gap", title: "Add an opening with nothing in it (G)" },
];

/** A room that is outlined. */
export interface Tracing {
  marking: Marking;
  /** How many doors Rigg marked by itself. */
  doors: number;
  /** A corner of the room is picked. */
  corner: boolean;
  openings: Pick<Openings, "picked" | "first" | "kind">;
  unscaled?: boolean;
  /** The outline isn't closed. */
  open?: boolean;
  /** It goes on from its last corner. */
  drawing?: boolean;
  /** How many corners it has. */
  corners?: number;
  /** Rigg couldn't find the walls, so the corners are marked. */
  notFound?: boolean;
}

/** What to do next, in one short line. */
export function traceHint({ marking, doors, corner, openings, unscaled, open, drawing, corners = 0, notFound }: Tracing): string {
  if (marking === "room") {
    if (corner) return "Drag the corner to move it.";
    if (drawing) {
      if (corners < 2) return `${notFound && !corners ? "Rigg couldn't find the walls. " : ""}Click each corner, then the first one again.`;
      return corners < 3 ? "Click the next corner, or Done if this is all." : "Click the first corner to close the room, or Done to leave it open.";
    }
    if (open) return "Drag the corners and the walls' outer edges. Outline goes on from the last corner.";
    return `${doors ? `Rigg marked ${doors === 1 ? "a door" : `${doors} doors`}. ` : ""}Drag the corners and the walls' outer edges. Press Delete to start over.`;
  }
  const one = OPENING_KINDS.find((k) => k.id === openings.kind)!.label.toLowerCase();
  if (openings.picked) return unscaled ? "Drag its edges to change its width." : "Drag its edges, or type its width.";
  return openings.first ? `Now click the ${one}'s other edge.` : `Click one edge of a ${one} on a wall.`;
}

/** How the room's corners get there, and how far that is. */
export interface Starting {
  /** Whether Rigg finds them. Null while Trace still asks. */
  way: "auto" | null;
  /** What Rigg makes of the room. Null until it has looked. */
  look: RoomLook | null;
  looking: boolean;
}

const WHY: Record<RoomLook, string> = {
  clear: "The room looks empty.",
  busy: "The room has a lot drawn in it.",
  several: "There is more than one room here.",
  unclear: "The walls aren't clear enough to detect.",
};

/** Which way suits this room better and why, then what to do next. */
export function startHint({ way, look, looking }: Starting): { head?: string; text: string } {
  if (way === "auto") return { text: looking ? "Finding the walls…" : "Click inside your room." };
  return look ? { head: `Recommended: ${look === "clear" ? "Auto detect" : "Mark corners"}`, text: WHY[look] } : { text: "Looking at the room…" };
}

/** Trace starts with how the room's corners get there (Aditya, 2026-12-25). */
export function TraceStart({ now, onAuto, onMark }: { now: Starting; onAuto: () => void; onMark: () => void }) {
  const { way, look } = now;
  const { head, text } = startHint(now);
  // No tooltips: the pointer is right there when it opens, and one would cover the line below.
  const button = (to: "auto" | "hand", label: ReactNode, best: boolean, onClick: () => void) => (
    <button type="button" className={`btn dock-cta${(way ? way === to : best) ? " primary" : ""}`} aria-pressed={way === to} onClick={onClick}>
      {label}
    </button>
  );
  return (
    <Toolbar over label="Start the trace" className={`trace-start${way ? "" : " asks"}`} hint={<>{head && <strong>{head}</strong>}{text}</>}>
      {button("auto", "Auto detect corners", look === "clear", onAuto)}
      {button("hand", "Mark corners", !!look && look !== "clear", onMark)}
    </Toolbar>
  );
}

/**
 * Trace is one step (Aditya, 2026-12-25): the outline, windows, doors and gaps
 * are all there from the start, in any order, and Done ends it at any point
 * from the first wall on. Above that, what can be done to the part that is
 * picked, and what to do next.
 */
export function TraceBar({
  now,
  openings,
  unit,
  busy,
  ready,
  onOutline,
  onMark,
  onRemoveCorner,
  canRemoveCorner,
  onBack,
  onDone,
}: {
  now: Tracing;
  openings: Openings;
  unit: LengthUnit;
  busy: boolean;
  /** There is a wall, for the rest to go in. */
  ready: boolean;
  onOutline: () => void;
  onMark: (to: Marking) => void;
  onRemoveCorner: () => void;
  canRemoveCorner: boolean;
  /** Let go of what is picked. */
  onBack: () => void;
  onDone: () => void;
}) {
  const { marking, corner } = now;
  const { picked } = openings;
  const door = picked?.opening.kind === "door";
  const part = corner ? "corner" : picked ? "opening" : null;
  const back = (
    <>
      <ToolButton icon="back" title="Back (Esc)" aria-label="Back" onClick={onBack} />
      <ToolSep />
    </>
  );
  return (
    <Toolbar over label="Trace" hint={traceHint(now)}>
      {part && back}
      {part === "corner" && <ToolButton icon="trash" text="Remove corner" title={canRemoveCorner ? "Remove this corner (⌫)" : now.open ? "A wall needs two corners" : "A closed room needs three corners"} disabled={!canRemoveCorner} onClick={onRemoveCorner} />}
      {part === "opening" && picked && (
        <>
          <Select value={picked.opening.kind} aria-label="What this opening is" onChange={(e) => openings.become(e.target.value as OpeningKind)}>
            {OPENING_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </Select>
          {!now.unscaled && <OpeningWidth openings={openings} unit={unit} />}
          {door && <ToolButton icon="flipH" text="Swap hinge" title="Put the hinge at the other edge" onClick={() => openings.flip("flipX")} />}
          {door && <ToolButton icon="flipV" text={picked.opening.flipY ? "Open in" : "Open out"} title="Open to the other side of the wall" onClick={() => openings.flip("flipY")} />}
          <ToolButton icon="trash" text="Remove" title="Remove (⌫)" onClick={openings.remove} />
        </>
      )}
      {!part && (
        <>
          <ToolButton icon="polygon" text="Outline" on={marking === "room" && (!!now.drawing || !now.open)} title={now.open ? "Go on from the last corner (R)" : "Change the outline (R)"} onClick={onOutline} />
          {ADDS.map((m) => (
            <ToolButton key={m.id} icon={m.icon} text={m.label} on={marking === m.id} disabled={!ready} title={!ready ? "Draw a wall first" : marking === m.id ? "Back to the corners (Esc)" : m.title} onClick={() => onMark(marking === m.id ? "room" : m.id)} />
          ))}
        </>
      )}
      <ToolSep />
      <button type="button" className="btn primary dock-cta" disabled={busy || !ready} title={ready ? "Draw the clean room (Enter)" : "Draw a wall first"} onClick={onDone}>
        Done
      </button>
    </Toolbar>
  );
}
