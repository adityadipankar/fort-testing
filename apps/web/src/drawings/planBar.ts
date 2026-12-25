import { palette } from "@signal/tokens";
import type { PlanTool } from "./PlanEditor";

/*
 * The small toolbar just above a selected room (Aditya, 2026-12-25): what is
 * done to it most, right where it is. It is drawn in the sheet, like the room's
 * handles, so it goes along when the sheets scroll.
 */

const AZURE = palette.azure[600];
const H = 32;
const PAD = 4;
/** How far it is from the room, past the length written along its wall. */
const OFF = 22;
/** The app's own icons (ui/Icon.tsx), as paths: what is drawn in a sheet is plain SVG. */
const ICONS = {
  crop: "M240,192a8,8,0,0,1-8,8H200v32a8,8,0,0,1-16,0V200H64a8,8,0,0,1-8-8V72H24a8,8,0,0,1,0-16H56V24a8,8,0,0,1,16,0V184H232A8,8,0,0,1,240,192ZM96,72h88v88a8,8,0,0,0,16,0V64a8,8,0,0,0-8-8H96a8,8,0,0,0,0,16Z",
  trace: "M248,92.68a15.86,15.86,0,0,0-4.69-11.31L174.63,12.68a16,16,0,0,0-22.63,0L123.57,41.11l-58,21.77A16.06,16.06,0,0,0,55.35,75.23L32.11,214.68A8,8,0,0,0,40,224a8.4,8.4,0,0,0,1.32-.11l139.44-23.24a16,16,0,0,0,12.35-10.17l21.77-58L243.31,104A15.87,15.87,0,0,0,248,92.68Zm-69.87,92.19L63.32,204l47.37-47.37a28,28,0,1,0-11.32-11.32L52,192.7,71.13,77.86,126,57.29,198.7,130ZM112,132a12,12,0,1,1,12,12A12,12,0,0,1,112,132Zm96-15.32L139.31,48l24-24L232,92.68Z",
  scale: "M235.32,73.37,182.63,20.69a16,16,0,0,0-22.63,0L20.68,160a16,16,0,0,0,0,22.63l52.69,52.68a16,16,0,0,0,22.63,0L235.32,96A16,16,0,0,0,235.32,73.37ZM84.68,224,32,171.31l32-32,26.34,26.35a8,8,0,0,0,11.32-11.32L75.31,128,96,107.31l26.34,26.35a8,8,0,0,0,11.32-11.32L107.31,96,128,75.31l26.34,26.35a8,8,0,0,0,11.32-11.32L139.31,64l32-32L224,84.69Z",
  rooms: "M104,40H56A16,16,0,0,0,40,56v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V56A16,16,0,0,0,104,40Zm0,64H56V56h48v48Zm96-64H152a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V56A16,16,0,0,0,200,40Zm0,64H152V56h48v48Zm-96,32H56a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V152A16,16,0,0,0,104,136Zm0,64H56V152h48v48Zm96-64H152a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V152A16,16,0,0,0,200,136Zm0,64H152V152h48v48Z",
};
/** What a button opens: one of the plan's tools, or the whole plan to pick another room from. */
export type BarTool = (keyof typeof ICONS & PlanTool) | "rooms";
export interface BarButton {
  tool: BarTool;
  label: string;
  title: string;
  /** How wide the label is, in pixels. */
  text: number;
  /** The one to do next. */
  main?: boolean;
}

export const BAR_CSS =
  `.fp-bar{font-size:13px;font-weight:600;}.fp-bar>rect{fill:${palette.print.paper};stroke:${palette.print.line};}.fp-bar g{cursor:pointer;}.fp-bar g rect{fill:transparent;}.fp-bar text{fill:${palette.print.ink};dominant-baseline:central;}.fp-bar path{fill:${palette.print.ink};}.fp-bar g:hover rect{fill:${palette.print.panel};}` +
  `.fp-bar .main rect{fill:${AZURE};}.fp-bar .main:hover rect{fill:${palette.azure[500]};}.fp-bar .main text,.fp-bar .main path{fill:${palette.print.paper};}.moving .fp-bar{display:none;}`;

/** What a room can have done to it from there. A locked one only gets its scale. */
export function barButtons({ open, unscaled, crops, rooms }: { open: boolean; unscaled: boolean; crops: boolean; /** It was picked from a drawing with more of them. */ rooms: boolean }): BarButton[] {
  return [
    ...(open && crops ? [{ tool: "crop" as const, label: "Crop", title: "Choose what the sheet shows", text: 30 }] : []),
    ...(open ? [{ tool: "trace" as const, label: "Trace", title: "Draw the room afresh, over the original", text: 34 }] : []),
    ...(unscaled ? [{ tool: "scale" as const, label: "Set scale", title: "Say how long something on it is", text: 55, main: true }] : open ? [{ tool: "scale" as const, label: "Scale", title: "Check or change the scale", text: 34 }] : []),
    ...(open && rooms ? [{ tool: "rooms" as const, label: "View other rooms", title: "Go back to the whole plan and pick a different room", text: 104 }] : []),
  ];
}

/** The toolbar as SVG, in pixels: over the room, or just inside its top edge where the sheet ends. `room` is what can be seen of it. */
export function planBar(buttons: readonly BarButton[], room: { x: number; y: number; width: number }, sheet: { width: number }): string {
  if (!buttons.length) return "";
  const wide = (b: BarButton) => 10 + 16 + 6 + b.text + 10;
  const w = buttons.reduce((sum, b) => sum + wide(b), 0) + (buttons.length - 1) * 2 + 2 * PAD;
  const h = H + 2 * PAD;
  const left = Math.min(Math.max(room.x + room.width / 2 - w / 2, 1), sheet.width - w - 1);
  const top = room.y - OFF - h >= 1 ? room.y - OFF - h : room.y + 12;
  let x = left + PAD;
  const drawn = buttons.map((b) => {
    const at = x;
    x += wide(b) + 2;
    const y = top + PAD;
    return `<g data-tool="${b.tool}"${b.main ? ' class="main"' : ""}><title>${b.title}</title><rect x="${at}" y="${y}" width="${wide(b)}" height="${H}" rx="6"/><path transform="translate(${at + 10} ${y + 8}) scale(0.0625)" d="${ICONS[b.tool]}"/><text x="${at + 32}" y="${y + H / 2}">${b.label}</text></g>`;
  });
  return `<g class="fp-bar"><rect x="${left}" y="${top}" width="${w}" height="${h}" rx="10"/>${drawn.join("")}</g>`;
}
