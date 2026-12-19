import { router } from "expo-router";
import { useMemo } from "react";
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import { EmptyState } from "../../components/EmptyState";
import { Icon } from "../../components/Icon";
import { StarButton } from "../../components/ProjectCard";
import { TabHeader } from "../../components/TabHeader";
import { STATUS_LABEL } from "../../lib/labels";
import type { LocalRoom } from "../../lib/store";
import { useStore, useStoreApi } from "../../lib/StoreContext";
import { useTheme } from "../../lib/ThemeContext";
import { colors, opacity, radius, size, space, themed, type, weight } from "../../theme";

/**
 * Surveys, the home tab: the sketches you are working on (Continue), the ones
 * you starred, and a way to start a new one in two steps.
 */
export default function SurveysScreen() {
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
        title="Surveys"
        action={
          <Pressable onPress={() => router.push("/new-survey")} style={({ pressed }) => [st.newBtn, pressed && { opacity: opacity.soft }]} accessibilityRole="button" accessibilityLabel="New survey">
            <Icon name="phPlus" size={size["icon-sm"]} color={colors.onBrand} />
            <Text style={st.newText}>New survey</Text>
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
          loaded ? <EmptyState icon="sketch" title="No surveys in progress" text="Start a new survey, or open a room from Projects. Sketches you work on show up here." /> : undefined
        }
        renderItem={({ item }) => <SurveyRow room={item} starred={starredIds.has(item.meta.id)} project={store.projectName(item.meta.projectId)} />}
      />
    </View>
  );
}

function SurveyRow({ room, starred, project }: { room: LocalRoom; starred: boolean; project: string }) {
  const store = useStoreApi();
  const unsynced = room.dirty || room.pendingCreate || !!room.pendingStatus;
  const status = room.pendingStatus ?? room.meta.surveyStatus;
  return (
    <Pressable style={st.row} onPress={() => router.push(`/room/${room.meta.id}`)} accessibilityLabel={`${room.meta.name}, ${project}`}>
      <View style={st.tile}>
        <Icon name="sketch" size={size["icon-md"]} color={colors.onBrand} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={st.name} numberOfLines={1}>
          {room.meta.name}
        </Text>
        <Text style={st.sub} numberOfLines={1}>
          {[room.meta.sketchName || "Sketch", project].filter(Boolean).join(" · ")}
        </Text>
        <View style={st.chips}>
          <Text style={[st.chip, status === "submitted" && st.chipReview]}>{STATUS_LABEL[status] ?? status}</Text>
          {unsynced && <Text style={[st.chip, st.chipPending]}>Not synced</Text>}
        </View>
      </View>
      <StarButton starred={starred} onPress={() => void store.star("survey", room.meta.id, !starred).catch(() => {})} />
    </Pressable>
  );
}

const st = themed(() => StyleSheet.create({
  newBtn: { flexDirection: "row", alignItems: "center", gap: space[2], height: size["control-lg"], paddingHorizontal: space[5], borderRadius: radius.full, backgroundColor: colors.brand },
  newText: { fontSize: type.subhead, fontWeight: weight.semibold, color: colors.onBrand },
  section: { fontSize: type.footnote, fontWeight: weight.semibold, color: colors.textMuted, marginTop: space[4], marginBottom: space[3] },
  row: { flexDirection: "row", alignItems: "center", gap: space[4], backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[4], marginBottom: space[3] },
  tile: { width: size["tile-lg"], height: size["tile-lg"], borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: colors.sketchIcon },
  name: { fontSize: type.body, fontWeight: weight.semibold, color: colors.text },
  sub: { fontSize: type.footnote, color: colors.textMuted, marginTop: space[1] },
  chips: { flexDirection: "row", gap: space[2], marginTop: space[3] },
  chip: { fontSize: type.caption2, fontWeight: weight.medium, color: colors.textMuted, backgroundColor: colors.surfaceSubtle, borderRadius: radius.full, paddingHorizontal: space[3], paddingVertical: space[1], overflow: "hidden" },
  chipReview: { color: colors.brand, backgroundColor: colors.brandSoft },
  chipPending: { color: colors.warning, backgroundColor: colors.dangerSoft },
}));
