# Undo, saving and live editing

## Undo that respects other people

Don't restore old copies of the whole document. That wipes out what others did since.

- Keep each step as `{ before, after }`.
- To undo, take the change from `after` to `before` and **replay it onto the document as it
  is now**, with a three-way merge by item id. If nobody else changed anything, it is
  simply `before`.
- Redo is the same the other way round.
- Join changes that belong together, such as a slider or typing a name, by a tag and a short
  time (one second). Never join across someone else's edit.
- Something that changes two places at once is one step.
- Comments, view settings and record-keeping stay outside undo.
- After undoing, show the page or item that changed.
- Keep about 100 steps.

## Saving

- Save by itself, a fraction of a second after the last change, and before the tab closes.
- Send the version you started from. If the server has a newer one, it answers `409` with it.
  Merge, then save again.
- Merge **by item id**, collection by collection:
  - changed on one side: that side
  - changed on both: the local one
  - added on either: kept
  - deleted on one side and untouched on the other: deleted
  - deleted on one side and edited on the other: the edit is kept
- Compare values without regard to key order. Databases may return keys in another order.
- Older apps drop fields they don't know. Let clients say what they understand, and let the
  server restore the rest.

## Several people at once

- One room for each file, over WebSocket. Send saved documents, pointers and selections.
- The socket goes straight to the API with a one-use ticket, if the web proxy can't carry it.
- When a teammate's save arrives during a drag or a save, hold it and merge afterwards.
- Show who is here, and their pointers. Remove them after a short silence.
- Reconnect by itself, and load the newest version first.
- Rooms kept in memory work on **one** server only. Write that down.

## Versions

Save a version by itself at sensible moments, and let people name one. Restoring puts the old
version on top as a new one, which undo can take back.
