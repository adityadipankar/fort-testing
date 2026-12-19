import { Pressable, StyleSheet, Text, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { colors, radius, size, space, themed, type, weight } from "../theme";
import { Icon } from "./Icon";
import { StarButton } from "./ProjectCard";

/** "just now", "5 min ago", "3 h ago", "2 days ago", then a date (as the web's ago()). */
export function ago(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} ${days === 1 ? "day" : "days"} ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/**
 * A file in a project, as the web gallery's card: a 3:2 preview on top, then the
 * kind tile, name and a grey line (CardFoot). The star sits over the preview.
 */
export function FileCard({
  kind,
  name,
  sub,
  plan,
  empty,
  width,
  starred,
  onStar,
  onPress,
  pending,
}: {
  kind: "sketch" | "flowmap";
  name: string;
  sub: string;
  /** The preview as an SVG string; "" draws the empty label. */
  plan: string;
  empty: string;
  width: number;
  starred: boolean;
  onStar: () => void;
  onPress: () => void;
  /** Shows "Not synced" under the name. */
  pending?: boolean;
}) {
  const sheetH = Math.round((width * 2) / 3);
  return (
    <Pressable style={[st.card, { width }]} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${kind === "sketch" ? "Sketch" : "Flowmap"} ${name}`}>
      <View style={[st.sheet, { height: sheetH }]}>
        {plan ? <SvgXml xml={plan} width="100%" height="100%" /> : <Text style={st.empty}>{empty}</Text>}
        <View style={st.starWrap}>
          <StarButton starred={starred} onPress={onStar} />
        </View>
      </View>
      <View style={st.foot}>
        <View style={[st.tile, kind === "sketch" ? st.sketchTile : st.flowTile]}>
          <Icon name={kind === "sketch" ? "sketch" : "flowmap"} size={size["icon-sm"]} color={kind === "sketch" ? colors.onSketchTile : colors.onStageTile} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.name} numberOfLines={1}>
            {name}
          </Text>
          <Text style={st.sub} numberOfLines={1}>
            {sub}
          </Text>
          {pending ? <Text style={st.pending}>Not synced</Text> : null}
        </View>
      </View>
    </Pressable>
  );
}

const st = themed(() => StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: "hidden" },
  sheet: { backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  empty: { fontSize: type.caption, color: colors.textFaint },
  starWrap: { position: "absolute", top: space[1], right: space[1] },
  foot: { flexDirection: "row", alignItems: "center", gap: space[3], padding: space[4] },
  tile: { width: size["tile-md"], height: size["tile-md"], borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  sketchTile: { backgroundColor: colors.sketchTile, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  flowTile: { backgroundColor: colors.flowTile },
  name: { fontSize: type.subhead, fontWeight: weight.medium, color: colors.text },
  sub: { fontSize: type.caption, color: colors.textMuted, marginTop: space[1] },
  pending: { alignSelf: "flex-start", fontSize: type.caption2, fontWeight: weight.medium, color: colors.warning, backgroundColor: colors.dangerSoft, borderRadius: radius.full, paddingHorizontal: space[3], paddingVertical: space[1], marginTop: space[2], overflow: "hidden" },
}));
