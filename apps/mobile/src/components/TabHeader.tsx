import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useStore } from "../lib/StoreContext";
import { colors, size, space, themed, type, weight } from "../theme";
import { SyncBadge, useSyncStatus } from "./SyncBadge";

/**
 * The top of each tab: the title, with a sync warning above it only when work
 * is not on the server yet (offline, waiting, or failed). Synced says nothing.
 */
export function TabHeader({ title }: { title: string }) {
  const insets = useSafeAreaInsets();
  const message = useStore((s) => s.sync.message);
  const { attention } = useSyncStatus();
  return (
    <View style={{ paddingTop: insets.top + space[5] }}>
      {attention && (
        <View style={st.topRow}>
          <SyncBadge quiet />
        </View>
      )}
      <Text style={st.title}>{title}</Text>
      {message ? <Text style={st.message}>{message}</Text> : null}
    </View>
  );
}

const st = themed(() => StyleSheet.create({
  topRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: space[5], height: size["control-xl"] },
  title: { fontSize: type.display, fontWeight: weight.bold, color: colors.text, paddingHorizontal: space[5], marginBottom: space[4] },
  message: { color: colors.warning, paddingHorizontal: space[5], marginBottom: space[3] },
}));
