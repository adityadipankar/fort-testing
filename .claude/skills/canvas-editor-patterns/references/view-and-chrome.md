# View, grid, panels and pointers

## Zoom and pan

- Wheel or two fingers pans. Cmd or Ctrl with the wheel, or a pinch, zooms at the pointer:
  the point under it stays still.
- Listen to the wheel with `passive: false`, or the whole page zooms.
- Pan with the hand tool, Space, or the middle button.
- When the canvas changes size or place, for example when a panel hides, shift the view by the
  same amount before the next paint. The drawing then doesn't move.
- Remember the view for each file, on this device.

## Dot grid

- Very faint: seen when looked for. A color token of its own, not one shared with lines.
- Steps of 1, 2.5 and 5 with their tens. Choose the finest whose dots are at least 16 px apart.
- A switch in the bottom toolbar, remembered.
- On screen only. Never in prints or exports.
- Ruler labels at least 72 px apart.

## Panels

- Left for pages and layers, right for what is selected. Both can be resized within limits
  (about 240 to 500 px), with a double-click to reset, and the width is remembered.
- Never let them squeeze the canvas below a usable width.
- With nothing selected, the right panel shows the file's own settings.
- With several things selected, show shared values, and "Mixed" where they differ.
- Header, zoom and tools sit in the same place in every editor.

## Pointers

- Resize pointers turn with the item, so they always point along the pull.
- Drawing tools have their own pointer, with its hot spot at the tip.
- During a drag, set the pointer on whatever has captured it, or it flickers.
- Draw custom pointers dark with a light edge, so they show on any background.

## Look

- Hover: a thin outline. Selected: the same color, with handles. Locked: no handles.
- Strokes from 1 to 3 px at every zoom.
- Tell kinds of thing apart by more than color: a tint, a name tag or a pattern as well.
- A label keeps its size on screen, or hides when it can't be read.
- Aids such as guides, handles and hints never reach the export. Test that they don't.
