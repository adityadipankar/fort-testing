import { router } from "expo-router";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../components/Icon";
import { SyncBadge } from "../components/SyncBadge";
import { useStore, useStoreApi } from "../lib/StoreContext";
import { colors, radius, themed } from "../theme";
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
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}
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
  topRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, height: 44 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 30, fontWeight: "700", color: colors.text, paddingHorizontal: 16, marginBottom: 12 },
  message: { color: colors.warning, paddingHorizontal: 16, marginBottom: 8 },
  empty: { color: colors.textMuted, textAlign: "center", marginTop: 40, lineHeight: 20, paddingHorizontal: 24 },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: radius.m, padding: 16, marginBottom: 10 },
  cardTitle: { fontSize: 17, fontWeight: "600", color: colors.text },
  cardSub: { fontSize: 13, color: colors.textMuted, marginTop: 3 },
}));
