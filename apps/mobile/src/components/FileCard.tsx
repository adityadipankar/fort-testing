import { Pressable, StyleSheet, Text, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { colors, radius, sans, size, space, themed, type, weight } from "../theme";
import { Icon } from "./Icon";
import { StarButton } from "./ProjectCard";
export { ago } from "../lib/labels";

/** Plan previews are drawn at this size and scaled into the 3:2 sheet. */
export const SKETCH_THUMB = { width: size["m-thumb-w"], height: size["m-thumb-h"] } as const;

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
  empty: { fontFamily: sans, fontSize: type.caption, color: colors.textFaint },
  starWrap: { position: "absolute", top: space[1], right: space[1] },
  foot: { flexDirection: "row", alignItems: "center", gap: space[3], padding: space[4] },
  tile: { width: size["tile-md"], height: size["tile-md"], borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  sketchTile: { backgroundColor: colors.sketchTile, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  flowTile: { backgroundColor: colors.flowTile },
  name: { fontFamily: sans, fontSize: type.subhead, fontWeight: weight.medium, color: colors.text },
  sub: { fontFamily: sans, fontSize: type.caption, color: colors.textMuted, marginTop: space[1] },
  pending: { alignSelf: "flex-start", fontFamily: sans, fontSize: type.caption2, fontWeight: weight.medium, color: colors.warning, backgroundColor: colors.dangerSoft, borderRadius: radius.full, paddingHorizontal: space[3], paddingVertical: space[1], marginTop: space[2], overflow: "hidden" },
}));
