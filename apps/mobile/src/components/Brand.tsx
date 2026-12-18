import { Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { colors, currentScheme } from "../theme";

const PATH = "M9.5 28V16.5A7 7 0 0 1 16.5 9.5H28";
const JACKET = { light: "#2457d6", dark: "#3d74f5" };
const INSULATION = "#ff6b1a";
const CORE = "#c8773a";

/**
 * The Rigg mark: an "r" drawn as the rounded corner of a square, made of a
 * cable cut along its length (blue jacket, orange insulation, copper core).
 * Same drawing as the web app's.
 */
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Path d={PATH} fill="none" stroke={JACKET[currentScheme()]} strokeWidth={11} />
      <Path d={PATH} fill="none" stroke={INSULATION} strokeWidth={7} />
      <Path d={PATH} fill="none" stroke={CORE} strokeWidth={3} />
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
