import { router } from "expo-router";
import { useMemo } from "react";
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import { EmptyState } from "../../components/EmptyState";
import { Icon } from "../../components/Icon";
import { StarButton } from "../../components/ProjectCard";
import { TabHeader } from "../../components/TabHeader";
import type { LocalRoom } from "../../lib/store";
import { useStore, useStoreApi } from "../../lib/StoreContext";
import { useTheme } from "../../lib/ThemeContext";
import { colors, radius, size, space, themed, type, weight } from "../../theme";

/**
 * Sketches, the home tab: the sketches you are working on (Continue), the ones
 * you starred, and a way to start a new one in two steps.
 */
export default function SketchesScreen() {
  useTheme();
  const store = useStoreApi();
  const rooms = useStore((s) => s.rooms);
  const files = useStore((s) => s.files);
  const trees = useStore((s) => s.trees);
  const loaded = useStore((s) => s.loaded);
  const syncing = useStore((s) => s.sync.state === "syncing");

  const sections = useMemo(() => {
    const going = store.continueList();
    const shown = new Set(going.map((r) => r.meta.id));
    const starred = files.favorites.filter((f) => f.kind === "survey" && !shown.has(f.id)).map((f) => rooms[f.id]).filter((r): r is LocalRoom => !!r);
    return [...(going.length ? [{ title: "Continue", data: going }] : []), ...(starred.length ? [{ title: "Starred", data: starred }] : [])];
    // continueList reads rooms, files and trees from the store; list them so this recomputes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, rooms, files, trees]);
  const starredIds = new Set(files.favorites.filter((f) => f.kind === "survey").map((f) => f.id));

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <TabHeader
        title="Sketches"
        action={
          <Pressable onPress={() => router.push("/new-survey")} hitSlop={space[3]} style={({ pressed }) => [st.newBtn, pressed && { backgroundColor: colors.brandSoft }]} accessibilityRole="button" accessibilityLabel="New sketch">
            <Icon name="phPlus" size={size["icon-lg"]} color={colors.brand} />
          </Pressable>
        }
      />
      <SectionList
        sections={sections}
        keyExtractor={(r) => r.meta.id}
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void store.sync()} />}
        contentContainerStyle={{ paddingHorizontal: space[5], paddingBottom: space[7], flexGrow: 1 }}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => <Text style={st.section}>{section.title}</Text>}
        ListEmptyComponent={
          loaded ? <EmptyState icon="sketch" title="No sketches in progress" text="Start a new sketch with +, or open a room from Projects. Sketches you work on show up here." /> : undefined
        }
        renderItem={({ item }) => <SurveyRow room={item} starred={starredIds.has(item.meta.id)} project={store.projectName(item.meta.projectId)} />}
      />
    </View>
  );
}

function SurveyRow({ room, starred, project }: { room: LocalRoom; starred: boolean; project: string }) {
  const store = useStoreApi();
  // "Not synced" only when it can't sync right now (offline or failed), never while a sync is just on its way.
  const stuck = useStore((s) => s.sync.state === "offline" || s.sync.state === "error");
  const unsynced = stuck && (room.dirty || room.pendingCreate || !!room.pendingStatus);
  const submitted = (room.pendingStatus ?? room.meta.surveyStatus) === "submitted";
  return (
    <Pressable style={st.row} onPress={() => router.push(`/room/${room.meta.id}`)} accessibilityLabel={`${room.meta.name}, ${project}`}>
      <View style={st.tile}>
        <Icon name="sketch" size={size["icon-md"]} color={colors.onSketchTile} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={st.name} numberOfLines={1}>
          {room.meta.name}
        </Text>
        <Text style={st.sub} numberOfLines={1}>
          {[room.meta.sketchName || "Sketch", submitted ? "Submitted" : "", project].filter(Boolean).join(" · ")}
        </Text>
        {unsynced && (
          <View style={st.chips}>
            <Text style={[st.chip, st.chipPending]}>Not synced</Text>
          </View>
        )}
      </View>
      <StarButton starred={starred} onPress={() => void store.star("survey", room.meta.id, !starred).catch(() => {})} />
    </Pressable>
  );
}

const st = themed(() => StyleSheet.create({
  newBtn: { width: size["control-xl"], height: size["control-xl"], borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  section: { fontSize: type.footnote, fontWeight: weight.semibold, color: colors.textMuted, marginTop: space[6], marginBottom: space[4] },
  row: { flexDirection: "row", alignItems: "center", gap: space[5], backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: space[5], paddingVertical: space[5], marginBottom: space[4] },
  tile: { width: size["tile-lg"], height: size["tile-lg"], borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: colors.sketchTile, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  name: { fontSize: type.body, fontWeight: weight.semibold, color: colors.text },
  sub: { fontSize: type.footnote, color: colors.textMuted, marginTop: space[2] },
  chips: { flexDirection: "row", gap: space[2], marginTop: space[3] },
  chip: { fontSize: type.caption2, fontWeight: weight.medium, color: colors.textMuted, backgroundColor: colors.surfaceSubtle, borderRadius: radius.full, paddingHorizontal: space[3], paddingVertical: space[1], overflow: "hidden" },
  chipPending: { color: colors.warning, backgroundColor: colors.dangerSoft },
}));
