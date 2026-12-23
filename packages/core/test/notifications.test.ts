import { describe, expect, it } from "vitest";
import { loudestSound, soundFor, commentAudience, keptMentions, newComments, wantsDesktop, wantsEmail, DEFAULT_NOTIFICATION_PREFS, type Comment } from "../src";

const c = (id: string, authorId: string, extra: Partial<Comment> = {}): Comment => ({
  id,
  authorId,
  author: authorId,
  text: "hi",
  createdAt: "2026-12-21T00:00:00Z",
  resolved: false,
  target: { kind: "canvas", position: { x: 0, y: 0 } },
  ...extra,
});

describe("comment notifications", () => {
  it("ranks mention over reply over comment, and skips the author", () => {
    const root = c("r", "ann");
    const reply = c("x", "bob", { parentId: "r", mentions: ["cy"] });
    const who = commentAudience(reply, [root, reply], ["ann", "bob", "cy", "dee"]);
    expect(Object.fromEntries(who)).toEqual({ cy: "mention", ann: "reply", dee: "comment" });
  });

  it("finds new comments by id and keeps only mentions still in the text", () => {
    expect(newComments([c("a", "x")], [c("a", "x"), c("b", "y")]).map((x) => x.id)).toEqual(["b"]);
    expect(keptMentions("hey @Bo Li", [{ id: "1", name: "Bo Li" }, { id: "2", name: "Cy" }])).toEqual(["1"]);
  });

  it("applies the settings", () => {
    const p = { ...DEFAULT_NOTIFICATION_PREFS, emailComments: "mentions" as const, emailRequests: "mine" as const };
    expect([wantsEmail(p, "comment"), wantsEmail(p, "reply"), wantsEmail(p, "shared"), wantsEmail(p, "seat_request")]).toEqual([false, true, false, true]);
    expect(wantsEmail({ ...p, email: false }, "mention")).toBe(false);
    expect(wantsDesktop({ ...p, desktopComments: "none" }, "mention")).toBe(false);
    expect(wantsDesktop({ ...p, desktopComments: "none" }, "seat_request")).toBe(true);
  });
});

describe("notification sounds", () => {
  it("has one for messages, one for requests and one for a client's yes, and plays only the most important", () => {
    expect((["mention", "reply", "comment", "shared", "seat_request", "client_changes", "client_approved", "proposal_accepted"] as const).map(soundFor)).toEqual(["message", "message", "message", "request", "request", "request", "approved", "approved"]);
    expect(loudestSound(["comment", "client_approved", "shared"])).toBe("approved");
    expect(loudestSound(["comment", "shared"])).toBe("request");
    expect(loudestSound([])).toBeNull();
  });
});

describe("phone pushes", () => {
  it("follow the push switch and comment level; invites, requests and client answers come through while push is on", async () => {
    const { wantsPush, pushText, DEFAULT_NOTIFICATION_PREFS: d } = await import("../src/notifications");
    expect(wantsPush(d, "mention")).toBe(true);
    expect(wantsPush(d, "comment")).toBe(false);
    expect(wantsPush({ ...d, pushComments: "all" }, "comment")).toBe(true);
    expect(wantsPush({ ...d, pushComments: "none" }, "reply")).toBe(false);
    expect(wantsPush({ ...d, pushComments: "none" }, "client_approved")).toBe(true);
    expect(wantsPush({ ...d, push: false }, "seat_request")).toBe(false);
    expect(pushText({ reason: "client_changes", actorName: "Dana", title: "Lobby flowmap", body: "Move the TV" })).toEqual({ title: "Dana asked for changes to Lobby flowmap", body: "Move the TV" });
  });
});
