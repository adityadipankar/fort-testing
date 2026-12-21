import { StyleSheet, Text, View } from "react-native";
import { colors, line, radius, sans, size, space, themed, type, weight } from "../theme";
import { Icon, type IconName } from "./Icon";

/** An empty list: an icon tile, a bold line and a sentence, as on the dashboard. */
export function EmptyState({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <View style={st.wrap}>
      <View style={st.tile}>
        <Icon name={icon} size={size["icon-lg"]} color={colors.textMuted} />
      </View>
      <Text style={st.title}>{title}</Text>
      <Text style={st.text}>{text}</Text>
    </View>
  );
}

const st = themed(() => StyleSheet.create({
  wrap: { alignItems: "center", marginTop: space[11], paddingHorizontal: space[7], gap: space[3] },
  tile: { width: size["tile-lg"], height: size["tile-lg"], borderRadius: radius.lg, backgroundColor: colors.surfaceSubtle, alignItems: "center", justifyContent: "center", marginBottom: space[2] },
  title: { fontFamily: sans, fontSize: type.callout, fontWeight: weight.semibold, color: colors.text, textAlign: "center" },
  text: { fontFamily: sans, fontSize: type.subhead, lineHeight: line.subhead, color: colors.textMuted, textAlign: "center" },
}));
