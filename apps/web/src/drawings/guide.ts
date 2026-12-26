import type { ShortcutGroup } from "../editor/shortcuts";
import type { IconName } from "../ui/Icon";

/**
 * What the drawing package tells about its own tools, from the "?" button
 * (Aditya, 2026-12-26): the guide in the right pane and the keyboard cheat
 * sheet. Keep both in step with the toolbars and their key handlers.
 */
export interface GuideTool {
  icon: IconName;
  name: string;
  /** Its key, as in the cheat sheet. */
  keys?: string[][];
  /** One or two short sentences on how to use it. */
  how: string;
  /** A close-up of it in use, in guide-shots/<shot>-<theme>.webp, and what it shows. Retaken by scripts/guide-snapshots.mjs. */
  shot?: { id: string; alt: string };
}

export const GUIDE: { id: string; title: string; tools: GuideTool[] }[] = [
  {
    id: "add",
    title: "Add a floor plan",
    tools: [
      { icon: "upload", name: "Add the file", how: "Drop a PDF, a DWG or DXF drawing, or a picture on the room's sheet. Or press Add floor plan in the package settings.", shot: { id: "add", alt: "A file held over an empty floor plan sheet" } },
      { icon: "plus", name: "Select rooms", how: "In a PDF or a drawing, click the plus in each room you want, then press Done. If Rigg finds only one room, it adds it for you.", shot: { id: "select", alt: "A plan with one room added and the pointer on the plus of another" } },
      { icon: "rooms", name: "Other rooms", how: "Goes back to the whole plan, so you can pick a different room." },
      { icon: "unlock", name: "Move and resize", how: "Click the plan, then drag it, or drag a corner to resize it. Press the lock beside it to keep it still." },
    ],
  },
  {
    id: "crop",
    title: "Crop and scale",
    tools: [
      { icon: "crop", name: "Crop", how: "Click the plan and press Crop. Drag the sides of the frame to what the sheet should show, then press Enter.", shot: { id: "crop", alt: "The crop frame around a room, with Crop to this" } },
      { icon: "ruler", name: "Set scale", how: "Click both ends of something whose length you know, such as a door. Type its length and press Enter.", shot: { id: "scale", alt: "A door measured from side to side, with its length typed in" } },
    ],
  },
  {
    id: "trace",
    title: "Trace a room",
    tools: [
      { icon: "tidy", name: "Auto trace", how: "Rigg draws the walls, doors and windows from your PDF or drawing. Press Edit trace to change them.", shot: { id: "autoTrace", alt: "A room with its walls, door and window drawn by Rigg" } },
      { icon: "pen", name: "Trace", how: "Opens the tools below, so you can draw the room yourself over your plan or picture." },
      { icon: "wall", name: "Wall", keys: [["W"]], how: "Click each corner of the room. It lands on the corners and lines of the drawing. Click the first corner again to close it, or press Esc to leave it open.", shot: { id: "wall", alt: "A wall landing on a corner of the drawing, with the corner zoomed in" } },
      { icon: "door", name: "Door", how: "Click where it starts on a wall, then where it ends.", shot: { id: "door", alt: "A door being placed on a wall, from one point to the next" } },
      { icon: "window", name: "Window", how: "Click where it starts on a wall, then where it ends.", shot: { id: "window", alt: "A window being placed on a wall, from one point to the next" } },
      { icon: "wallGap", name: "Gap", how: "An opening with nothing in it. Click both of its ends on a wall.", shot: { id: "gap", alt: "A gap being placed on a wall, from one point to the next" } },
      { icon: "tidy", name: "Auto draw", how: "Click your plan or picture, and Rigg draws the room for you to adjust." },
      { icon: "check", name: "Done", keys: [["Enter"]], how: "Keeps the room and hides what you drew it over. You can bring that back from the right pane." },
    ],
  },
  {
    id: "clean",
    title: "Clean up",
    tools: [
      { icon: "broom", name: "Clean up", how: "Selects everything inside the room except its walls, doors and windows. Click an object to keep it, then press Proceed.", shot: { id: "clean", alt: "A table, its chairs and a name, all selected" } },
      { icon: "select", name: "Edit by hand", how: "Double-click a room from a PDF or a drawing. Click a line, or drag a box over several, then press Delete." },
      { icon: "eye", name: "Layers", how: "While you edit a room, turn its layers on or off in the right pane.", shot: { id: "layers", alt: "The list of layers, with Furniture turned off" } },
    ],
  },
  {
    id: "mark",
    title: "Dimensions, notes and fill",
    tools: [
      { icon: "ruler", name: "Dimension", keys: [["D"]], how: "Click two points, then click where the line should go. The plan needs a scale first.", shot: { id: "dimension", alt: "The length of a window, on a line above it" } },
      { icon: "ruler", name: "Add all room dimensions", how: "Click the plan, then press this in the right pane. Every wall gets its length." },
      { icon: "text", name: "Note", keys: [["T"]], how: "Click where the note goes, then type. Click away when you're done.", shot: { id: "note", alt: "A note being typed on the sheet" } },
      { icon: "fill", name: "Fill", keys: [["F"]], how: "Pick a color, then click inside a closed area. No fill takes a color away.", shot: { id: "fill", alt: "A room filled with color" } },
      { icon: "gridDots", name: "Dot grid", how: "Shows dots to line things up by. They don't print." },
    ],
  },
  {
    id: "comments",
    title: "Comments and sharing",
    tools: [
      { icon: "comment", name: "Comment", keys: [["C"]], how: "Click anywhere on a sheet and type. Use @ to mention someone. Resolve a thread once it's dealt with." },
      { icon: "share", name: "Share", how: "Type your client's email. They see the sheets as they are now and can comment on them, but not change them." },
      { icon: "history", name: "Versions", how: "Save the package under a name in the package settings, so you can look back at it or restore it." },
    ],
  },
  {
    id: "devices",
    title: "Place devices",
    tools: [
      { icon: "device", name: "Place on the plan", how: "Close this guide and click the plan. Then drag a device from To place in the right pane onto it. Near a wall, it goes against the wall.", shot: { id: "place", alt: "A display going against a wall" } },
      { icon: "rotate", name: "Turn", keys: [["R"]], how: "Select a device and press R, or drag the handle beside it." },
      { icon: "trash", name: "Take off", keys: [["Delete"]], how: "Takes the selected device off the plan. It goes back to the list." },
    ],
  },
];

