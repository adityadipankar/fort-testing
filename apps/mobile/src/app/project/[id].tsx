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
import { colors, radius, size, space, themed, type, weight } from "../../theme";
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
      <View style={{ paddingHorizontal: space[5] }}>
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
        contentContainerStyle={{ marginHorizontal: space[5], paddingBottom: insets.bottom + 24 }}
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
  nav: { flexDirection: "row", alignItems: "center", height: size["control-xl"], paddingHorizontal: space[4] },
  back: { flexDirection: "row", alignItems: "center", gap: space[1], height: size["control-xl"] },
  backText: { color: colors.brand, fontSize: type.callout },
  add: { width: size["control-xl"], height: size["control-xl"], alignItems: "center", justifyContent: "center" },
  title: { fontSize: type.xl, fontWeight: weight.bold, color: colors.text },
  client: { fontSize: type.footnote, color: colors.textMuted, marginTop: space[2] },
  search: { flexDirection: "row", alignItems: "center", gap: space[3], backgroundColor: colors.surfaceSubtle, borderRadius: radius.md, paddingHorizontal: space[4], height: space[9], marginVertical: space[5] },
  searchInput: { flex: 1, fontSize: type.callout, color: colors.text },
  row: { flexDirection: "row", alignItems: "center", gap: space[4], backgroundColor: colors.surface, paddingHorizontal: space[4], paddingVertical: space[4], borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, borderBottomWidth: 0 },
  badge: { width: space[8], height: space[8], borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontSize: type.callout, color: colors.text },
  rowSub: { fontSize: type.footnote, color: colors.textMuted, marginTop: space[1] },
  empty: { color: colors.textMuted, textAlign: "center", marginTop: space[9] },
}));
