import { DEFAULT_ROOM_TYPE, nextRoomCode, roomTypeLabel } from "@signal/core";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { sketchSvg } from "@signal/report";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../../components/Icon";
import { SyncBar, usePullSync } from "../../components/SyncBadge";
import { Field, Input, PromptSheet } from "../../components/ui";
import { ago, FileCard, SKETCH_THUMB } from "../../components/FileCard";
import { useCardGrid } from "../../lib/layout";
import { STATUS_LABEL } from "../../lib/labels";
import { newId, useStore, useStoreApi } from "../../lib/StoreContext";
import { nextName } from "../../lib/surveyOps";
import { colors, radius, sans, size, space, themed, type, weight } from "../../theme";
import { useTheme } from "../../lib/ThemeContext";

/** Card previews: the web gallery's 3:2 sheet. */

export default function ProjectScreen() {
  useTheme(); // re-render with the new colours when the scheme changes
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const insets = useSafeAreaInsets();
  const store = useStoreApi();
  const project = useStore((s) => s.trees[id] ?? s.projects.find((p) => p.id === id));
  const trees = useStore((s) => s.trees);
  const rooms = useStore((s) => s.rooms);
  const pull = usePullSync();
  // "Not synced" only when it can't sync right now (offline or failed), as on the Sketches tab.
  const stuck = useStore((s) => s.sync.state === "offline" || s.sync.state === "error");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState("");
  // The code follows the room name in the New room sheet ("Boardroom" → "BO-01") until it is typed in.
  const [codeEdited, setCodeEdited] = useState(false);
  const [draftName, setDraftName] = useState("");

  // roomsOf reads trees and rooms from the store; list them so this recomputes after a sync.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const roomList = useMemo(() => store.roomsOf(id), [store, id, trees, rooms]);
  const starred = useStore((s) => s.files.favorites);
  const options = useStore((s) => s.options);
  // A room's files side by side where there is room, as the web gallery's grid; one a row on a phone.
  const { width: cardW } = useCardGrid();
  // Each room is a section: its name, then its files as cards (the sketch, then its flowmaps), as on the web.
  const roomRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows: { room: (typeof roomList)[number]; options: (typeof roomList)[number]["options"] }[] = [];
    for (const room of roomList) {
      const roomHit = !q || [room.name, room.code, room.sketchName ?? ""].some((t) => t.toLowerCase().includes(q));
      const hits = q ? room.options.filter((o) => o.name.toLowerCase().includes(q)) : room.options;
      if (roomHit) rows.push({ room, options: room.options });
      else if (hits.length) rows.push({ room, options: hits });
    }
    return rows;
  }, [roomList, query]);

  if (!project) {
    return (
      <View style={[st.root, { paddingTop: insets.top + space[9] }]}>
        <Text style={{ textAlign: "center", color: colors.textMuted }}>Project not found on this device.</Text>
      </View>
    );
  }

  const firstRoomName = nextName("Room", roomList.map((r) => r.name));
  const roomCode = codeEdited ? code : draftName.trim() ? nextRoomCode(draftName, roomList.map((r) => r.code)) : "";
  const openNewRoom = () => {
    setDraftName(firstRoomName);
    setCode("");
    setCodeEdited(false);
    setAdding(true);
  };

  const addRoom = (name: string) => {
    const roomId = newId("rm");
    store.createRoom(id, roomId, name.trim(), roomCode.trim());
    setAdding(false);
    void store.sync();
    router.push(`/room/${roomId}`);
  };

  return (
    <View style={[st.root, { paddingTop: insets.top }]}>
      <SyncBar />
      <View style={st.nav}>
        <Pressable onPress={() => router.back()} style={st.back} accessibilityLabel={`Back to ${from ?? "Projects"}`}>
          <Icon name="back" size={size["icon-md"]} color={colors.brand} />
          <Text style={st.backText}>{from ?? "Projects"}</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable onPress={openNewRoom} style={st.add} accessibilityLabel="Add room">
          <Icon name="plus" size={size["icon-lg"]} color={colors.brand} />
        </Pressable>
      </View>
      <View style={{ paddingHorizontal: space[5] }}>
        <Text style={st.title}>{project.name}</Text>
        <Text style={st.client}>{[project.client, project.site].filter(Boolean).join(" · ")}</Text>
        <View style={st.search}>
          <Icon name="search" size={size["icon-sm"]} color={colors.textFaint} />
          <TextInput value={query} onChangeText={setQuery} placeholder="Search" placeholderTextColor={colors.textFaint} style={st.searchInput} />
        </View>
      </View>
      <FlatList
        data={roomRows}
        keyExtractor={(r) => r.room.id}
        refreshControl={pull.refreshControl}
        ListHeaderComponent={pull.header}
        contentContainerStyle={{ marginHorizontal: space[5], paddingBottom: insets.bottom + space[7] }}
        ListEmptyComponent={<Text style={st.empty}>{query.trim() ? "No rooms match." : "No rooms yet. Tap + to add a room and start its sketch."}</Text>}
        renderItem={({ item, index }) => {
          const r = item.room;
          const local = rooms[r.id];
          const survey = local?.survey;
          const isStarred = (kind: "survey" | "option", fid: string) => starred.some((f) => f.kind === kind && f.id === fid);
          const sketchStarred = isStarred("survey", r.id);
          const sketchPlan = survey && (survey.areas.length || survey.objects.length) ? sketchSvg(survey, SKETCH_THUMB) : "";
          return (
            <View style={[st.room, index > 0 && st.roomSep]}>
              <View style={st.roomHead}>
                <Text style={st.roomName} numberOfLines={1}>
                  {r.name}
                </Text>
                {r.code ? <Text style={st.roomCode}>{r.code}</Text> : null}
                {r.type && r.type !== DEFAULT_ROOM_TYPE ? <Text style={st.roomType}>{roomTypeLabel(r.type)}</Text> : null}
              </View>
              <View style={st.cards}>
                <FileCard
                  kind="sketch"
                  name={r.sketchName || "Sketch"}
                  sub={["Edited", ago(local?.meta.updatedAt ?? r.updatedAt)].join(" · ")}
                  plan={sketchPlan}
                  empty="No sketch yet"
                  width={cardW}
                  starred={sketchStarred}
                  onStar={() => void store.star("survey", r.id, !sketchStarred).catch(() => {})}
                  onPress={() => router.push(`/room/${r.id}`)}
                  pending={stuck && !!(local?.dirty || local?.pendingCreate || local?.pendingStatus)}
                />
                {item.options.map((o) => {
                  const design = options[o.id]?.option.design;
                  const on = isStarred("option", o.id);
                  return (
                    <FileCard
                      key={o.id}
                      kind="flowmap"
                      name={o.name}
                      sub={`${STATUS_LABEL[o.status] ?? o.status} · ${ago(o.updatedAt)}`}
                      plan={design && (design.areas.length || design.objects.length) ? sketchSvg(design, SKETCH_THUMB) : ""}
                      empty="Empty flowmap"
                      width={cardW}
                      starred={on}
                      onStar={() => void store.star("option", o.id, !on).catch(() => {})}
                      onPress={() => router.push(`/option/${o.id}`)}
                    />
                  );
                })}
              </View>
            </View>
          );
        }}
      />
      <PromptSheet
        visible={adding}
        title="New room"
        label="Room name"
        placeholder="e.g. Conference Room 4.02"
        initial={firstRoomName}
        submitLabel="Create room"
        onClose={() => setAdding(false)}
        onSubmit={addRoom}
        onChange={setDraftName}
        extra={
          <Field label="Room code">
            <Input value={roomCode} onChangeText={(v) => (setCode(v), setCodeEdited(true))} placeholder="e.g. CR-402" autoCapitalize="characters" autoCorrect={false} />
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
  backText: { color: colors.brand, fontFamily: sans, fontSize: type.callout },
  add: { width: size["control-xl"], height: size["control-xl"], alignItems: "center", justifyContent: "center" },
  title: { fontFamily: sans, fontSize: type.xl, fontWeight: weight.bold, color: colors.text },
  client: { fontFamily: sans, fontSize: type.footnote, color: colors.textMuted, marginTop: space[2] },
  search: { maxWidth: size["form-w"], flexDirection: "row", alignItems: "center", gap: space[3], backgroundColor: colors.surfaceSubtle, borderRadius: radius.md, paddingHorizontal: space[4], height: space[9], marginTop: space[5], marginBottom: space[4] },
  searchInput: { flex: 1, fontFamily: sans, fontSize: type.callout, color: colors.text },
  room: { paddingBottom: space[7] },
  roomSep: { paddingTop: space[7], borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  roomHead: { flexDirection: "row", alignItems: "baseline", gap: space[3], marginBottom: space[4] },
  roomName: { flexShrink: 1, fontFamily: sans, fontSize: type.headline, fontWeight: weight.semibold, color: colors.text },
  roomCode: { fontFamily: sans, fontSize: type.footnote, color: colors.textFaint, fontVariant: ["tabular-nums"] },
  roomType: { fontFamily: sans, fontSize: type.footnote, color: colors.textFaint },
  cards: { flexDirection: "row", flexWrap: "wrap", gap: space[4] },
  rowTitle: { fontFamily: sans, fontSize: type.callout, color: colors.text },
  rowSub: { fontFamily: sans, fontSize: type.footnote, color: colors.textMuted, marginTop: space[1] },
  empty: { color: colors.textMuted, textAlign: "center", marginTop: space[9], marginBottom: space[9] },
  pending: { alignSelf: "flex-start", fontFamily: sans, fontSize: type.caption2, fontWeight: weight.medium, color: colors.warning, backgroundColor: colors.dangerSoft, borderRadius: radius.full, paddingHorizontal: space[3], paddingVertical: space[1], marginTop: space[2], overflow: "hidden" },
}));
