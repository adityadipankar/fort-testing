import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useStore } from "../lib/StoreContext";
import { colors, size, space, themed, type, weight } from "../theme";
import { SyncBadge, SyncStatusButton, useSyncStatus } from "./SyncBadge";

/**
 * The top of each tab: the title, with a sync warning above it only when work
 * is not on the server yet (offline, waiting, or failed). Synced says nothing.
 * `action` sits at the right end of the title (Sketches: New sketch). With
 * `syncInTitle` (Account) the sync status sits there instead, and the
 * warning above the title is left out.
 */
export function TabHeader({ title, action, syncInTitle = false }: { title: string; action?: ReactNode; syncInTitle?: boolean }) {
  const insets = useSafeAreaInsets();
  const message = useStore((s) => s.sync.message);
  const { attention } = useSyncStatus();
  return (
    <View style={{ paddingTop: insets.top + space[5] }}>
      {attention && !syncInTitle && (
        <View style={st.topRow}>
          <SyncBadge quiet />
        </View>
      )}
      <View style={st.titleRow}>
        <Text style={st.title} numberOfLines={1}>
          {title}
        </Text>
        {action}
        {syncInTitle && <SyncStatusButton />}
      </View>
      {message ? <Text style={st.message}>{message}</Text> : null}
    </View>
  );
}

const st = themed(() => StyleSheet.create({
  topRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: space[5], height: size["control-xl"] },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space[4], paddingHorizontal: space[5], minHeight: size["control-xl"], marginBottom: space[4] },
  title: { flex: 1, fontSize: type.display, fontWeight: weight.bold, color: colors.text },
  message: { color: colors.warning, paddingHorizontal: space[5], marginBottom: space[3] },
}));