export const DRAWING_SHORTCUTS: ShortcutGroup[] = [
  {
    group: "Tools",
    items: [
      { label: "Select", keys: [["V"]] },
      { label: "Dimension", keys: [["D"]] },
      { label: "Note", keys: [["T"]] },
      { label: "Fill", keys: [["F"]] },
      { label: "Comment", keys: [["C"]] },
      { label: "Wall, while tracing", keys: [["W"]] },
      { label: "Crop, while editing a room", keys: [["C"]] },
      { label: "Scale, while editing a room", keys: [["S"]] },
    ],
  },
  {
    group: "Edit",
    items: [
      { label: "Undo", keys: [["Mod", "Z"]] },
      { label: "Redo", keys: [["Mod", "Shift", "Z"]] },
      { label: "Delete", keys: [["Delete"]] },
      { label: "Cancel or deselect", keys: [["Esc"]] },
      { label: "Type in the selected note", keys: [["Enter"]] },
      { label: "Move the sheet up or down the package", keys: [["Mod", "↑"], ["Mod", "↓"]] },
    ],
  },
  {
    group: "Trace",
    items: [
      { label: "Done", keys: [["Enter"]] },
      { label: "Draw at 45° steps", keys: [["Shift"]] },
      { label: "Draw or drag without snapping (hold)", keys: [["Mod"]] },
      { label: "Select several corners", keys: [["Shift", "Click"]] },
      { label: "Nudge the selected corners", keys: [["←"], ["→"], ["↑"], ["↓"]] },
      { label: "Nudge them further", keys: [["Shift", "Arrow"]] },
    ],
  },
  {
    group: "Plans and devices",
    items: [
      { label: "Resize the plan from its middle", keys: [["Alt", "Drag corner"]] },
      { label: "Turn in steps", keys: [["Shift", "Drag"]] },
      { label: "Turn the selected device", keys: [["R"]] },
      { label: "Move a device along one axis", keys: [["Shift", "Drag"]] },
      { label: "Select everything, while editing a room", keys: [["Mod", "A"]] },
      { label: "Select what is drawn the same way", keys: [["Alt", "Click"]] },
      { label: "Keyboard shortcuts", keys: [["?"]] },
    ],
  },
];
