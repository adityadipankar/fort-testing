import { useLayoutEffect, useRef, useState } from "react";
import { ToolButton, Toolbar } from "../ui/Toolbar";
import type { PlanTool } from "./PlanEditor";

/** What a button opens: one of the plan's tools, or the whole plan to pick another room from. */
export type BarTool = Exclude<PlanTool, "select"> | "rooms" | "clean" | "door" | "window" | "cropDone";
export interface BarButton {
  tool: BarTool;
  label: string;
  title: string;
  /** The one to do next. */
  main?: boolean;
  /** Nothing for it to do just now. */
  disabled?: boolean;
}
/** Where the toolbar goes, in pixels: above what can be seen of the room, within the sheet. */
export interface PlanBarAt {
  part: string;
  buttons: BarButton[];
  /** What was found in the room's walls, under the buttons. */
  hint?: string;
  room: { x: number; y: number; width: number; /** Its bottom, when the bar can go under it instead. */ bottom?: number };
  sheet: { x: number; y: number; width: number; height?: number };
}

const ICONS = { crop: "crop", trace: "pen", scale: "ruler", clean: "broom", rooms: "rooms", door: "door", window: "window", cropDone: "check" } as const;
/** How far it is from the room, past the length written along its wall. */
const OFF = 22;
/** From the room's top edge, where the sheet has no space above it. */
const INSIDE = 12;

/** Whether a plan is one whose room can be cleaned up: lines of its own, and a room among them. */
export const cleansUp = (plan: { key: string; picture?: boolean; room: readonly unknown[] }) => plan.key.endsWith(".svg") && !plan.picture && plan.room.length >= 3;

/** What a room can have done to it from there. A locked one only gets its scale. */
export function barButtons({ open, unscaled, opens, crops, cropped, cleans, messy, rooms }: { open: boolean; unscaled: boolean; /** It has a room whose walls can take a door or a window. */ opens: boolean; crops: boolean; /** Part of the page is chosen already, as a room or by a crop. */ cropped: boolean; /** It has lines of its own, with a room among them, that can be cleaned up. */ cleans: boolean; /** Whether anything is drawn inside the room, once that is known. */ messy?: boolean; /** It was picked from a drawing with more of them. */ rooms: boolean }): BarButton[] {
  return [
    ...(open && crops ? [{ tool: "crop" as const, label: cropped ? "Recrop" : "Crop", title: "Choose what the sheet shows" }] : []),
    ...(open ? [{ tool: "trace" as const, label: "Trace", title: "Draw the room afresh, over the original" }] : []),
    ...(unscaled ? [{ tool: "scale" as const, label: "Set scale", title: "Say how long something on it is" }] : open ? [{ tool: "scale" as const, label: "Scale", title: "Check or change the scale" }] : []),
    ...(open && cleans ? [{ tool: "clean" as const, label: "Clean up", title: messy === false ? "Nothing is drawn inside the room" : "Remove everything drawn inside the room, but its walls, doors and windows", disabled: messy === false }] : []),
    ...(open && rooms ? [{ tool: "rooms" as const, label: "View other rooms", title: "Go back to the whole plan and pick a different room" }] : []),
    ...(open && opens ? [{ tool: "door" as const, label: "Door", title: "Add a door: click where it starts on a wall, then where it ends" }, { tool: "window" as const, label: "Window", title: "Add a window: click where it starts on a wall, then where it ends" }] : []),
  ];
}

/** "2 doors and 3 windows": what Rigg marked in the room's walls (Aditya, 2026-12-25). Empty when nothing was. */
export function foundHint(rooms: readonly { openings?: readonly { kind: "door" | "window" | "gap" }[] }[]): string {
  const all = rooms.flatMap((r) => r.openings ?? []);
  const some = (kind: "door" | "window" | "gap", one: string) => {
    const n = all.filter((o) => o.kind === kind).length;
    return n ? [`${n} ${one}${n === 1 ? "" : "s"}`] : [];
  };
  const parts = [...some("door", "door"), ...some("window", "window"), ...some("gap", "opening")];
  return parts.length ? `${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0]} marked` : "";
}

/** Over the middle of the room, else under it when it may go there, or just inside its top edge where the sheet ends. */
export function barPlace({ room, sheet }: Pick<PlanBarAt, "room" | "sheet">, box: { w: number; h: number }): { left: number; top: number } {
  const above = room.y - OFF - box.h;
  const below = room.bottom !== undefined ? room.bottom + OFF : undefined;
  const fits = below !== undefined && sheet.height !== undefined && below + box.h <= sheet.y + sheet.height - 1;
  return {
    left: Math.min(Math.max(room.x + room.width / 2 - box.w / 2, sheet.x + 1), Math.max(sheet.x + 1, sheet.x + sheet.width - box.w - 1)),
    top: above >= sheet.y + 1 ? above : fits ? below : room.y + INSIDE,
  };
}

/**
 * The small toolbar just above a selected room (Aditya, 2026-12-25): what is
 * done to it most, right where it is. It lies over the sheets and goes along
 * when they scroll.
 */
export function PlanBar({ at, onTool, onScroll }: { at: PlanBarAt; onTool: (tool: BarTool) => void; /** A wheel over it scrolls the sheets under it. */ onScroll: (by: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    if (!ref.current) return;
    const { offsetWidth: w, offsetHeight: h } = ref.current;
    if (w !== box.w || h !== box.h) setBox({ w, h });
  });
  if (!at.buttons.length) return null;
  const cropping = at.buttons.some((b) => b.tool === "cropDone");
  return (
    <div className="fp-bar-layer">
      <Toolbar ref={ref} over label={cropping ? "Crop" : "Selected room"} hint={at.hint || undefined} style={barPlace(at, box)} onWheel={(e) => !e.ctrlKey && !e.metaKey && onScroll(e.deltaY)}>
        {at.buttons.map((b) => (
          // A plain row of icons over the room, none of them first among the rest; the name comes up on hovering (Aditya, 2026-12-25). Crop keeps its one labeled button.
          <ToolButton key={b.tool} data-tool={b.tool} icon={ICONS[b.tool]} text={cropping ? b.label : undefined} aria-label={b.label} title={cropping ? b.title : `${b.label}. ${b.title}`} className={b.main ? "main" : undefined} disabled={b.disabled} onClick={() => onTool(b.tool)} />
        ))}
      </Toolbar>
    </div>
  );
}
