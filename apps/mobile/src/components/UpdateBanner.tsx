import { watchForUpdates } from "@signal/client";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../lib/ThemeContext";
import { colors, radius, sans, shadow, size, space, themed, type, weight } from "../theme";
import { Icon } from "./Icon";

/** The web build this page is running (set by the Vercel build; unset in dev and in the native apps). */
const RUNNING = process.env.EXPO_PUBLIC_APP_VERSION;

/**
 * Web only: when a newer Rigg Survey build is deployed while the page is open,
 * a dark chip offers a refresh. Changes are kept on the device until synced,
 * so reloading loses nothing. The native apps update through the app stores.
 */
export function UpdateBanner() {
  useTheme();
  const insets = useSafeAreaInsets();
  const [available, setAvailable] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  useEffect(() => (Platform.OS === "web" ? watchForUpdates(RUNNING, setAvailable) : undefined), []);
  if (Platform.OS !== "web" || !available || available === dismissed) return null;
  return (
    <View style={[st.wrap, { bottom: insets.bottom + 16 }]} pointerEvents="box-none">
      <View style={st.chip} accessibilityRole="alert">
        <Text style={st.text}>A new version is available.</Text>
        <Pressable onPress={() => window.location.reload()} style={st.refresh} accessibilityRole="button">
          <Text style={st.refreshText}>Refresh</Text>
        </Pressable>
        <Pressable onPress={() => setDismissed(available)} style={st.close} accessibilityLabel="Not now" accessibilityRole="button">
          <Icon name="close" size={14} color={colors.onBrand} />
        </Pressable>
      </View>
    </View>
  );
}

const st = themed(() =>
  StyleSheet.create({
    wrap: { position: "absolute", left: space[5], right: space[5], alignItems: "center", zIndex: 100 },
    chip: { flexDirection: "row", alignItems: "center", gap: space[3], paddingLeft: space[4], paddingRight: space[3], height: size["control-xl"], borderRadius: radius.lg, backgroundColor: colors.dark, ...shadow },
    text: { fontFamily: sans, fontSize: type.footnote, color: colors.onBrand },
    refresh: { paddingHorizontal: space[4], height: size["m-icon-btn"], justifyContent: "center", borderRadius: radius.md, backgroundColor: colors.brand },
    refreshText: { fontFamily: sans, fontSize: type.footnote, fontWeight: weight.semibold, color: colors.onBrand },
    close: { width: size["m-icon-btn"], height: size["m-icon-btn"], alignItems: "center", justifyContent: "center" },
  }),
);
