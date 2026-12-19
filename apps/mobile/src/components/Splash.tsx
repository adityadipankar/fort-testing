import { colors as tokenColors } from "@signal/tokens";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet } from "react-native";
import Svg, { ClipPath, Defs, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { motion, opacity } from "../theme";
import { MARK_PATH } from "./Brand";

// Keep the native splash (the mark's lines on the brand green, app.json) up
// until the in-app splash below has drawn the same lines in the same place.
void SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: motion.normal, fade: true });

/** Same width as the native splash image (app.json, expo-splash-screen imageWidth). */
const MARK = 144;
/** The splash is the logo tile itself: its green fills the screen, in light and dark. */
const LOGO = tokenColors("light");
/** Long enough for the shine to cross the mark once. */
const MIN_SHOW_MS = motion.spin + motion.slow;

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/**
 * The launch screen: the Rigg mark centred on its own green, a soft shine
 * sweeps across it once, then it fades into the first screen (the Sketches
 * tab when signed in, otherwise Sign in). No shine with Reduce Motion on.
 */
export function Splash({ ready }: { ready: boolean }) {
  const [shownAt] = useState(() => Date.now());
  const [gone, setGone] = useState(false);
  const [screen] = useState(() => new Animated.Value(1));
  // The shine band's left edge, in the mark's 24-unit box: from off the left to off the right.
  const [shine] = useState(() => new Animated.Value(-10));
  const native = Platform.OS !== "web";

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(
      () =>
        Animated.timing(screen, { toValue: 0, duration: motion.slow, easing: Easing.inOut(Easing.quad), useNativeDriver: native }).start(() => setGone(true)),
      Math.max(0, MIN_SHOW_MS - (Date.now() - shownAt)),
    );
    return () => clearTimeout(t);
  }, [ready, screen, shownAt, native]);

  const start = () => {
    void SplashScreen.hideAsync().catch(() => {});
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (reduce) return;
        Animated.timing(shine, { toValue: 30, duration: motion.spin, delay: motion.normal, easing: Easing.inOut(Easing.quad), useNativeDriver: false }).start();
      });
  };

  if (gone) return null;
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, st.root, { opacity: screen }]}
      pointerEvents={ready ? "none" : "auto"}
      onLayout={start}
      accessibilityLabel="Rigg Survey is starting"
    >
      <StatusBar style="light" />
      <Svg width={MARK} height={MARK} viewBox="0 0 24 24">
        <Defs>
          <ClipPath id="mark">
            <Path d={MARK_PATH} />
          </ClipPath>
          {/* A soft diagonal band of light, brightest in the middle. */}
          <LinearGradient id="shine" x1="0" y1="0" x2="1" y2="0.4">
            <Stop offset="0" stopColor={LOGO["logo-lines"]} stopOpacity={0} />
            <Stop offset="0.5" stopColor={LOGO["logo-lines"]} stopOpacity={1} />
            <Stop offset="1" stopColor={LOGO["logo-lines"]} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {/* Lines a touch soft, so the shine can brighten them to full white as it passes. */}
        <Path d={MARK_PATH} fill={LOGO["logo-lines"]} fillOpacity={opacity.soft} />
        <G clipPath="url(#mark)">
          <AnimatedRect x={shine} y={0} width={8} height={24} fill="url(#shine)" />
        </G>
      </Svg>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  root: { backgroundColor: LOGO["logo-tile"], alignItems: "center", justifyContent: "center", zIndex: 100 },
});
