import type { Session } from "@signal/client";
import { useSyncExternalStore } from "react";

/** The signed-in session: undefined while checking, null when signed out. */
let current: Session | null | undefined;
const listeners = new Set<() => void>();

/** Caches of team data register here, and are emptied when the account or team changes. */
const resets = new Set<() => void>();
export function onAccountChange(reset: () => void) {
  resets.add(reset);
}

export function setSession(s: Session | null) {
  const who = (x: Session | null | undefined) => (x ? `${x.user.id}/${x.team.id}` : "");
  if (current !== undefined && who(current) !== who(s)) resets.forEach((r) => r());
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
