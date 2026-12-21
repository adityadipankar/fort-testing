import { Text, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { colors as tokenColors } from "@signal/tokens";
import { colors, currentScheme, sans, space, tracking, weight } from "../theme";

/** Aditya's mark, 24×24: five concentric cable lines, white on the brand green square. */
export const MARK_PATH =
  "M21 4.13672H12.2842C7.78453 4.13672 4.13672 7.78456 4.13672 12.2842V21H3V12.2842C3 7.15671 7.15667 3 12.2842 3H21V4.13672ZM21 6.97949H12.2842C9.35426 6.97949 6.97866 9.35432 6.97852 12.2842V21H5.46289V12.2842C5.46303 8.51718 8.51712 5.46387 12.2842 5.46387H21V6.97949ZM21 8.11523H12.2842C9.98208 8.11529 8.11621 9.98208 8.11621 12.2842V21H7.3584V12.2842C7.3584 9.56352 9.56351 7.35748 12.2842 7.35742H21V8.11523ZM21 9.44141H12.2842C10.7147 9.44143 9.44263 10.7138 9.44238 12.2832V20.999H8.30566V12.2832C8.30591 10.0859 10.0869 8.30471 12.2842 8.30469H21V9.44141ZM21 5.08301H12.2842C8.30774 5.08301 5.08398 8.3068 5.08398 12.2832V20.998H4.32617V12.2832C4.32617 7.88823 7.88917 4.3252 12.2842 4.3252H21V5.08301Z";
/** The mark's square and lines: the logo-tile / logo-lines tokens, same as the web app. */
const MARK = { light: tokenColors("light"), dark: tokenColors("dark") };

/**
 * The Rigg mark: an "r" drawn as the rounded corner of a square, in white
 * cable lines on the brand green square. Same drawing as the web app's.
 */
export function BrandMark({
  size = 32,
  corner = 0,
  padding,
}: {
  size?: number;
  /** Corner radius on screen, from the radius ramp. */
  corner?: number;
  /** Room between the "r" and the square's edge on screen, from the space ramp (default: as drawn, 3/24 of the square). */
  padding?: number;
}) {
  const rx = (corner * 24) / size;
  // The lines span 3..21 of the 24-unit square: scale them about the centre to leave `padding` each side.
  const inset = padding === undefined ? 1 : (size - 2 * padding) / ((size * 18) / 24);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect width={24} height={24} rx={rx} ry={rx} fill={MARK[currentScheme()]["logo-tile"]} />
      <Path d={MARK_PATH} fill={MARK[currentScheme()]["logo-lines"]} transform={inset === 1 ? undefined : `translate(${12 * (1 - inset)} ${12 * (1 - inset)}) scale(${inset})`} />
    </Svg>
  );
}
export function BrandLockup({ size = 32 }: { size?: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
      <BrandMark size={size} />
      <Text style={{ fontFamily: sans, fontSize: size * 0.62, color: colors.text, letterSpacing: tracking.tight }}>
        <Text style={{ fontWeight: weight.bold }}>Rigg</Text> Survey
      </Text>
    </View>
  );
}
