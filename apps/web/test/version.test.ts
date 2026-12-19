import { VERSION_POLL_MS, watchForUpdates } from "@signal/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The "new version, refresh" banner's watcher: it has to notice a deploy soon, also in a tab that stays open in an editor. */
describe("watchForUpdates", () => {
  let deployed = "v1";
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ version: deployed }), { status: 200 })));
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("checks as soon as the page opens", async () => {
    deployed = "v2";
    const seen: string[] = [];
    const stop = watchForUpdates("v1", (v) => seen.push(v));
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual(["v2"]);
    stop();
  });

  it("notices a deploy within a minute while the tab stays open", async () => {
    deployed = "v1";
    const seen: string[] = [];
    const stop = watchForUpdates("v1", (v) => seen.push(v));
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual([]);
    deployed = "v2";
    await vi.advanceTimersByTimeAsync(VERSION_POLL_MS);
    expect(VERSION_POLL_MS).toBeLessThanOrEqual(60_000);
    expect(seen).toEqual(["v2"]);
    stop();
  });

  it("does nothing in local dev, where there is no running version", async () => {
    const stop = watchForUpdates(undefined, () => {});
    await vi.advanceTimersByTimeAsync(VERSION_POLL_MS);
    expect(fetch).not.toHaveBeenCalled();
    stop();
  });
});
