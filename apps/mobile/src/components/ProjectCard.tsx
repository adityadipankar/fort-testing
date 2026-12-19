import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useStore, useStoreApi } from "../lib/StoreContext";
import type { Project } from "../lib/types";
import { colors, line, radius, size, space, themed, type, weight } from "../theme";
import { Icon } from "./Icon";

/** A project in a list: tap to open it, star to keep it in Favorites. `from` names the tab for its Back button. */
export function ProjectCard({ project, from, shared = false }: { project: Project; from: string; shared?: boolean }) {
  const store = useStoreApi();
  const starred = useStore((s) => s.files.starredProjects.includes(project.id));
  return (
    <Pressable style={st.card} onPress={() => router.push({ pathname: "/project/[id]", params: { id: project.id, from } })}>
      <View style={{ flex: 1 }}>
        <Text style={st.cardTitle}>{project.name}</Text>
        <Text style={st.cardSub}>{[project.client, project.site].filter(Boolean).join(" · ")}</Text>
        {shared && (
          <View style={st.sharedTag}>
            <Icon name="users" size={size["icon-xs"]} color={colors.textMuted} />
            <Text style={st.sharedText}>Shared with you</Text>
          </View>
        )}
      </View>
      <StarButton starred={starred} onPress={() => void store.star("project", project.id, !starred).catch(() => {})} />
      <Icon name="chevron" size={size["icon-sm"]} color={colors.textFaint} />
    </Pressable>
  );
}

export function StarButton({ starred, onPress }: { starred: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={space[3]} style={st.star} accessibilityRole="button" accessibilityLabel={starred ? "Remove from Favorites" : "Add to Favorites"} accessibilityState={{ selected: starred }}>
      <Icon name="star" size={size["icon-md"]} color={starred ? colors.starOn : colors.textFaint} filled={starred} />
    </Pressable>
  );
}

export const st = themed(() => StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: space[4], backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: space[5], paddingVertical: space[6], marginBottom: space[4] },
  cardTitle: { fontSize: type.body, fontWeight: weight.semibold, color: colors.text },
  cardSub: { fontSize: type.footnote, color: colors.textMuted, marginTop: space[1] },
  star: { width: size["control-md"], height: size["control-md"], alignItems: "center", justifyContent: "center" },
  sharedTag: { flexDirection: "row", alignItems: "center", gap: space[2], marginTop: space[2] },
  sharedText: { fontSize: type.caption, color: colors.textMuted },
  empty: { color: colors.textMuted, textAlign: "center", lineHeight: line.subhead, paddingHorizontal: space[7] },
}));
