import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useStore } from "../lib/StoreContext";
import { colors, size, space, themed, type, weight } from "../theme";
import { SyncBadge } from "./SyncBadge";

/** The top of each tab: sync status, the tab's title and any sync message. */
export function TabHeader({ title }: { title: string }) {
  const insets = useSafeAreaInsets();
  const message = useStore((s) => s.sync.message);
  return (
    <View style={{ paddingTop: insets.top + space[3] }}>
      <View style={st.topRow}>
        <SyncBadge />
      </View>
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
