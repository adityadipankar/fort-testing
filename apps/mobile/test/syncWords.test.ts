import { describe, expect, it } from "vitest";
import { CHECKING_LINES, NOTHING_NEW_LINES, describeSync, pickChecking, pickNothingNew } from "../src/lib/labels";

/** The Account card says in a few words whether work is synced to RiggStudio. */
describe("describeSync", () => {
  const recent = new Date(Date.now() - 2 * 60_000).toISOString();
  it("says everything is synced, and offers no button, when all is synced", () => {
    const d = describeSync({ state: "idle", pending: 0, lastSyncedAt: recent });
    expect(d.title).toBe("Synced");
    expect(d.detail).toBe("2 min ago");
    expect(d.action).toBe(false);
  });
  it("says changes are only on this phone while offline, and offers to try", () => {
    const d = describeSync({ state: "offline", pending: 3, lastSyncedAt: recent });
    expect(d.title).toBe("3 changes to sync");
    expect(d.detail).toBe("Syncs when you're online");
    expect(d.action).toBe(true);
  });
  it("says when a sync failed", () => {
    const d = describeSync({ state: "error", pending: 1, lastSyncedAt: recent });
    expect(d.title).toBe("Couldn't sync 1 change");
    expect(d.detail).toBe("Tap to try again");
    expect(d.pill).toBe("Sync failed");
  });
});


describe("friendly sync lines", () => {
  it("never repeats the checking line just shown", () => {
    for (const prev of CHECKING_LINES) for (const r of [0, 0.5, 0.999]) expect(pickChecking(prev, () => r)).not.toBe(prev);
  });
  it("says nothing new with an emoji", () => {
    for (const r of [0, 0.5, 0.999]) expect(NOTHING_NEW_LINES).toContain(pickNothingNew(() => r));
    expect(NOTHING_NEW_LINES.every((l) => /\p{Extended_Pictographic}/u.test(l))).toBe(true);
  });
});
