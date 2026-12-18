import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Appearance, Platform, useColorScheme } from "react-native";
import { applyScheme, type Scheme } from "../theme";

/** What the person picked in Settings: follow the phone, or always light or dark. */
export type Preference = "system" | Scheme;

const KEY = "appearance";

type ThemeValue = { scheme: Scheme; preference: Preference; setPreference: (p: Preference) => void };
const ThemeContext = createContext<ThemeValue>({ scheme: "light", preference: "system", setPreference: () => {} });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPref] = useState<Preference>("system");
  const system = useColorScheme();
  const scheme: Scheme = preference === "system" ? (system === "dark" ? "dark" : "light") : preference;
  // Swap the shared colours before any child renders with them.
  applyScheme(scheme);

  useEffect(() => {
    void AsyncStorage.getItem(KEY).then((v) => {
      if (v === "light" || v === "dark") {
        setPref(v);
        overrideNative(v);
      }
    });
  }, []);

  const setPreference = (p: Preference) => {
    setPref(p);
    void AsyncStorage.setItem(KEY, p);
    overrideNative(p);
  };

  return <ThemeContext.Provider value={{ scheme, preference, setPreference }}>{children}</ThemeContext.Provider>;
}

/** Native alerts, the keyboard and pickers follow the app's choice too. */
function overrideNative(p: Preference) {
  if (Platform.OS !== "web") Appearance.setColorScheme?.(p === "system" ? "unspecified" : p);
}

/**
 * The current scheme. Every screen calls this so it re-renders, with the new
 * `colors` and `themed` styles, when the scheme changes.
 */
export const useTheme = () => useContext(ThemeContext);
