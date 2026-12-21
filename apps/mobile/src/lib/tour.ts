import { useSyncExternalStore } from "react";

/** Where the app remembers that this install has seen the first-launch tour. */
export const TOUR_KEY = "tour.seen";

/** The part of AsyncStorage the tour needs, so tests can pass a map. */
export type TourStorage = { getItem: (k: string) => Promise<string | null>; setItem: (k: string, v: string) => Promise<void> };

/**
 * Whether to open the tour once the app has loaded: only on the first launch
 * after install. Someone already signed in (an existing install that just got
 * this update) never sees it uninvited; they can replay it from Account.
 */
export function shouldShowTour({ seen, signedIn }: { seen: boolean; signedIn: boolean }) {
  return !seen && !signedIn;
}

let open = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Opens the tour over whatever is on screen (first launch, or Replay tour in Account). */
export function showTour() {
  if (open) return;
  open = true;
  emit();
}

/** Closes the tour and remembers it was seen, so it doesn't open on its own again. */
export function closeTour(storage: TourStorage) {
  open = false;
  emit();
  void storage.setItem(TOUR_KEY, "1").catch(() => {});
}

/** Whether the tour is open now. */
export function useTourOpen() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => open,
    () => open,
  );
}

/**
 * Decides on launch: reads the flag, and opens the tour if this is the first
 * launch, or marks it seen for an existing signed-in install.
 */
export async function startTour(storage: TourStorage, signedIn: boolean) {
  const seen = (await storage.getItem(TOUR_KEY).catch(() => null)) === "1";
  if (shouldShowTour({ seen, signedIn })) showTour();
  else if (!seen) await storage.setItem(TOUR_KEY, "1").catch(() => {});
}
