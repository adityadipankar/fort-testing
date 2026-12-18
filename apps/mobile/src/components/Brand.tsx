import { Text, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { colors, palettes } from "../theme";

const ACCENT = "#29d69c";
const ON_BRAND = "#f9fbfa";

/** The Rigg mark: a cable routed between three nodes. Same drawing as the web app's. */
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Rect width={32} height={32} rx={8} fill={palettes.light.brand} />
      <Path d="M10 9.5v13M10 9.5h6.5a4.5 4.5 0 0 1 0 9H10M16.5 18.5l5.5 4" fill="none" stroke={ON_BRAND} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={10} cy={9.5} r={2.4} fill={ON_BRAND} />
      <Circle cx={10} cy={22.5} r={2.4} fill={ON_BRAND} />
      <Circle cx={22} cy={22.5} r={2.4} fill={ACCENT} />
    </Svg>
  );
}

export function BrandLockup({ size = 32 }: { size?: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <BrandMark size={size} />
      <Text style={{ fontSize: size * 0.62, color: colors.text, letterSpacing: -0.3 }}>
        <Text style={{ fontWeight: "700" }}>Rigg</Text> Survey
      </Text>
    </View>
  );
}
