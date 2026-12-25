import type { LengthUnit } from "@signal/core";
import { Select } from "../ui/Select";
import { ToolButton, Toolbar, ToolSep } from "../ui/Toolbar";
import { OpeningWidth } from "./OpeningTools";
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
  /** Rigg is finding the walls. */
  looking?: boolean;
  /** There is more than one room: a click tells which one Rigg is to trace. */
  picks?: boolean;
  /** Why Rigg left the corners to them: a lot is drawn in the room, or its walls can't be made out. */
  why?: "busy" | "unclear" | null;
  /** Rigg drew every room it could find, for them to pick from: how many, and how many are picked. */
  rooms?: { found: number; picked: number };
  /** Nothing is drawn yet: Auto draw or Hand draw is the choice (Aditya, 2026-12-25). */
  starting?: boolean;
  /** Which of the two was picked. */
  way?: "auto" | "hand" | null;
}

const WHY = { busy: "This room has a lot drawn in it. ", unclear: "Rigg couldn't make out the walls. " };

/** What to do next, in one short line. */
export function traceHint({ marking, doors, corner, openings, unscaled, open, drawing, corners = 0, looking, picks, why, rooms }: Tracing): string {
  if (looking) return "Finding the walls…";
  if (rooms) return rooms.picked ? `${rooms.picked === 1 ? "1 room" : `${rooms.picked} rooms`} picked. Pick more, or press Done.` : `Rigg found ${rooms.found} rooms. Click Use this room in each one you want, then Done.`;
  if (picks) return "There is more than one room here. Click inside yours.";
  if (marking === "room") {
    if (corner) return "Drag the corner to move it.";
    if (drawing) {
      if (corners < 2) return `${why && !corners ? WHY[why] : ""}Click each corner, then the first one again.`;
      return corners < 3 ? "Click the next corner, or Done if this is all." : "Click the first corner to close the room, or Done to leave it open.";
    }
    if (open) return "Drag the corners and the walls' outer edges. Outline goes on from the last corner.";
    return `${doors ? `Rigg marked ${doors === 1 ? "a door" : `${doors} doors`}. ` : ""}Drag the corners and the walls' outer edges. Clear starts over.`;
  }
  const one = OPENING_KINDS.find((k) => k.id === openings.kind)!.label.toLowerCase();
  if (openings.picked) return unscaled ? "Drag its edges to change its width." : "Drag its edges, or type its width.";
  return openings.first ? `Now click the ${one}'s other edge.` : `Click one edge of a ${one} on a wall.`;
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
  onClear,
  onHand,
  onAuto,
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
  /** There is a wall, for the rest to go in, or a room is picked to be drawn. */
  ready: boolean;
  /** Take all of it away, back to the choice of Auto draw or Hand draw. */
  onClear: () => void;
  /** Click the corners by hand; with a room drawn, change its outline. */
  onHand: () => void;
  /** Have Rigg draw the room. */
  onAuto: () => void;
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
  // Two plain buttons to begin with, neither picked, and no words under them (Aditya, 2026-12-25).
  if (now.starting)
    return (
      <Toolbar over label="Trace">
        <ToolButton icon="tidy" text="Auto draw" disabled={busy} title="Let Rigg draw the room: its outline, walls, doors and windows" onClick={onAuto} />
        <ToolButton icon="polygon" text="Hand draw" disabled={busy} title="Click each corner of the room yourself" onClick={onHand} />
      </Toolbar>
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
          <ToolButton icon="tidy" text="Auto draw" on={now.way === "auto" && marking === "room"} disabled={busy || now.looking} title="Let Rigg draw the room again" onClick={onAuto} />
          <ToolButton icon="polygon" text="Hand draw" on={now.way === "hand" && marking === "room" && !now.rooms} disabled={busy || now.looking} title={now.rooms || now.way === "auto" ? "Click the corners yourself" : now.open ? "Go on from the last corner (R)" : "Change the outline (R)"} onClick={onHand} />
          {ADDS.map((m) => (
            <ToolButton key={m.id} icon={m.icon} text={m.label} on={marking === m.id} disabled={!ready || !!now.rooms} title={!ready || now.rooms ? "Draw a wall first" : marking === m.id ? "Back to the corners (Esc)" : m.title} onClick={() => onMark(marking === m.id ? "room" : m.id)} />
          ))}
          <ToolSep />
          <ToolButton icon="trash" text="Clear" disabled={busy || now.looking} title="Take the whole trace away, back to Auto draw or Hand draw (⌫)" onClick={onClear} />
        </>
      )}
      <ToolSep />
      <button type="button" className="btn primary dock-cta" disabled={busy || !ready} title={now.rooms ? (ready ? "Draw the picked rooms (Enter)" : "Pick a room first") : ready ? "Draw the clean room (Enter)" : "Draw a wall first"} onClick={onDone}>
        Done
      </button>
    </Toolbar>
  );
}
