import { describe, expect, it } from "vitest";
import { TOUR_KEY, shouldShowTour, startTour, type TourStorage } from "../src/lib/tour";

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
