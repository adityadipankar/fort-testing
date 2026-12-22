import { describe, expect, it } from "vitest";
import {
  addComment,
  commentThreads,
  deleteComment,
  editComment,
  isPin,
  moveCommentPin,
  disconnect,
  isAttached,
  pinAttached,
  removeArea,
  removeObject,
  replyToThread,
  sampleDesign,
  setThreadResolved,
  RoomDesign,
  type Comment,
} from "../src";

const at = (n: number) => `2026-12-18T09:0${n}:00.000Z`;
const pin = { kind: "canvas" as const, pinned: true, position: { x: 40, y: 60 } };

function thread(): Comment[] {
  let cs = addComment([], pin, { id: "c1", author: "Ana", authorId: "u1", text: "Is this the right TV?", createdAt: at(1) });
  cs = replyToThread(cs, "c1", { id: "c2", author: "Ben", authorId: "u2", text: "Yes, 75 inch", createdAt: at(2) });
  return cs;
}

describe("comment threads", () => {
  it("keeps replies as their own records under the first comment", () => {
    const cs = replyToThread(thread(), "c2", { id: "c3", author: "Ana", text: "Thanks", createdAt: at(3) });
    expect(cs).toHaveLength(3);
    expect(cs[2]).toMatchObject({ parentId: "c1", target: pin });
    const [t] = commentThreads(cs);
    expect(t!.root.id).toBe("c1");
    expect(t!.replies.map((r) => r.id)).toEqual(["c2", "c3"]);
    expect(isPin(t!.root)).toBe(true);
  });

  it("parses with the design schema", () => {
    const d = RoomDesign.parse({ ...sampleDesign(), comments: thread() });
    expect(d.comments[1]!.parentId).toBe("c1");
  });

  it("resolves, edits and deletes", () => {
    let cs = setThreadResolved(thread(), "c1", true, "Ben", at(4));
    expect(cs[0]).toMatchObject({ resolved: true, resolvedBy: "Ben" });
    cs = setThreadResolved(cs, "c1", false);
    expect(cs[0]!.resolved).toBe(false);
    expect(cs[0]!.resolvedBy).toBeUndefined();
    cs = editComment(cs, "c2", " Yes, 85 inch ", at(5));
    expect(cs[1]).toMatchObject({ text: "Yes, 85 inch", editedAt: at(5) });
    expect(deleteComment(cs, "c2")).toHaveLength(1);
    expect(deleteComment(cs, "c1")).toHaveLength(0);
  });

  it("moves a pin with its replies", () => {
    const cs = moveCommentPin(thread(), "c1", { x: 5, y: 6 }, "ar_1");
    for (const c of cs) expect(c.target).toEqual({ kind: "canvas", pinned: true, position: { x: 5, y: 6 }, areaId: "ar_1" });
  });

  it("keeps pins in place when their area is removed", () => {
    const d = sampleDesign();
    const area = d.areas[0]!;
    const withPin: RoomDesign = {
      ...d,
      layout: { ...d.layout, [area.id]: { x: 100, y: 200 } },
      comments: addComment([], { kind: "canvas", pinned: true, position: { x: 10, y: 20 }, areaId: area.id }, { id: "c1", author: "Ana", text: "Here", createdAt: at(1) }),
    };
    const after = removeArea(withPin, area.id);
    expect(after.comments[0]!.target).toEqual({ kind: "canvas", pinned: true, position: { x: 110, y: 220 } });
  });

  it("turns comments attached to a device into pins, replies and all", () => {
    let cs = addComment(thread(), { kind: "object", objectId: "ob_ap01" }, { id: "c5", author: "Ana", text: "Which model?", createdAt: at(5) });
    cs = replyToThread(cs, "c5", { id: "c6", author: "Ben", text: "Asking IT", createdAt: at(6) });
    const spot = { kind: "canvas" as const, pinned: true, position: { x: 300, y: 80 }, areaId: "ar_north" };
    const after = pinAttached(cs, new Map([["c5", spot], ["c1", spot]]));
    expect(after.filter((c) => isAttached(c))).toEqual([]);
    expect(after.slice(2)).toEqual(cs.slice(2).map((c) => ({ ...c, target: spot })));
    // Pins already on the map stay put, and there is nothing left to change.
    expect(after.slice(0, 2)).toEqual(thread());
    expect(pinAttached(after, new Map([["c5", spot]]))).toBe(after);
  });

  it("keeps a comment when the thing it was attached to is deleted", () => {
    const d = sampleDesign();
    const cable = d.connections[0]!;
    const by = { author: "Ana", createdAt: at(1) };
    let cs = addComment([], { kind: "object", objectId: "ob_ap01" }, { id: "o", text: "Device", ...by });
    cs = addComment(cs, { kind: "connection", connectionId: cable.id }, { id: "w", text: "Cable", ...by });
    cs = addComment(cs, { kind: "area", areaId: "ar_north" }, { id: "a", text: "Area", ...by });
    const after = removeArea(disconnect(removeObject({ ...d, comments: cs }, "ob_ap01"), cable.id), "ar_north");
    expect(after.comments.map((c) => [c.id, c.target])).toEqual(["o", "w", "a"].map((id) => [id, { kind: "canvas", position: { x: 0, y: 0 } }]));
  });
});
