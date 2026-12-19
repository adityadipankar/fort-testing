import { formatMoney } from "@signal/core";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../../components/Icon";
import { Field, Input, PromptSheet } from "../../components/ui";
import { StarButton } from "../../components/ProjectCard";
import { STATUS_LABEL } from "../../lib/labels";
import { newId, useStore, useStoreApi } from "../../lib/StoreContext";
import { nextName } from "../../lib/surveyOps";
import type { OptionSummary, RoomSummary } from "../../lib/types";
import { colors, radius, size, space, themed, type, weight } from "../../theme";
import { useTheme } from "../../lib/ThemeContext";

type Row = { kind: "room"; room: RoomSummary } | { kind: "option"; room: RoomSummary; option: OptionSummary };

export default function ProjectScreen() {
  useTheme(); // re-render with the new colours when the scheme changes
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const insets = useSafeAreaInsets();
  const store = useStoreApi();
  const project = useStore((s) => s.trees[id] ?? s.projects.find((p) => p.id === id));
  const trees = useStore((s) => s.trees);
  const rooms = useStore((s) => s.rooms);
  const syncing = useStore((s) => s.sync.state === "syncing");
  // "Not synced" only when it can't sync right now (offline or failed), as on the Surveys tab.
  const stuck = useStore((s) => s.sync.state === "offline" || s.sync.state === "error");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState("");

  // roomsOf reads trees and rooms from the store; list them so this recomputes after a sync.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const roomList = useMemo(() => store.roomsOf(id), [store, id, trees, rooms]);
  const starred = useStore((s) => s.files.favorites);
  const [designsOpen, setDesignsOpen] = useState(false);
  // Rooms (one sketch each) come first; the flowmaps and BOMs made from them sit in Designs, folded away.
  const { roomRows, designRows } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const roomRows: Row[] = [];
    const designRows: Row[] = [];
    for (const room of roomList) {
      const roomHit = !q || room.name.toLowerCase().includes(q) || room.code.toLowerCase().includes(q);
      if (roomHit) roomRows.push({ kind: "room", room });
      for (const option of room.options) if (roomHit || option.name.toLowerCase().includes(q)) designRows.push({ kind: "option", room, option });
    }
    return { roomRows, designRows };
  }, [roomList, query]);
  const showDesigns = designsOpen || (query.trim() !== "" && roomRows.length === 0);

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
        <Pressable onPress={() => router.back()} style={st.back} accessibilityLabel={`Back to ${from ?? "Projects"}`}>
          <Icon name="back" size={18} color={colors.brand} />
          <Text style={st.backText}>{from ?? "Projects"}</Text>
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
        sections={[
          { key: "rooms", data: roomRows },
          ...(designRows.length ? [{ key: "designs", data: showDesigns ? designRows : [] }] : []),
        ]}
        keyExtractor={(r) => (r.kind === "room" ? r.room.id : r.option.id)}
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void store.sync()} />}
        contentContainerStyle={{ marginHorizontal: space[5], paddingBottom: insets.bottom + space[7] }}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) =>
          section.key === "rooms" ? (
            roomRows.length === 0 ? <Text style={st.empty}>{query.trim() ? "No rooms match." : "No rooms yet. Tap + to start a survey."}</Text> : null
          ) : (
            <Pressable style={st.designsHead} onPress={() => setDesignsOpen(!showDesigns)} accessibilityRole="button" accessibilityState={{ expanded: showDesigns }} accessibilityLabel={`Designs, ${designRows.length}`}>
              <Icon name={showDesigns ? "caretDown" : "caretRight"} size={size["icon-sm"]} color={colors.textMuted} />
              <Text style={st.designsTitle}>Designs</Text>
              <Text style={st.designsCount}>{designRows.length}</Text>
              <View style={{ flex: 1 }} />
              <Text style={st.designsNote}>Flowmaps and BOMs · view only</Text>
            </Pressable>
          )
        }
        renderItem={({ item, index, section }) => {
          const first = index === 0;
          const last = index === section.data.length - 1;
          if (item.kind === "room") {
            const r = item.room;
            const isStarred = starred.some((f) => f.kind === "survey" && f.id === r.id);
            return (
              <Pressable style={[st.row, first && st.first, last && st.last]} onPress={() => router.push(`/room/${r.id}`)}>
                <View style={[st.badge, { backgroundColor: colors.sketchIcon }]}>
                  <Icon name="sketch" size={size["icon-sm"]} color={colors.onBrand} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={st.rowTitle}>{r.name}</Text>
                  <Text style={st.rowSub} numberOfLines={1}>
                    {r.sketchName || "Sketch"}
                  </Text>
                  <Text style={st.rowSub} numberOfLines={1}>
                    {r.areaCount} areas · {r.objectCount} objects
                    {r.surveyStatus === "submitted" ? " · Submitted" : ""}
                  </Text>
                  {stuck && (rooms[r.id]?.dirty || rooms[r.id]?.pendingCreate || rooms[r.id]?.pendingStatus) ? <Text style={st.pending}>Not synced</Text> : null}
                </View>
                <StarButton starred={isStarred} onPress={() => void store.star("survey", r.id, !isStarred).catch(() => {})} />
                <Icon name="chevron" size={14} color={colors.textFaint} />
              </Pressable>
            );
          }
          const o = item.option;
          return (
            <Pressable style={[st.row, first && st.first, last && st.last]} onPress={() => router.push(`/option/${o.id}`)}>
              <View style={[st.badge, { backgroundColor: colors.flowIcon }]}>
                <Icon name="flowmap" size={size["icon-sm"]} color={colors.onBrand} />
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
  empty: { color: colors.textMuted, textAlign: "center", marginTop: space[9], marginBottom: space[9] },
  pending: { alignSelf: "flex-start", fontSize: type.caption2, fontWeight: weight.medium, color: colors.warning, backgroundColor: colors.dangerSoft, borderRadius: radius.full, paddingHorizontal: space[3], paddingVertical: space[1], marginTop: space[2], overflow: "hidden" },
  designsHead: { flexDirection: "row", alignItems: "center", gap: space[3], height: size["control-xl"], marginTop: space[5] },
  designsTitle: { fontSize: type.footnote, fontWeight: weight.semibold, color: colors.textMuted },
  designsCount: { fontSize: type.footnote, color: colors.textFaint },
  designsNote: { fontSize: type.caption, color: colors.textFaint },
}));
