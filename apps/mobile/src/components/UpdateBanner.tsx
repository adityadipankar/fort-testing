import { watchForUpdates } from "@signal/client";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../lib/ThemeContext";
import { colors, radius, shadow, themed } from "../theme";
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
    wrap: { position: "absolute", left: 16, right: 16, alignItems: "center", zIndex: 100 },
    chip: { flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 14, paddingRight: 6, height: 44, borderRadius: radius.m, backgroundColor: colors.dark, ...shadow },
    text: { fontSize: 13, color: colors.onBrand },
    refresh: { paddingHorizontal: 10, height: 30, justifyContent: "center", borderRadius: radius.s, backgroundColor: colors.brand },
    refreshText: { fontSize: 13, fontWeight: "600", color: colors.onBrand },
    close: { width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  }),
);
