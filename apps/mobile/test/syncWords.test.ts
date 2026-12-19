import { describe, expect, it } from "vitest";
import { describeSync } from "../src/lib/labels";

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
