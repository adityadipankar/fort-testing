import { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { EmptyState } from "../../components/EmptyState";
import { ProjectCard, st as cardSt } from "../../components/ProjectCard";
import { usePullSync } from "../../components/SyncBadge";
import { TabHeader } from "../../components/TabHeader";
import { useCardGrid } from "../../lib/layout";
import { useStore } from "../../lib/StoreContext";
import { useTheme } from "../../lib/ThemeContext";
import { colors, radius, sans, size, space, themed, type, weight } from "../../theme";

type Filter = "all" | "shared";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "shared", label: "Shared with me" },
];

/** Every project on this device: the team's, and those other teams shared (filter: Shared with me). */
export default function ProjectsScreen() {
  useTheme(); // re-render with the new colours when the scheme changes
  const projects = useStore((s) => s.projects);
  const shared = useStore((s) => s.shared);
  const loaded = useStore((s) => s.loaded);
  const pull = usePullSync();
  const { columns, width: cardW } = useCardGrid();
  const [filter, setFilter] = useState<Filter>("all");
  const sharedIds = new Set(shared.map((p) => p.id));
  const list = filter === "shared" ? shared : [...projects, ...shared.filter((p) => !projects.some((o) => o.id === p.id))];

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <TabHeader title="Projects" />
      <View style={st.segments} accessibilityRole="radiogroup">
        {FILTERS.map((f) => {
          const on = filter === f.value;
          return (
            <Pressable key={f.value} onPress={() => setFilter(f.value)} style={[st.segment, on && st.segmentOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
              <Text style={[st.segmentText, on && st.segmentTextOn]}>
                {f.label}
                {f.value === "shared" && shared.length ? ` (${shared.length})` : ""}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <FlatList
        // A FlatList can't change its number of columns: a turned iPad gets a new one.
        key={columns}
        numColumns={columns}
        columnWrapperStyle={columns > 1 ? { gap: space[4] } : undefined}
        data={list}
        keyExtractor={(p) => p.id}
        refreshControl={pull.refreshControl}
        ListHeaderComponent={pull.header}
        contentContainerStyle={{ paddingHorizontal: space[5], paddingBottom: space[7], flexGrow: 1, gap: space[4] }}
        ListEmptyComponent={
          !loaded ? undefined : filter === "shared" ? (
            <EmptyState icon="users" title="Nothing shared with you yet" text="Projects from other teams show up here when someone invites you by email or sends you a link to one." />
          ) : (
            <Text style={[cardSt.empty, { marginTop: space[9] }]}>No projects yet. Start one with New sketch, or create one in RiggStudio on the web, then pull down here to sync it.</Text>
          )
        }
        renderItem={({ item }) => <ProjectCard project={item} from="Projects" shared={sharedIds.has(item.id)} width={cardW} />}
      />
    </View>
  );
}

const st = themed(() => StyleSheet.create({
  segments: { maxWidth: size["form-w"], flexDirection: "row", backgroundColor: colors.surfaceSubtle, borderRadius: radius.md, padding: space[1], gap: space[1], marginHorizontal: space[5], marginBottom: space[4] },
  segment: { flex: 1, height: size["dock-btn"], borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: colors.segmentOn },
  segmentText: { fontFamily: sans, fontSize: type.label, color: colors.textMuted },
  segmentTextOn: { color: colors.text, fontWeight: weight.semibold },
}));
