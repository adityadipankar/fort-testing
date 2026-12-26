/**
 * Map editor keyboard shortcuts, modelled on Figma's. ⌘ on a Mac, Ctrl on
 * Windows and Linux. The list drives the cheat sheet (press ?), so keep it in
 * step with the key handler in OptionPage.
 */
export const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** ⌘ on a Mac, Ctrl elsewhere. Ctrl on a Mac is left alone (it right-clicks). */
export const modKey = (e: KeyboardEvent) => (IS_MAC ? e.metaKey : e.ctrlKey);

/** Key names as they read on this platform's keyboard. */
const MAC: Record<string, string> = { Mod: "⌘", Shift: "⇧", Alt: "⌥", Delete: "⌫" };
const PC: Record<string, string> = { Mod: "Ctrl", Shift: "Shift", Alt: "Alt", Delete: "Del" };
export const keyLabel = (k: string) => (IS_MAC ? MAC : PC)[k] ?? k;

/** A tooltip suffix such as "(⌘D)" or "(Ctrl+D)". */
export const hint = (...keys: string[]) => `(${keys.map(keyLabel).join(IS_MAC ? "" : "+")})`;

export interface Shortcut {
  label: string;
  /** Alternatives, each a list of keys pressed together. */
  keys: string[][];
}

export interface ShortcutGroup {
  group: string;
  items: Shortcut[];
}

export const SHORTCUTS: ShortcutGroup[] = [
  {
    group: "Tools",
    items: [
      { label: "Select and move", keys: [["V"]] },
      { label: "Pan the map (or scroll; hold Space and drag)", keys: [["H"], ["Space"]] },
      { label: "Comment", keys: [["C"]] },
      { label: "Cursor chat (everyone on the map sees it)", keys: [["/"]] },
      { label: "Add area", keys: [["A"]] },
      { label: "Add object and choose its device", keys: [["P"]] },
      { label: "Add rack", keys: [["R"]] },
    ],
  },
  {
    group: "View",
    items: [
      { label: "Zoom to fit", keys: [["Shift", "1"], ["F"]] },
      { label: "Zoom to selection", keys: [["Shift", "2"]] },
      { label: "Zoom to 100%", keys: [["Shift", "0"]] },
      { label: "Zoom in", keys: [["Mod", "+"], ["+"]] },
      { label: "Zoom out", keys: [["Mod", "−"], ["−"]] },
      { label: "Cables: show, hint or hide", keys: [["Shift", "C"]] },
      { label: "Show or hide cable IDs", keys: [["Shift", "L"]] },
      { label: "Bundle cables into trunks", keys: [["Shift", "B"]] },
    ],
  },
  {
    group: "Edit",
    items: [
      { label: "Undo", keys: [["Mod", "Z"]] },
      { label: "Redo", keys: [["Mod", "Shift", "Z"]] },
      { label: "Duplicate (again: repeats the last copy's spacing)", keys: [["Mod", "D"]] },
      { label: "Drag a copy", keys: [["Alt", "Drag"]] },
      { label: "Copy", keys: [["Mod", "C"]] },
      { label: "Paste", keys: [["Mod", "V"]] },
      { label: "Delete", keys: [["Delete"]] },
      { label: "Nudge (rack devices move a unit)", keys: [["←"], ["→"], ["↑"], ["↓"]] },
      { label: "Nudge 10px", keys: [["Shift", "Arrow"]] },
      { label: "Move along one axis", keys: [["Shift", "Drag"]] },
      { label: "Resize from the center", keys: [["Alt", "Drag edge"]] },
      { label: "Resize in proportion", keys: [["Shift", "Drag edge"]] },
      { label: "Drag or resize without snapping (hold)", keys: [["Mod"]] },
      { label: "Cancel a drag", keys: [["Esc"]] },
      { label: "Select all", keys: [["Mod", "A"]] },
      { label: "Add to or take out of the selection", keys: [["Shift", "Click"]] },
      { label: "Select several: drag a box on empty map (Shift inside an area)", keys: [["Drag"]] },
      { label: "Group", keys: [["Mod", "G"]] },
      { label: "Ungroup", keys: [["Mod", "Shift", "G"]] },
      { label: "Lock / unlock (can't be moved or deleted)", keys: [["Mod", "Shift", "L"]] },
      { label: "Align left / right", keys: [["Alt", "A"], ["Alt", "D"]] },
      { label: "Align top / bottom", keys: [["Alt", "W"], ["Alt", "S"]] },
      { label: "Align horizontal / vertical centers", keys: [["Alt", "H"], ["Alt", "V"]] },
      { label: "Tidy an area (even columns, standard spacing)", keys: [["Double-click edge"]] },
      { label: "Tidy cables (re-route every cable, pinned ones too)", keys: [["Shift", "T"]] },
      { label: "Deselect", keys: [["Esc"]] },
    ],
  },
  {
    group: "File",
    items: [{ label: "Save to version history, with a name", keys: [["Mod", "Alt", "S"]] }],
  },
  {
    group: "Panels",
    items: [
      { label: "Show or hide panels", keys: [["Mod", "\\"]] },
      { label: "Show or hide Layers", keys: [["Alt", "1"]] },
      { label: "Choose a device for the selected object", keys: [["Mod", "K"]] },
      { label: "Keyboard shortcuts", keys: [["?"]] },
    ],
  },
];
