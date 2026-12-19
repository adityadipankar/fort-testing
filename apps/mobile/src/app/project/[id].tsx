import { formatMoney } from "@signal/core";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, FlatList, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../../components/Icon";
import { Field, Input, PromptSheet } from "../../components/ui";
import { StarButton } from "../../components/ProjectCard";
import { STATUS_LABEL } from "../../lib/labels";
import { newId, useStore, useStoreApi } from "../../lib/StoreContext";
import { nextName } from "../../lib/surveyOps";
import { colors, radius, size, space, themed, type, weight } from "../../theme";
import { useTheme } from "../../lib/ThemeContext";


export default function ProjectScreen() {
  useTheme(); // re-render with the new colours when the scheme changes
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const insets = useSafeAreaInsets();
  const store = useStoreApi();
  const project = useStore((s) => s.trees[id] ?? s.projects.find((p) => p.id === id));
  const trees = useStore((s) => s.trees);
  const rooms = useStore((s) => s.rooms);
  const syncing = useStore((s) => s.sync.state === "syncing");
  // "Not synced" only when it can't sync right now (offline or failed), as on the Sketches tab.
  const stuck = useStore((s) => s.sync.state === "offline" || s.sync.state === "error");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState("");

  // roomsOf reads trees and rooms from the store; list them so this recomputes after a sync.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const roomList = useMemo(() => store.roomsOf(id), [store, id, trees, rooms]);
  const starred = useStore((s) => s.files.favorites);
  // Rooms (one sketch each) are the list. A room's flowmaps sit under it, folded behind "N flowmaps".
  const [openRooms, setOpenRooms] = useState<Record<string, boolean>>({});
  const roomRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows: { room: (typeof roomList)[number]; options: (typeof roomList)[number]["options"]; matchedOption: boolean }[] = [];
    for (const room of roomList) {
      const roomHit = !q || room.name.toLowerCase().includes(q) || room.code.toLowerCase().includes(q);
      const hits = q ? room.options.filter((o) => o.name.toLowerCase().includes(q)) : [];
      if (roomHit) rows.push({ room, options: room.options, matchedOption: false });
      else if (hits.length) rows.push({ room, options: hits, matchedOption: true });
    }
    return rows;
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
      <FlatList
        data={roomRows}
        keyExtractor={(r) => r.room.id}
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void store.sync()} />}
        contentContainerStyle={{ marginHorizontal: space[5], paddingBottom: insets.bottom + space[7] }}
        ListEmptyComponent={<Text style={st.empty}>{query.trim() ? "No rooms match." : "No rooms yet. Tap + to add a room and start its sketch."}</Text>}
        renderItem={({ item, index }) => {
          const first = index === 0;
          const last = index === roomRows.length - 1;
          const r = item.room;
          const isStarred = starred.some((f) => f.kind === "survey" && f.id === r.id);
          const open = item.matchedOption || !!openRooms[r.id];
          const n = item.options.length;
          return (
            <View style={[st.cell, first && st.first, last && st.last]}>
              <Pressable style={st.row} onPress={() => router.push(`/room/${r.id}`)}>
                <View style={[st.badge, st.sketchTile]}>
                  <Icon name="sketch" size={size["icon-sm"]} color={colors.onSketchTile} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={st.rowTitle}>{r.name}</Text>
                  <Text style={st.rowSub} numberOfLines={1}>
                    {[
                      r.areaCount || r.objectCount ? `${r.areaCount} ${r.areaCount === 1 ? "area" : "areas"} · ${r.objectCount} ${r.objectCount === 1 ? "object" : "objects"}` : "Not started",
                      r.surveyStatus === "submitted" ? "Submitted" : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                  {stuck && (rooms[r.id]?.dirty || rooms[r.id]?.pendingCreate || rooms[r.id]?.pendingStatus) ? <Text style={st.pending}>Not synced</Text> : null}
                </View>
                <StarButton starred={isStarred} onPress={() => void store.star("survey", r.id, !isStarred).catch(() => {})} />
                <Icon name="chevron" size={size["icon-xs"]} color={colors.textFaint} />
              </Pressable>
              {n > 0 && (
                <Pressable style={st.toggle} onPress={() => setOpenRooms((m) => ({ ...m, [r.id]: !open }))} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${n} ${n === 1 ? "flowmap" : "flowmaps"}, view only`}>
                  <Icon name={open ? "caretDown" : "caretRight"} size={size["icon-xs"]} color={colors.textMuted} />
                  <Text style={st.toggleText}>
                    {n} {n === 1 ? "flowmap" : "flowmaps"}
                  </Text>
                  <View style={{ flex: 1 }} />
                  {open && <Text style={st.toggleNote}>View only</Text>}
                </Pressable>
              )}
              {open &&
                item.options.map((o) => (
                  <Pressable key={o.id} style={st.sub} onPress={() => router.push(`/option/${o.id}`)}>
                    <View style={[st.subBadge, { backgroundColor: colors.flowTile }]}>
                      <Icon name="flowmap" size={size["icon-xs"]} color={colors.onBrand} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={st.subTitle} numberOfLines={1}>
                        {o.name}
                      </Text>
                      <Text style={st.rowSub} numberOfLines={1}>
                        {[o.grandTotal ? formatMoney(o.grandTotal) : "", STATUS_LABEL[o.status] ?? o.status].filter(Boolean).join(" · ")}
                      </Text>
                    </View>
                    <Icon name="chevron" size={size["icon-xs"]} color={colors.textFaint} />
                  </Pressable>
                ))}
            </View>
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
  cell: { backgroundColor: colors.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: space[5], paddingHorizontal: space[5], paddingVertical: space[5] },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, borderBottomWidth: 0 },
  toggle: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: size["control-md"], paddingLeft: space[5] + space[8] + space[5], paddingRight: space[5], marginTop: -space[3], paddingBottom: space[4] },
  toggleText: { fontSize: type.footnote, fontWeight: weight.medium, color: colors.textMuted },
  toggleNote: { fontSize: type.caption, color: colors.textFaint },
  sub: { flexDirection: "row", alignItems: "center", gap: space[4], paddingLeft: space[5] + space[8] + space[5], paddingRight: space[5], paddingVertical: space[4], borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  sketchTile: { backgroundColor: colors.sketchTile, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  subBadge: { width: size["control-md"], height: size["control-md"], borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  subTitle: { fontSize: type.subhead, color: colors.text },
  badge: { width: space[8], height: space[8], borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontSize: type.callout, color: colors.text },
  rowSub: { fontSize: type.footnote, color: colors.textMuted, marginTop: space[1] },
  empty: { color: colors.textMuted, textAlign: "center", marginTop: space[9], marginBottom: space[9] },
  pending: { alignSelf: "flex-start", fontSize: type.caption2, fontWeight: weight.medium, color: colors.warning, backgroundColor: colors.dangerSoft, borderRadius: radius.full, paddingHorizontal: space[3], paddingVertical: space[1], marginTop: space[2], overflow: "hidden" },
}));
