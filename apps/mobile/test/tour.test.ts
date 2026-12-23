import { describe, expect, it } from "vitest";
import { FRAME_HELD, TOUR_KEY, frameFade, shouldShowTour, startTour, type TourStorage } from "../src/lib/tour";

const memory = (init: Record<string, string> = {}): TourStorage & { data: Record<string, string> } => {
  const data = { ...init };
  return { data, getItem: async (k) => data[k] ?? null, setItem: async (k, v) => void (data[k] = v) };
};

/** The tour opens by itself only on the first launch after install. */
describe("first-launch tour", () => {
  it("shows on a fresh install", () => expect(shouldShowTour({ seen: false, signedIn: false })).toBe(true));
  it("doesn't show again once seen", () => expect(shouldShowTour({ seen: true, signedIn: false })).toBe(false));
  it("doesn't show to someone already signed in (an existing install that updated)", () => expect(shouldShowTour({ seen: false, signedIn: true })).toBe(false));
  it("marks an existing signed-in install as seen, so it never opens uninvited", async () => {
    const s = memory();
    await startTour(s, true);
    expect(s.data[TOUR_KEY]).toBe("1");
  });
});

/** A card's screens cross-fade in order and start over without a blank moment. */
describe("tour screens", () => {
  const at = (i: number, n: number, t: number) => {
    const { inputRange: x, outputRange: y } = frameFade(i, n);
    if (t <= x[0]!) return y[0]!;
    for (let k = 1; k < x.length; k++) if (t <= x[k]!) return y[k - 1]! + ((y[k]! - y[k - 1]!) * (t - x[k - 1]!)) / (x[k]! - x[k - 1]!);
    return y.at(-1)!;
  };
  it.each([2, 3])("shows each of %i screens in turn", (n) => {
    for (let i = 1; i < n; i++) {
      const { inputRange } = frameFade(i, n);
      expect(inputRange).toEqual([...inputRange].sort((a, b) => a - b));
      expect(at(i, n, (i + 0.5) / n)).toBe(1);
      expect(at(i, n, (i - 0.5) / n)).toBe(0);
      expect(at(i, n, 1)).toBeCloseTo(0);
    }
  });
  it.each([2, 3])("holds the last of %i screens when it doesn't play", (n) => expect(at(n - 1, n, FRAME_HELD)).toBe(1));
});
