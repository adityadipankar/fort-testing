import { useCallback, useRef, useState } from "react";
import type { LengthUnit } from "@signal/core";
import { gap } from "@signal/tokens";
import { ContextMenu, type MenuItem } from "../ui/ContextMenu";
import { Select } from "../ui/Select";
import { ToolButton, Toolbar, ToolSep } from "../ui/Toolbar";
import { OpeningWidth, type PlanWalls } from "./OpeningTools";
import type { RoomLook } from "./planFile";
import { OPENING_KINDS, type OpeningKind, type Openings } from "./useOpenings";

/** What Trace marks: the room first, as the rest goes in its walls. */
export type Marking = "room" | OpeningKind;
export const MARKS: { id: Marking; icon: "polygon" | "window" | "door"; label: string; title: string }[] = [
  { id: "room", icon: "polygon", label: "Room", title: "Room (R)" },
  { id: "window", icon: "window", label: "Window", title: "Window (W)" },
  { id: "door", icon: "door", label: "Door", title: "Door (D)" },
];

export interface Tracing {
  marking: Marking;
  /** The room is outlined, so there are walls to mark. */
  closed: boolean;
  /** Its corners are clicked one by one. */
  byHand: boolean;
  looking: boolean;
  /** Rigg couldn't find its walls. */
  notFound: boolean;
  /** How many doors Rigg marked by itself. */
  doors: number;
  /** A corner of the room is picked. */
  corner: boolean;
  openings: Pick<Openings, "picked" | "first" | "kind">;
  walls: Pick<PlanWalls, "on" | "picked">;
  unscaled?: boolean;
}

/** What to do next, in one short line. */
export function traceHint({ marking, closed, byHand, looking, notFound, doors, corner, openings, walls, unscaled }: Tracing): string {
  if (looking) return "Finding the walls…";
  if (marking === "room") {
    if (byHand) return `${notFound ? "Rigg couldn't find all the walls. " : ""}Click each corner, then the first one again.`;
    if (!closed) return "Click inside the room.";
    if (corner) return "Drag the corner to move it.";
    return `${doors ? `Rigg marked ${doors === 1 ? "a door" : `${doors} doors`}. ` : ""}Drag a corner, or click a wall to add one.`;
  }
  if (walls.on) return walls.picked === null ? "Click a wall to see or change its thickness." : "Type how thick this wall is, or click another.";
  const one = OPENING_KINDS.find((k) => k.id === openings.kind)!.label.toLowerCase();
  if (openings.picked) return unscaled ? "Drag its edges to change its width." : "Drag its edges, or type its width.";
  return openings.first ? `Now click the ${one}'s other edge.` : `Click one edge of a ${one} on a wall.`;
}

/**
 * Everything there is to do while tracing, right above the room (Aditya,
 * 2026-12-25): what to mark, what can be done to the part that is picked, and
 * what to do next.
 */
/** Why one way of starting suits this room better, under the two. */
export const startHint = (look: RoomLook): { pick: string; why: string } =>
  look === "clear"
    ? { pick: "Recommended: Auto detect", why: "The room looks empty." }
    : { pick: "Recommended: Mark corners", why: look === "busy" ? "The room has a lot drawn in it." : "The walls aren't clear enough to detect." };

/** Trace starts with how the room's corners get there (Aditya, 2026-12-25). */
export function TraceStart({ look, onAuto, onMark }: { look: RoomLook | null; onAuto: () => void; onMark: () => void }) {
  // No tooltips: the pointer is right there when it opens, and one would cover the line below.
  const said = look && startHint(look);
  const best = (is: boolean) => `btn dock-cta${is ? " primary" : ""}`;
  return (
    <Toolbar over label="Start the trace" className="trace-start" hint={said ? <><strong>{said.pick}</strong>{said.why}</> : "Looking at the room…"}>
      <button type="button" className={best(look === "clear")} onClick={onAuto}>
        Auto detect corners
      </button>
      <button type="button" className={best(look === "busy" || look === "unclear")} onClick={onMark}>
        Mark corners
      </button>
    </Toolbar>
  );
}

export function TraceBar({
  now,
  openings,
  unit,
  busy,
  onMark,
  onByHand,
  onWalls,
  onEveryWall,
  onRemoveCorner,
  canRemoveCorner,
  onBack,
  onDone,
}: {
  now: Tracing;
  openings: Openings;
  unit: LengthUnit;
  busy: boolean;
  onMark: (to: Marking) => void;
  /** Click the corners, or let Rigg find the walls. */
  onByHand: () => void;
  onWalls: () => void;
  onEveryWall: () => void;
  onRemoveCorner: () => void;
  canRemoveCorner: boolean;
  /** Let go of what is picked. */
  onBack: () => void;
  onDone: () => void;
}) {
  const { marking, closed, byHand, looking, corner, walls } = now;
  const { picked } = openings;
  const door = picked?.opening.kind === "door";
  const part = corner ? "corner" : walls.on ? "wall" : picked ? "opening" : null;
  const back = (
    <>
      <ToolButton icon="back" title={part === "wall" && walls.picked === null ? "Back to tracing (Esc)" : "Back (Esc)"} aria-label="Back" onClick={onBack} />
      <ToolSep />
    </>
  );
  return (
    <Toolbar over label="Trace" hint={traceHint(now)}>
      {part && back}
      {part === "corner" && <ToolButton icon="trash" text="Remove corner" title={canRemoveCorner ? "Remove this corner (⌫)" : "A room needs three corners"} disabled={!canRemoveCorner} onClick={onRemoveCorner} />}
      {part === "wall" && <ToolButton icon="ruler" text="Use for every wall" title={walls.picked === null ? "Click a wall first" : "Make every wall as thick as this one"} disabled={walls.picked === null} onClick={onEveryWall} />}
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
          {MARKS.map((m) => {
            const off = looking || (m.id !== "room" && !closed);
            return <ToolButton key={m.id} icon={m.icon} text={m.label} on={marking === m.id} disabled={off} title={off && !looking ? `${m.label}: outline the room first` : m.title} onClick={() => onMark(m.id)} />;
          })}
          <More
            disabled={looking}
            items={[
              { label: byHand ? "Auto detect corners" : "Mark corners", onSelect: onByHand },
              { label: "Wall thickness", disabled: !closed, onSelect: onWalls },
              { label: "Gap in a wall", disabled: !closed, checked: marking === "gap" || undefined, onSelect: () => onMark("gap") },
            ]}
          />
        </>
      )}
      <ToolSep />
      <button type="button" className="btn primary dock-cta" disabled={busy || looking || !closed} title={closed ? "Draw the clean room (Enter)" : "Outline the room first"} onClick={onDone}>
        Done
      </button>
    </Toolbar>
  );
}

function More({ items, disabled }: { items: MenuItem[]; disabled: boolean }) {
  const [at, setAt] = useState<{ x: number; y: number; right: number } | null>(null);
  const close = useCallback(() => setAt(null), []);
  // As in MenuButton: the press that closes the menu shouldn't open it again on the click.
  const wasOpen = useRef(false);
  return (
    <>
      <ToolButton
        icon="more"
        title="More"
        aria-label="More"
        aria-haspopup="menu"
        aria-expanded={!!at}
        disabled={disabled}
        onMouseDown={() => (wasOpen.current = !!at)}
        onClick={(e) => {
          if (wasOpen.current) return void (wasOpen.current = false);
          const b = e.currentTarget.getBoundingClientRect();
          setAt({ x: b.left, y: b.bottom + gap.xs, right: b.right });
        }}
      />
      {at && <ContextMenu at={at} items={items} label="More" onClose={close} />}
    </>
  );
}
