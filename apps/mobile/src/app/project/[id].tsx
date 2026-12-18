import { formatMoney } from "@signal/core";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../../components/Icon";
import { Field, Input, PromptSheet } from "../../components/ui";
import { newId, useStore, useStoreApi } from "../../lib/StoreContext";
import { nextName } from "../../lib/surveyOps";
import type { OptionSummary, RoomSummary } from "../../lib/types";
import { colors, radius, themed } from "../../theme";
import { useTheme } from "../../lib/ThemeContext";

type Row = { kind: "room"; room: RoomSummary } | { kind: "option"; room: RoomSummary; option: OptionSummary };

const STATUS_LABEL: Record<string, string> = {
  surveying: "In progress",
  submitted: "In review",
  mapping: "Mapping",
  bom_review: "BOM review",
  approved: "Approved",
};

export default function ProjectScreen() {
  useTheme(); // re-render with the new colours when the scheme changes
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const store = useStoreApi();
  const project = useStore((s) => s.trees[id] ?? s.projects.find((p) => p.id === id));
  const trees = useStore((s) => s.trees);
  const rooms = useStore((s) => s.rooms);
  const syncing = useStore((s) => s.sync.state === "syncing");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState("");

  // roomsOf reads trees and rooms from the store; list them so this recomputes after a sync.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const roomList = useMemo(() => store.roomsOf(id), [store, id, trees, rooms]);
  const rows: Row[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out: Row[] = [];
    for (const room of roomList) {
      const roomHit = !q || room.name.toLowerCase().includes(q) || room.code.toLowerCase().includes(q);
      const options = room.options.filter((o) => roomHit || o.name.toLowerCase().includes(q));
      if (!roomHit && options.length === 0) continue;
      out.push({ kind: "room", room });
      for (const option of options) out.push({ kind: "option", room, option });
    }
    return out;
  }, [roomList, query]);

  if (!project) {
    return (
      <View style={[st.root, { paddingTop: insets.top + 40 }]}>
        <Text style={{ textAlign: "center", color: colors.textMuted }}>Project not found on this device.</Text>
      </View>
    );
  }

  const addRoom = (name: string) => {
    const roomId = newId("rm");
    store.createRoom(id, roomId, name.trim(), code.trim());
    setAdding(false);
    setCode("");
    void store.sync();
    router.push(`/room/${roomId}`);
  };

  return (
    <View style={[st.root, { paddingTop: insets.top }]}>
      <View style={st.nav}>
        <Pressable onPress={() => router.back()} style={st.back} accessibilityLabel="Back to projects">
          <Icon name="back" size={18} color={colors.brand} />
          <Text style={st.backText}>Projects</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => setAdding(true)} style={st.add} accessibilityLabel="Add room">
          <Icon name="plus" size={22} color={colors.brand} />
        </Pressable>
      </View>
      <View style={{ paddingHorizontal: 16 }}>
        <Text style={st.title}>{project.name}</Text>
        <Text style={st.client}>{[project.client, project.site].filter(Boolean).join(" · ")}</Text>
        <View style={st.search}>
          <Icon name="search" size={16} color={colors.textFaint} />
          <TextInput value={query} onChangeText={setQuery} placeholder="Search" placeholderTextColor={colors.textFaint} style={st.searchInput} />
        </View>
      </View>
      <SectionList
        sections={[{ title: "rooms", data: rows }]}
        keyExtractor={(r) => (r.kind === "room" ? r.room.id : r.option.id)}
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void store.sync()} />}
        contentContainerStyle={{ marginHorizontal: 16, paddingBottom: insets.bottom + 24 }}
        renderSectionHeader={() => null}
        ListEmptyComponent={<Text style={st.empty}>No rooms yet. Tap + to start a survey.</Text>}
        renderItem={({ item, index }) => {
          const first = index === 0;
          const last = index === rows.length - 1;
          if (item.kind === "room") {
            const r = item.room;
            return (
              <Pressable style={[st.row, first && st.first, last && st.last]} onPress={() => router.push(`/room/${r.id}`)}>
                <View style={[st.badge, { backgroundColor: colors.sketchIcon }]}>
                  <Icon name="pencil" size={16} color={colors.onBrand} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={st.rowTitle}>{r.name}</Text>
                  <Text style={st.rowSub}>
                    {r.areaCount} areas · {r.objectCount} objects
                    {r.surveyStatus === "submitted" ? " · In review" : ""}
                  </Text>
                </View>
                <Icon name="chevron" size={14} color={colors.textFaint} />
              </Pressable>
            );
          }
          const o = item.option;
          return (
            <Pressable style={[st.row, first && st.first, last && st.last]} onPress={() => router.push(`/option/${o.id}`)}>
              <View style={[st.badge, { backgroundColor: colors.flowIcon }]}>
                <Icon name="flow" size={16} color={colors.onBrand} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={st.rowTitle}>{o.name}</Text>
                <Text style={st.rowSub}>
                  from {item.room.name}
                  {o.grandTotal ? ` · ${formatMoney(o.grandTotal)}` : ""} · {STATUS_LABEL[o.status] ?? o.status}
                </Text>
              </View>
              <Icon name="chevron" size={14} color={colors.textFaint} />
            </Pressable>
          );
        }}
      />
      <PromptSheet
        visible={adding}
        title="New room"
        label="Room name"
        placeholder="e.g. Conference Room 4.02"
        initial={nextName("Room", roomList.map((r) => r.name))}
        submitLabel="Create room"
        onClose={() => setAdding(false)}
        onSubmit={addRoom}
        extra={
          <Field label="Reference (optional)">
            <Input value={code} onChangeText={setCode} placeholder="e.g. CR-402" autoCapitalize="characters" />
          </Field>
        }
      />
    </View>
  );
}

const st = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  nav: { flexDirection: "row", alignItems: "center", height: 44, paddingHorizontal: 12 },
  back: { flexDirection: "row", alignItems: "center", gap: 2, height: 44 },
  backText: { color: colors.brand, fontSize: 16 },
  add: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 28, fontWeight: "700", color: colors.text },
  client: { fontSize: 13, color: colors.textMuted, marginTop: 4 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.surfaceSubtle, borderRadius: radius.s, paddingHorizontal: 10, height: 40, marginVertical: 14 },
  searchInput: { flex: 1, fontSize: 16, color: colors.text },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  first: { borderTopLeftRadius: radius.m, borderTopRightRadius: radius.m },
  last: { borderBottomLeftRadius: radius.m, borderBottomRightRadius: radius.m, borderBottomWidth: 0 },
  badge: { width: 32, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontSize: 16, color: colors.text },
  rowSub: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  empty: { color: colors.textMuted, textAlign: "center", marginTop: 40 },
}));
