import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { SyncBar } from "../components/SyncBadge";
import { Button } from "../components/ui";
import { useStoreApi } from "../lib/StoreContext";
import { useTheme } from "../lib/ThemeContext";
import type { TrashItem } from "../lib/types";
import { colors, column, radius, sans, size, space, themed, type, weight } from "../theme";

const KIND: Record<TrashItem["kind"], string> = { project: "Project", survey: "Sketch", option: "Flowmap" };
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** The team's Recently Deleted (the Trash), as on the dashboard. It needs the server: nothing here is kept on the device. */
export default function TrashScreen() {
  useTheme();
  const insets = useSafeAreaInsets();
  const store = useStoreApi();
  const [items, setItems] = useState<TrashItem[] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const fetchTrash = useCallback(
    () =>
      store.trash().then(
        (list) => (setItems(list), setError("")),
        () => setError("Can’t reach the server. Recently Deleted needs a connection; pull down to try again."),
      ),
    [store],
  );
  useEffect(() => {
    void fetchTrash();
  }, [fetchTrash]);
  const load = () => {
    setLoading(true);
    void fetchTrash().finally(() => setLoading(false));
  };

  const restore = async (item: TrashItem) => {
    try {
      await store.restore(item);
      setItems((list) => list?.filter((i) => !(i.kind === item.kind && i.id === item.id)) ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <View style={[st.root, { paddingTop: insets.top }]}>
      <SyncBar />
      <View style={[st.nav, column]}>
        <Pressable onPress={() => router.back()} style={st.back} accessibilityLabel="Back to Account">
          <Icon name="back" size={18} color={colors.brand} />
          <Text style={st.backText}>Account</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
      </View>
      <Text style={[st.title, column]}>Recently Deleted</Text>
      <Text style={[st.lede, column]}>Deleted projects, sketches and flowmaps stay here for 30 days, then they’re gone for good.</Text>
      {error ? <Text style={[st.error, column]}>{error}</Text> : null}
      <FlatList
        data={items ?? []}
        keyExtractor={(i) => `${i.kind}:${i.id}`}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        contentContainerStyle={{ ...column, paddingHorizontal: space[5], paddingBottom: insets.bottom + space[7], flexGrow: 1 }}
        ListEmptyComponent={items ? <EmptyState icon="phTrash" title="Nothing recently deleted" text="Things you delete in RiggStudio stay here for 30 days." /> : undefined}
        renderItem={({ item }) => (
          <View style={st.row}>
            <View style={{ flex: 1 }}>
              <Text style={st.name} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={st.sub} numberOfLines={2}>
                {[KIND[item.kind], item.roomName, item.kind === "project" ? null : item.projectName].filter(Boolean).join(" · ")}
                {"\n"}Deleted {day(item.deletedAt)} · gone for good {day(item.purgeAt)}
              </Text>
            </View>
            <Button label="Restore" kind="secondary" onPress={() => void restore(item)} />
          </View>
        )}
      />
    </View>
  );
}

const st = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  nav: { flexDirection: "row", alignItems: "center", paddingRight: space[5] },
  back: { flexDirection: "row", alignItems: "center", gap: space[2], height: size["control-xl"], paddingHorizontal: space[5] },
  backText: { color: colors.brand, fontFamily: sans, fontSize: type.callout },
  title: { fontFamily: sans, fontSize: type.display, fontWeight: weight.bold, color: colors.text, paddingHorizontal: space[5], marginBottom: space[2] },
  lede: { fontFamily: sans, fontSize: type.subhead, color: colors.textMuted, paddingHorizontal: space[5], marginBottom: space[4] },
  error: { color: colors.warning, paddingHorizontal: space[5], marginBottom: space[3] },
  row: { flexDirection: "row", alignItems: "center", gap: space[4], backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[4], marginBottom: space[3] },
  name: { fontFamily: sans, fontSize: type.body, fontWeight: weight.semibold, color: colors.text },
  sub: { fontFamily: sans, fontSize: type.footnote, color: colors.textMuted, marginTop: space[1] },
}));
