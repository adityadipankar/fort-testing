import { describe, expect, it } from "vitest";
import { createTapper, HAPTIC_MIN_GAP_MS, hapticKind, loadNativeHaptics } from "../src/haptic";

describe("trackpad haptics", () => {
  it("only plays the known taps, defaulting to alignment", () => {
    expect(hapticKind("levelChange")).toBe("levelChange");
    expect(hapticKind("rm -rf")).toBe("alignment");
    expect(hapticKind(undefined)).toBe("alignment");
  });
  it("drops taps that come too close together", () => {
    let t = 0;
    const played: string[] = [];
    const tap = createTapper((k) => played.push(k), () => t);
    expect(tap("alignment")).toBe(true);
    t += HAPTIC_MIN_GAP_MS - 1;
    expect(tap("alignment")).toBe(false);
    t += 1;
    expect(tap("generic")).toBe(true);
    expect(played).toEqual(["alignment", "generic"]);
  });
  it("does nothing without the native module", () => {
    expect(createTapper(null)("alignment")).toBe(false);
    expect(loadNativeHaptics("/nowhere", "linux")).toBeNull();
    expect(loadNativeHaptics("/nowhere", "darwin")).toBeNull();
  });
});
