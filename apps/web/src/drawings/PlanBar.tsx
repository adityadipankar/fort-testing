import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { TipId } from "@signal/core";
import { Icon } from "../ui/Icon";
import { ToolButton, Toolbar, ToolSep } from "../ui/Toolbar";
import type { PlanTool } from "./PlanEditor";
import { TraceTip } from "./TraceTip";

/** The tools that trace a picture, in the toolbar above it once Trace is pressed (Aditya, 2026-12-25). */
export type TraceTool = "wall" | "door" | "window" | "gap" | "auto";
export const TRACE_TOOLS: readonly TraceTool[] = ["wall", "door", "window", "gap", "auto"];
/** What a button opens: one of the plan's tools, or the whole plan to pick another room from. */
export type BarTool = Exclude<PlanTool, "select" | "trace"> | "rooms" | "clean" | "cropDone" | "trace" | "editTrace" | TraceTool | "done";
export interface BarButton {
  tool: BarTool;
  label: string;
  title: string;
  /** The one to do next. */
  main?: boolean;
  /** Nothing for it to do just now. */
  disabled?: boolean;
  /** The tool in hand. */
  on?: boolean;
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

const ICONS = { crop: "crop", scale: "ruler", clean: "broom", rooms: "rooms", cropDone: "check", trace: "pen", editTrace: "pen", wall: "wall", door: "door", window: "window", gap: "wallGap", auto: "tidy", done: "check" } as const;
/** How far it is from the room, past the length written along its wall. */
const OFF = 8;
/** From the room's top edge, where the sheet has no space above it. */
const INSIDE = 12;

/** Whether a plan is one whose room can be cleaned up: lines of its own, and a room among them. */
export const cleansUp = (plan: { key: string; picture?: boolean; room: readonly unknown[] }) => plan.key.endsWith(".svg") && !plan.picture && plan.room.length >= 3;

/** What a room can have done to it from there. A locked one only gets its scale. */
export function barButtons({ open, unscaled, crops, cropped, cleans, messy, rooms, traces }: { open: boolean; unscaled: boolean; crops: boolean; /** Part of the page is chosen already, as a room or by a crop. */ cropped: boolean; /** It has lines of its own, with a room among them, that can be cleaned up. */ cleans: boolean; /** Whether anything is drawn inside the room, once that is known. */ messy?: boolean; /** It was picked from a drawing with more of them. */ rooms: boolean; /** A picture or a page that can be traced into a room, or whose trace can be changed (Aditya, 2026-12-25). */ traces?: "trace" | "editTrace" }): BarButton[] {
  return [
    ...(open && crops ? [{ tool: "crop" as const, label: cropped ? "Recrop" : "Crop", title: "Choose what the sheet shows" }] : []),
    ...(open && traces === "trace" ? [{ tool: "trace" as const, label: "Trace", title: "Draw the room over the picture: its walls, doors and windows. The picture is hidden once you're done" }] : []),
    ...(open && traces === "editTrace" ? [{ tool: "editTrace" as const, label: "Edit trace", title: "Change the room's walls, doors and windows, with the picture shown underneath meanwhile" }] : []),
    ...(unscaled ? [{ tool: "scale" as const, label: "Set scale", title: "Say how long something on it is" }] : open ? [{ tool: "scale" as const, label: "Scale", title: "Check or change the scale" }] : []),
    ...(open && cleans ? [{ tool: "clean" as const, label: "Clean up", title: messy === false ? "Nothing is drawn inside the room" : "Remove everything drawn inside the room, but its walls, doors and windows", disabled: messy === false }] : []),
    ...(open && rooms ? [{ tool: "rooms" as const, label: "View other rooms", title: "Go back to the whole plan and pick a different room" }] : []),
  ];
}

/** The trace tools, with the one in hand on, and Done (Aditya, 2026-12-25). */
export function traceButtons(on: TraceTool | null): BarButton[] {
  return [
    { tool: "wall", label: "Wall", title: "Wall (W): click the wall's corners on the picture; the first one again closes the room, Esc leaves it open", on: on === "wall" },
    { tool: "door", label: "Door", title: "Door: click where it starts on a wall, then where it ends", on: on === "door" },
    { tool: "window", label: "Window", title: "Window: click where it starts on a wall, then where it ends", on: on === "window" },
    { tool: "gap", label: "Gap", title: "Gap: an opening with nothing in it, from one click on a wall to the next", on: on === "gap" },
    { tool: "auto", label: "Auto draw", title: "Auto draw: click the picture, and Rigg draws the room, its walls, doors and windows for you to adjust", on: on === "auto" },
    { tool: "done", label: "Done", title: "Done (Enter): keeps the room and hides the picture. You can show it again from the right pane" },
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
export function PlanBar({ at, tip, onTool, onScroll, onTipClose }: { at: PlanBarAt; /** A tip shown above it, the first time with "Got it". */ tip?: TipId | null; onTool: (tool: BarTool) => void; /** A wheel over it scrolls the sheets under it. */ onScroll: (by: number) => void; onTipClose?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  // Dragged by its grip, it keeps that distance from its usual spot while the same object stays selected (Aditya, 2026-12-25); the next object gets it at the usual spot again.
  const [shift, setShift] = useState<{ part: string; dx: number; dy: number } | null>(null);
  const grab = useRef<{ id: number; x: number; y: number; dx: number; dy: number } | null>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const { offsetWidth: w, offsetHeight: h } = ref.current;
    if (w !== box.w || h !== box.h) setBox({ w, h });
  });
  if (!at.buttons.length) return null;
  const cropping = at.buttons.some((b) => b.tool === "cropDone");
  const tracing = at.buttons.some((b) => b.tool === "done");
  const usual = barPlace(at, box);
  const moved = shift?.part === at.part ? shift : null;
  // Never out of the window it lies over.
  const layer = ref.current?.parentElement;
  const keep = (v: number, long: number | undefined, size: number) => (long === undefined ? v : Math.min(Math.max(v, 0), Math.max(0, long - size)));
  const place = { left: keep(usual.left + (moved?.dx ?? 0), layer?.clientWidth, box.w), top: keep(usual.top + (moved?.dy ?? 0), layer?.clientHeight, box.h) };
  const gripDown = (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: moved?.dx ?? 0, dy: moved?.dy ?? 0 };
  };
  const gripMove = (e: ReactPointerEvent<HTMLSpanElement>) => {
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    setShift({ part: at.part, dx: g.dx + e.clientX - g.x, dy: g.dy + e.clientY - g.y });
  };
  const gripUp = (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (grab.current?.id === e.pointerId) grab.current = null;
  };
  return (
    <div className="fp-bar-layer">
      <Toolbar ref={ref} over label={cropping ? "Crop" : tracing ? "Trace" : "Selected room"} hint={at.hint || undefined} style={place} onWheel={(e) => !e.ctrlKey && !e.metaKey && onScroll(e.deltaY)}>
        <span className="bar-grip" title="Drag to move the toolbar" onPointerDown={gripDown} onPointerMove={gripMove} onPointerUp={gripUp} onPointerCancel={gripUp} onClick={(e) => e.stopPropagation()}>
          <Icon name="grip" size="sm" />
        </span>
        {at.buttons.map((b) => (
          // A plain row of icons over the room, none of them first among the rest; the name comes up on hovering (Aditya, 2026-12-25). Crop keeps its one labeled button, and so does Done.
          <span key={b.tool} className="contents">
            {b.tool === "done" && <ToolSep />}
            <ToolButton data-tool={b.tool} icon={ICONS[b.tool]} text={cropping || b.tool === "done" ? b.label : undefined} aria-label={b.label} title={cropping || b.tool === "done" ? b.title : `${b.label}. ${b.title}`} className={b.main ? "main" : undefined} disabled={b.disabled} on={b.on} onClick={() => onTool(b.tool)} />
          </span>
        ))}
        {tip && onTipClose && <TraceTip id={tip} onClose={onTipClose} />}
      </Toolbar>
    </div>
  );
}
