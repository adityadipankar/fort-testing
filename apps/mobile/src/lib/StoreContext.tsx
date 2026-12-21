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
    return () => {
      cancelled = true;
      sub.remove();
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
