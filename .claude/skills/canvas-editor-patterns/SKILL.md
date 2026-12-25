---
name: canvas-editor-patterns
description: Build or refine a canvas editor (floor plans, diagrams, whiteboards, layout tools) that behaves the way Figma users expect. Use for selection, box select, dragging, snapping and guides, resizing, rotation, modifier keys, undo and redo, zoom and pan, side panels, dot grids and live co-editing.
---

# Canvas editor patterns

People bring habits from Figma and similar tools. Match those exactly and nobody needs
a manual. Put your own ideas into what the tool is for, not into how dragging works.

## Foundations

1. **Geometry is pure and has no units.** Snapping, resizing and hit-testing are plain
   functions on boxes and points, in the shared package. The same code then serves web,
   phone and tests, in pixels or millimeters.
2. **Thresholds are in screen pixels.** Divide by the zoom before comparing, so
   snapping feels the same at every zoom.
3. **One place decides what a press starts**: move, select box, pan, or nothing. Give it
   the tool, button, keys and what is under the pointer, and test it as a table.
4. **Preview while dragging, save on release.** One drag is one undo step.
5. **A press that moves less than about 4 px is a click.** Capture the pointer only after
   that, or double-clicks break.

## The feel

- **Nothing moves unless the person moved it.** Opening an editor in place, hiding the
  panels or changing tool leaves the drawing where it was, at the same zoom.
- What is dropped never jumps back first. In React, commit the new state synchronously
  (`flushSync`) before taking the drag preview away.
- Lines, handles and labels keep their thickness at any zoom.
- Handles show only on what is selected. Esc or a click elsewhere puts them away.
- Tools, not wizards. Each works alone, in any order, and can be left at any time.
- Delete is a key, a menu item and a panel button. No floating delete button on the
  drawing.
- The right-click menu is the same on the canvas and in the layers list.
- Always show the way: a hover outline, the right pointer, and live measurements.

## Details

- Selecting, snapping, resizing, rotating, keys:
  [references/interactions.md](references/interactions.md)
- Undo, saving and several people at once:
  [references/history-and-live.md](references/history-and-live.md)
- View, grid, panels and pointers: [references/view-and-chrome.md](references/view-and-chrome.md)

## Test by hand

- [ ] Every drag at the lowest and highest zoom, and cancelled with Esc
- [ ] Each modifier pressed and let go **in the middle** of a drag
- [ ] Undo after a drag, a slider, a rename, a paste and a delete
- [ ] A turned item: move, resize and snap it
- [ ] A trackpad, a mouse with a wheel, and touch
- [ ] Two windows editing the same file, one of them undoing
- [ ] A file ten times larger than usual

## Worked example

`packages/core/src/snap.ts`, `packages/core/src/resize.ts`,
`packages/core/src/sketchSelection.ts`, `packages/core/src/rulers.ts`,
`apps/web/src/editor/press.ts`, `apps/web/src/editor/shortcuts.ts`,
`apps/web/src/drawings/usePlanMove.ts`, `apps/web/src/ui/rotateCursor.ts`,
`apps/web/src/editor/useEditor.ts`, `apps/web/src/drawings/packageHistory.ts`.
