import { router } from "expo-router";
import { useMemo } from "react";
import { sketchSvg } from "@signal/report";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { EmptyState } from "../../components/EmptyState";
import { Icon } from "../../components/Icon";
import { FileCard, SKETCH_THUMB } from "../../components/FileCard";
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
  const { width } = useWindowDimensions();
  const cardW = width - space[5] * 2;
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
      <ScrollView
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void store.sync()} />}
        contentContainerStyle={{ paddingHorizontal: space[5], paddingBottom: space[7], flexGrow: 1 }}
      >
        {sections.length === 0 && loaded ? (
          <EmptyState icon="sketch" title="No sketches in progress" text="Start a new sketch with +, or open a room from Projects. Sketches you work on show up here." />
        ) : null}
        {sections.map((section) => (
          <View key={section.title}>
            <Text style={[st.section, section !== sections[0] && st.sectionNext]}>{section.title}</Text>
            <View style={st.cards}>
              {section.data.map((room) => (
                <SketchCard key={room.meta.id} room={room} width={cardW} starred={starredIds.has(room.meta.id)} project={store.projectName(room.meta.projectId)} />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

/** A sketch as the same card the project screen shows; the grey line names its room and project, as the web's Recent cards. */
function SketchCard({ room, starred, project, width }: { room: LocalRoom; starred: boolean; project: string; width: number }) {
  const store = useStoreApi();
  // "Not synced" only when it can't sync right now (offline or failed), never while a sync is just on its way.
  const stuck = useStore((s) => s.sync.state === "offline" || s.sync.state === "error");
  const unsynced = stuck && (room.dirty || room.pendingCreate || !!room.pendingStatus);
  const survey = room.survey;
  return (
    <FileCard
      kind="sketch"
      name={room.meta.sketchName || "Sketch"}
      sub={[room.meta.name, project].filter(Boolean).join(" · ")}
      plan={survey && (survey.areas.length || survey.objects.length) ? sketchSvg(survey, SKETCH_THUMB) : ""}
      empty="No sketch yet"
      width={width}
      starred={starred}
      onStar={() => void store.star("survey", room.meta.id, !starred).catch(() => {})}
      onPress={() => router.push(`/room/${room.meta.id}`)}
      pending={unsynced}
    />
  );
}

const st = themed(() => StyleSheet.create({
  newBtn: { width: size["control-xl"], height: size["control-xl"], borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  section: { fontSize: type.footnote, fontWeight: weight.semibold, color: colors.textMuted, marginBottom: space[4] },
  sectionNext: { marginTop: space[7] },
  cards: { flexDirection: "row", flexWrap: "wrap", gap: space[4] },
}));
