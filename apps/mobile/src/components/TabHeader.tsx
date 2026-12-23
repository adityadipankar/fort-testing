import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useStore } from "../lib/StoreContext";
import { colors, column, sans, size, space, themed, type, weight } from "../theme";
import { SyncBar, SyncStatusButton } from "./SyncBadge";

/**
 * The top of each tab: a full-width "Not synced · Sync" bar only while work
 * is not on the server yet (or a sync failed), then the title. Synced says
 * nothing. `action` sits at the right end of the title (Sketches: New sketch).
 * With `syncInTitle` (Account) the full sync status sits there instead, in the same column as the settings under it.
 */
export function TabHeader({ title, action, syncInTitle = false }: { title: string; action?: ReactNode; syncInTitle?: boolean }) {
  const insets = useSafeAreaInsets();
  const message = useStore((s) => s.sync.message);
  return (
    <View style={{ paddingTop: insets.top }}>
      {!syncInTitle && <SyncBar />}
      <View style={{ height: space[5] }} />
      <View style={[st.titleRow, syncInTitle && column]}>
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
  titleRow: { flexDirection: "row", alignItems: "center", gap: space[4], paddingHorizontal: space[5], minHeight: size["control-xl"], marginBottom: space[4] },
  title: { flex: 1, fontFamily: sans, fontSize: type.display, fontWeight: weight.bold, color: colors.text },
  message: { color: colors.warning, paddingHorizontal: space[5], marginBottom: space[3] },
}));
