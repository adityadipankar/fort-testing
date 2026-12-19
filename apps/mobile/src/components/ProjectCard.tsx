import { router } from "expo-router";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useStore, useStoreApi } from "../lib/StoreContext";
import type { Project } from "../lib/types";
import { colors, line, radius, size, space, themed, type, weight } from "../theme";
import { ago } from "../lib/labels";
import { Icon } from "./Icon";

/**
 * A project in the grid, as the web dashboard's project card: the project tile on
 * the first row, then the name, the client and "Edited 2 h ago", with the star at the
 * top right. `from` names the tab for its Back button.
 */
export function ProjectCard({ project, from, shared = false }: { project: Project & { editedAt?: string }; from: string; shared?: boolean }) {
  const store = useStoreApi();
  const starred = useStore((s) => s.files.starredProjects.includes(project.id));
  const edited = project.editedAt ?? project.updatedAt;
  // Two to a row (the web grid on a phone); a lone card keeps its column width.
  const { width } = useWindowDimensions();
  const cardW = Math.floor((width - space[5] * 2 - space[4]) / 2);
  return (
    <Pressable style={[st.card, { width: cardW }]} onPress={() => router.push({ pathname: "/project/[id]", params: { id: project.id, from } })} accessibilityRole="button" accessibilityLabel={project.name}>
      <View style={st.top}>
        <View style={st.tile}>
          <Icon name="folder" size={size["icon-md"]} color={colors.onStageTile} />
        </View>
        <StarButton starred={starred} onPress={() => void store.star("project", project.id, !starred).catch(() => {})} />
      </View>
      <Text style={st.cardTitle} numberOfLines={2}>
        {project.name}
      </Text>
      {project.client || project.site ? (
        <Text style={st.cardSub} numberOfLines={1}>
          {project.client || project.site}
        </Text>
      ) : null}
      {edited ? <Text style={st.cardSub}>Edited {ago(edited)}</Text> : null}
      {shared && (
        <View style={st.sharedTag}>
          <Icon name="users" size={size["icon-xs"]} color={colors.textMuted} />
          <Text style={st.sharedText}>Shared with you</Text>
        </View>
      )}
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
  card: { gap: space[2], backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, padding: space[5] },
  top: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", marginBottom: space[4] },
  /** The web project tile (KindTile kind="project", size lg): folder on the project amber. */
  tile: { width: size["tile-md"], height: size["tile-md"], borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: colors.projectTile },
  cardTitle: { fontSize: type.body, fontWeight: weight.semibold, color: colors.text },
  cardSub: { fontSize: type.footnote, color: colors.textMuted, marginTop: space[1] },
  star: { width: size["control-md"], height: size["control-md"], alignItems: "center", justifyContent: "center" },
  sharedTag: { flexDirection: "row", alignItems: "center", gap: space[2], marginTop: space[2] },
  sharedText: { fontSize: type.caption, color: colors.textMuted },
  empty: { color: colors.textMuted, textAlign: "center", lineHeight: line.subhead, paddingHorizontal: space[7] },
}));
