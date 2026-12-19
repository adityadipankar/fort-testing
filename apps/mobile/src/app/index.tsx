import { router } from "expo-router";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../components/Icon";
import { SyncBadge } from "../components/SyncBadge";
import { useStore, useStoreApi } from "../lib/StoreContext";
import { colors, line, radius, size, space, themed, type, weight } from "../theme";
import { useTheme } from "../lib/ThemeContext";

export default function ProjectsScreen() {
  useTheme(); // re-render with the new colours when the scheme changes
  const insets = useSafeAreaInsets();
  const store = useStoreApi();
  const projects = useStore((s) => s.projects);
  const loaded = useStore((s) => s.loaded);
  const syncing = useStore((s) => s.sync.state === "syncing");
  const message = useStore((s) => s.sync.message);

  return (
    <View style={[st.root, { paddingTop: insets.top + 8 }]}>
      <View style={st.topRow}>
        <SyncBadge />
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => router.push("/settings")} accessibilityLabel="Settings" style={st.iconBtn}>
          <Icon name="gear" size={22} color={colors.brand} />
        </Pressable>
      </View>
      <Text style={st.title}>Projects</Text>
      {message ? <Text style={st.message}>{message}</Text> : null}
      <FlatList
        data={projects}
        keyExtractor={(p) => p.id}
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void store.sync()} />}
        contentContainerStyle={{ paddingHorizontal: space[5], paddingBottom: insets.bottom + 24 }}
        ListEmptyComponent={
          loaded ? (
            <Text style={st.empty}>
              No projects yet. Create one in RiggStudio on the web (rigg.design), then pull down here to sync it.
            </Text>
          ) : undefined
        }
        renderItem={({ item }) => (
          <Pressable style={st.card} onPress={() => router.push(`/project/${item.id}`)}>
            <View style={{ flex: 1 }}>
              <Text style={st.cardTitle}>{item.name}</Text>
              <Text style={st.cardSub}>{[item.client, item.site].filter(Boolean).join(" · ")}</Text>
            </View>
            <Icon name="chevron" size={16} color={colors.textFaint} />
          </Pressable>
        )}
      />
    </View>
  );
}

const st = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  topRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: space[5], height: size["control-xl"] },
  iconBtn: { width: size["control-xl"], height: size["control-xl"], alignItems: "center", justifyContent: "center" },
  title: { fontSize: type.display, fontWeight: weight.bold, color: colors.text, paddingHorizontal: space[5], marginBottom: space[4] },
  message: { color: colors.warning, paddingHorizontal: space[5], marginBottom: space[3] },
  empty: { color: colors.textMuted, textAlign: "center", marginTop: space[9], lineHeight: line.subhead, paddingHorizontal: space[7] },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[5], marginBottom: space[3] },
  cardTitle: { fontSize: type.body, fontWeight: weight.semibold, color: colors.text },
  cardSub: { fontSize: type.footnote, color: colors.textMuted, marginTop: 3 },
}));
