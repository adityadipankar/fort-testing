# Interactions

## Selecting

- Click selects, Shift-click adds or takes away, Esc deselects, a click on empty canvas
  deselects.
- With the select tool a drag on empty canvas draws a selection box. It never pans.
  So does a drag on something that can't move, such as a locked item.
- **A box picks what it touches.** The exception is a container, such as an area or
  frame: pick it only when it is wholly inside, or every box drawn within it would take it.
- When a container is picked, its contents come along. Don't list them again, or they
  move twice.
- Locked items are left out of boxes and Select all. A click on one still selects it, so
  it can be unlocked.
- A floating toolbar sits just above the selection, and below it when there is no room.

## Snapping

- Compare the left, middle and right of the moving box, and its top, middle and bottom,
  with the same lines of the others. Take the smallest shift within about 6 px on screen.
- Draw a guide for each line now shared, long enough to reach everything on it.
- Leave out the moving items themselves and what they carry.
- Cmd or Ctrl held turns snapping off for as long as it is held.
- On hardware that has it, one light tap for each **new** line, not for every frame.
- Doors and other items that belong on a wall use a longer reach (about 32 px).

## Keys

| Key | While dragging or resizing |
| --- | --- |
| Shift | Move along one axis. Resize in proportion. Lines at 45°. Turn in 15° steps. |
| Alt | Resize from the middle. Drag a copy. |
| Cmd or Ctrl | No snapping |
| Esc | Call off this drag, and nothing else |
| Space | Pan |

| Key | Otherwise |
| --- | --- |
| Cmd+D | Duplicate. Again repeats the same offset. |
| Cmd+G, Cmd+Shift+G | Group, ungroup |
| Cmd+Z, Cmd+Shift+Z | Undo, redo |
| Arrows, with Shift | Nudge, nudge by 10 |
| Shift+1, Shift+2, Shift+0 | Fit all, fit selection, 100% |
| Cmd+\ | Hide the panels |
| ? | Show all shortcuts |

- Modifiers work the moment they are pressed or let go. Keep the last pointer position,
  and redraw from it on key down and key up.
- Esc takes back one thing at a time: the drag, then the tool, then the selection.
- On a Mac, the browser doesn't send a key-up for other keys while Cmd is held, so Space
  can seem stuck. Clear held keys when Cmd is released and when the window loses focus.
- Prevent the default for Alt during a drag, or Windows opens the browser's menu.
- Ignore shortcuts while someone types in a field.
- The shortcut list is data that the help panel reads. Keep it in step with the handler.

## Resizing

- Edges first, then corners on top, so corners win where they overlap.
- A box never flips over. It stops at its smallest size, or at what it has to hold.
- The other axis stays exactly as it was when an edge is pulled.
- A turned item is resized along its own axes, and the opposite corner stays still.

## Rotating

- The pointer changes to a bent arrow **just outside a corner**. The arrow turns with the
  corner, and with the item during the drag.
- Turn about the middle. Keep the angle between the pointer and the item as it was when
  taken, so it doesn't jump.
- Whole degrees, and 15° with Shift. Show the angle while turning, and a field for it in
  the panel. Offer "Back to 0°" only when it is turned.
- What belongs to the item turns with it. Text on it stays readable.
- Keep the angle as its own value. Don't turn the stored points, or repeated turns add up
  rounding errors, and crop and scale stop making sense.

## Drawing and typed sizes

- While drawing, show the length and angle live, and let people type a number: it fixes
  that value, while the pointer sets the rest.
- Accept units in the field (`3.2 m`, `10' 6"`). Changing the unit of a typed length keeps
  the number, since the person is correcting the unit.
- Clicking the first point again closes a shape. Enter finishes, Backspace takes the last
  point back.
