import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import * as SecureStore from "expo-secure-store";
import { AppState, Platform } from "react-native";
import { mediaFiles } from "./media";
import { createStore, type State, type Store } from "./store";

/** Release builds talk to production; dev builds to a local API unless EXPO_PUBLIC_API_URL says otherwise. */
const DEFAULT_API_URL = process.env.EXPO_PUBLIC_API_URL ?? (__DEV__ ? "http://localhost:8787" : "https://app.rigg.design/api");

/** The session token goes in the iOS Keychain / Android Keystore; the web build has no keychain. */
const secrets =
  Platform.OS === "web"
    ? AsyncStorage
    : {
        getItem: (k: string) => SecureStore.getItemAsync(k),
        setItem: (k: string, v: string) => SecureStore.setItemAsync(k, v),
        removeItem: (k: string) => SecureStore.deleteItemAsync(k),
      };

const StoreContext = createContext<Store | null>(null);

/** How soon after an edit it syncs, and the waits between retries after failed syncs. */
const CHANGE_SYNC_MS = 2000;
const RETRY_MS = [5000, 15000, 30000, 60000];

/** Client-side ids, so records can be created offline. */
export const newId = (prefix = "id") => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 20)}`;

export function StoreProvider({ children }: { children: ReactNode }) {
  const store = useMemo(() => createStore(AsyncStorage, { apiUrl: DEFAULT_API_URL, userName: "" }, undefined, secrets, !__DEV__, mediaFiles), []);
  useEffect(() => {
    let cancelled = false;
    void store.load().then(() => {
      if (!cancelled) void store.sync();
    });
    const sub = AppState.addEventListener("change", (s) => s === "active" && void store.sync());
    // Quiet background sync (Aditya, 2026-12-21): a moment after each change, and after a failure
    // again with growing waits, so nobody has to press Sync unless it keeps failing.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      const { sync, auth } = store.getState();
      if (timer || !auth || sync.state === "syncing") return;
      const failed = sync.state === "error" || sync.state === "offline";
      if (!failed && store.pendingCount() === 0) return;
      const wait = failed ? RETRY_MS[Math.min((sync.failures ?? 1) - 1, RETRY_MS.length - 1)]! : CHANGE_SYNC_MS;
      timer = setTimeout(() => {
        timer = null;
        if (AppState.currentState === "active") void store.sync();
      }, wait);
    };
    const unsub = store.subscribe(schedule);
    return () => {
      cancelled = true;
      sub.remove();
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, [store]);
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStoreApi(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("StoreProvider missing");
  return store;
}

/** Subscribe to a slice of the store. Keep selectors returning stable references. */
export function useStore<T>(selector: (s: State) => T): T {
  const store = useStoreApi();
  return useSyncExternalStore(store.subscribe, () => selector(store.getState()), () => selector(store.getState()));
}
