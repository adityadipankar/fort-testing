import { describe, expect, it } from "vitest";
import { RoomDesign, emptyDesign } from "@signal/core";
import { addStep, redoStep, replay, startHistory, undoStep, withSynced } from "../src/lib/sketchHistory";
import { addAnnotation, deleteAnnotation, updateAnnotation } from "../src/lib/surveyOps";

const note = (d: RoomDesign, id: string, text = id) => addAnnotation(d, { id, kind: "text", position: { x: 0, y: 0 }, text });
const texts = (d: RoomDesign) => Object.fromEntries(d.sketch.annotations.map((a) => [a.id, a.text]));
/** As the server hands a survey back: a new object with its keys in another order. */
const fromServer = (d: RoomDesign): RoomDesign => {
  const flip = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(flip) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, flip(x)])) : v;
  return flip(JSON.parse(JSON.stringify(d))) as RoomDesign;
};

describe("sketch history with synced changes", () => {
  const start = note(emptyDesign(), "first");
  const mine = note(start, "mine");
  const edited = addStep(startHistory(start), start, mine);

  it("undoes and redoes only my edit, keeping a teammate's", () => {
    const synced = withSynced(edited, fromServer(note(mine, "theirs")));
    const undone = undoStep(synced);
    expect(texts(undone.present)).toEqual({ first: "first", theirs: "theirs" });
    expect(texts(redoStep(undone).present)).toEqual({ first: "first", mine: "mine", theirs: "theirs" });
  });

  it("undoes my edit after it was only saved", () => {
    expect(texts(undoStep(withSynced(edited, fromServer(mine))).present)).toEqual({ first: "first" });
  });

  it("puts an edit made on an older drawing on top of the synced one", () => {
    const theirs = fromServer(updateAnnotation(note(mine, "theirs"), "first", { text: "changed" }));
    expect(texts(replay(mine, deleteAnnotation(mine, "mine"), theirs))).toEqual({ first: "changed", theirs: "theirs" });
  });

  it("does nothing when there is nothing to undo or redo", () => {
    const h = startHistory(start);
    expect(undoStep(h)).toBe(h);
    expect(redoStep(h)).toBe(h);
    expect(addStep(h, start, start)).toBe(h);
  });
});
