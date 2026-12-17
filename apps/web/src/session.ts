import type { Session } from "@signal/client";
import { useSyncExternalStore } from "react";

/** The signed-in session: undefined while checking, null when signed out. */
let current: Session | null | undefined;
const listeners = new Set<() => void>();

export function setSession(s: Session | null) {
  current = s;
  listeners.forEach((l) => l());
}

export function getSession() {
  return current;
}

export function useSession(): Session | null | undefined {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
