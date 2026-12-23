import { readFileSync } from "node:fs";
import { NOTIFICATION_SOUNDS, soundFile } from "@signal/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { claimSound } from "../src/ui/sounds";

describe("notification sounds", () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  });

  it("gives a notification's sound to the first tab only", async () => {
    expect(await claimSound(["a", "b"])).toBe(true);
    expect(await claimSound(["b", "a"])).toBe(false);
    expect(await claimSound(["a", "c"])).toBe(true);
  });

  it("are the same files on the web and in Rigg Survey, and in the phone builds", () => {
    const at = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url));
    const app = at("mobile/app.json").toString();
    for (const s of NOTIFICATION_SOUNDS) {
      expect(at(`web/src/assets/sounds/${soundFile(s)}`).equals(at(`mobile/assets/sounds/${soundFile(s)}`))).toBe(true);
      expect(app).toContain(`./assets/sounds/${soundFile(s)}`);
    }
  });
});
