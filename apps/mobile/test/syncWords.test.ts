import { describe, expect, it } from "vitest";
import { describeSync } from "../src/lib/labels";

/** The Account card answers "what does synced mean?": backed up to RiggStudio, or only on this phone. */
describe("describeSync", () => {
  const recent = new Date(Date.now() - 2 * 60_000).toISOString();
  it("says everything is backed up, and offers no button, when all is synced", () => {
    const d = describeSync({ state: "idle", pending: 0, lastSyncedAt: recent });
    expect(d.title).toBe("Everything's backed up");
    expect(d.detail).toBe("Your sketches are saved to RiggStudio, so your team can see them · Backed up 2 min ago");
    expect(d.action).toBe(false);
  });
  it("says changes are only on this phone while offline, and offers to try", () => {
    const d = describeSync({ state: "offline", pending: 3, lastSyncedAt: recent });
    expect(d.title).toBe("3 changes on this phone only");
    expect(d.detail).toBe("They'll upload when you're back online");
    expect(d.action).toBe(true);
  });
  it("reassures after a failed backup", () => {
    const d = describeSync({ state: "error", pending: 1, lastSyncedAt: recent });
    expect(d.title).toBe("Couldn't back up 1 change");
    expect(d.detail).toBe("They're safe on this phone. Tap to try again.");
    expect(d.pill).toBe("Backup failed");
  });
});
