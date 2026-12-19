import { colors as tokenColors } from "@signal/tokens";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, Platform, StyleSheet } from "react-native";
import Svg, { ClipPath, Defs, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { motion, opacity, space } from "../theme";
import { MARK_PATH } from "./Brand";
import { SURVEY_WORDMARK } from "./wordmark";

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
/** If the app is still loading this long after the shine, a small loader appears, so fast launches never see one. */
const LOADER_AFTER_MS = MIN_SHOW_MS + 600;

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** The wordmark under the mark: a little wider than the mark, one mark-gap below it. */
const [WX, WY, WW, WH] = SURVEY_WORDMARK.viewBox.split(" ").map(Number);
const WORD_W = MARK * 1.4;
const WORD_H = (WORD_W * WH) / WW;
const WORD_GAP = space[7];

/**
 * The launch screen: the Rigg mark centred on its own green with the Rigg
 * Survey wordmark fading in below it, a soft shine sweeps across both once, then it fades into the first screen (the Sketches
 * tab when signed in, otherwise Sign in). No shine with Reduce Motion on.
 */
export function Splash({ ready }: { ready: boolean }) {
  const [shownAt] = useState(() => Date.now());
  const [gone, setGone] = useState(false);
  const [screen] = useState(() => new Animated.Value(1));
  // The shine band's left edge, in the mark's 24-unit box: from off the left to off the right.
  const [shine] = useState(() => new Animated.Value(-10));
  const native = Platform.OS !== "web";
  const [loader] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (ready) return;
    const t = setTimeout(() => Animated.timing(loader, { toValue: 1, duration: motion.normal, useNativeDriver: native }).start(), LOADER_AFTER_MS);
    return () => clearTimeout(t);
  }, [ready, loader, native]);
  // The native launch screen shows the mark alone, so the wordmark fades in under it.
  const [word] = useState(() => new Animated.Value(0));
  // The same sweep carried on across the wordmark, in its own units.
  const wordShine = shine.interpolate({ inputRange: [-10, 30], outputRange: [WX - WW * 0.4, WX + WW + WW * 0.1] });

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
    Animated.timing(word, { toValue: 1, duration: motion.normal, easing: Easing.out(Easing.quad), useNativeDriver: native }).start();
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
      <Animated.View style={[st.word, { opacity: word }]}>
        <Svg width={WORD_W} height={WORD_H} viewBox={SURVEY_WORDMARK.viewBox} accessibilityLabel="Rigg Survey">
          <Defs>
            <ClipPath id="word">
              {SURVEY_WORDMARK.paths.map((d) => (
                <Path key={d} d={d} />
              ))}
            </ClipPath>
            <LinearGradient id="wordShine" x1="0" y1="0" x2="1" y2="0.4">
              <Stop offset="0" stopColor={LOGO["logo-lines"]} stopOpacity={0} />
              <Stop offset="0.5" stopColor={LOGO["logo-lines"]} stopOpacity={1} />
              <Stop offset="1" stopColor={LOGO["logo-lines"]} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {SURVEY_WORDMARK.paths.map((d) => (
            <Path key={d} d={d} fill={LOGO["logo-lines"]} fillOpacity={opacity.soft} />
          ))}
          <G clipPath="url(#word)">
            <AnimatedRect x={wordShine} y={WY} width={WW * 0.3} height={WH} fill="url(#wordShine)" />
          </G>
        </Svg>
      </Animated.View>
      {/* Only when loading runs long: restoring the session or the first sync. */}
      <Animated.View style={[st.loader, { opacity: loader }]} accessibilityElementsHidden={!ready}>
        <ActivityIndicator color={LOGO["logo-lines"]} accessibilityLabel="Loading" />
      </Animated.View>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  root: { backgroundColor: LOGO["logo-tile"], alignItems: "center", justifyContent: "center", zIndex: 100 },
  // Below the centred mark, without moving it from where the native launch screen drew it.
  word: { position: "absolute", top: "50%", marginTop: MARK / 2 + WORD_GAP },
  loader: { position: "absolute", top: "50%", marginTop: MARK / 2 + WORD_GAP + WORD_H + space[9] },
});
