import { colors as tokenColors } from "@signal/tokens";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, PixelRatio, StyleSheet, useWindowDimensions } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { motion, opacity, size, space } from "../theme";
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
const LINE = LOGO["logo-lines"];

/** The wordmark under the mark: a little wider than the mark, one mark-gap below it. */
const [, , WW, WH] = SURVEY_WORDMARK.viewBox.split(" ").map(Number);
const WORD_W = MARK * 1.4;
const WORD_H = (WORD_W * WH) / WW;
const WORD_GAP = space[7];

/**
 * The R drawn from the grid: dots fill the screen one R-stem apart, a line runs
 * from dot to dot around the R's outline, the R fills in from it, the grid goes,
 * and the name appears. Every beat is a step of the motion ramp.
 */
const BEAT = {
  markOut: [0, motion.slow],
  grid: [0, motion.spin],
  trace: [motion.slow, motion.slow + motion.draw],
  fill: [motion.slow + motion.draw, motion.slow + motion.draw + motion.spin],
  gridOut: [motion.slow + motion.draw + motion.slow, motion.slow + motion.draw + motion.slow + motion.spin],
  word: [motion.slow + motion.draw + motion.spin, motion.slow + motion.draw + motion.spin * 2],
} as const;
const TOTAL = BEAT.word[1];
/** The mark and wordmark stay a moment before the first screen fades in (about 4 s in all). */
const HOLD = motion.spin;
/** If the app is still loading this long after, a small loader appears, so fast launches never see one. */
const LOADER_AFTER_MS = TOTAL + HOLD + 600;

/** The mark's 24-unit box at its splash size. */
const UNIT = MARK / 24;
/** Where the R's stem and bar start and how wide they are, in the mark's units. */
const EDGE = 3;
const STEM = 9.44141 - EDGE;
/**
 * Grid pitch: exactly the R's stem, with a dot on the R's outer corner, so both
 * edges of the stem and both edges of the bar run along lines of dots.
 */
const PITCH = STEM * UNIT;
/** The R's outline in the mark's units: up the stem, round the outer bend, along the top, back round the inner bend. */
const OUTER_R = 12.2842 - 3;
const INNER_R = 12.2842 - 9.44141;
const OUTLINE = `M3 21 V12.2842 A${OUTER_R} ${OUTER_R} 0 0 1 12.2842 3 H21 V9.44141 H12.2842 A${INNER_R} ${INNER_R} 0 0 0 9.44141 12.2842 V21 Z`;
const OUTLINE_LEN = 4 * (21 - 12.2842) + 2 * (9.44141 - 3) + (Math.PI / 2) * (OUTER_R + INNER_R);

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * The launch screen. The native splash shows the mark; the in-app one draws it
 * again from a dot grid (about four seconds), then shows the Rigg Survey wordmark
 * and fades into the first screen (Sketches when signed in, otherwise Sign in).
 * With Reduce Motion on it shows the mark and wordmark only.
 */
export function Splash({ ready }: { ready: boolean }) {
  const { width, height } = useWindowDimensions();
  const [shownAt] = useState(() => Date.now());
  const [gone, setGone] = useState(false);
  const [screen] = useState(() => new Animated.Value(1));
  const [t] = useState(() => new Animated.Value(0));
  const [loader] = useState(() => new Animated.Value(0));
  const [minShow, setMinShow] = useState(TOTAL + HOLD);

  useEffect(() => {
    if (ready) return;
    const id = setTimeout(() => Animated.timing(loader, { toValue: 1, duration: motion.normal, useNativeDriver: true }).start(), LOADER_AFTER_MS);
    return () => clearTimeout(id);
  }, [ready, loader]);

  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(
      () => Animated.timing(screen, { toValue: 0, duration: motion.slow, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start(() => setGone(true)),
      Math.max(0, minShow - (Date.now() - shownAt)),
    );
    return () => clearTimeout(id);
  }, [ready, screen, shownAt, minShow]);

  const start = () => {
    void SplashScreen.hideAsync().catch(() => {});
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (reduce) {
          t.setValue(TOTAL);
          setMinShow(motion.spin);
          return;
        }
        Animated.timing(t, { toValue: TOTAL, duration: TOTAL, easing: Easing.linear, useNativeDriver: false }).start();
      });
  };

  /** A value that runs from `from` to `to` during one beat, eased out. */
  const during = ([a, b]: readonly [number, number], from: number, to: number, ease = Easing.out(Easing.cubic)) =>
    t.interpolate({ inputRange: [a, b], outputRange: [from, to], easing: ease, extrapolate: "clamp" });

  // The mark's top-left, on a whole device pixel, and the grid measured from it, so the R sits on the dots exactly.
  const left = PixelRatio.roundToNearestPixel((width - MARK) / 2);
  const top = PixelRatio.roundToNearestPixel((height - MARK) / 2);
  const dots = useMemo(() => {
    const ox = left + EDGE * UNIT;
    const oy = top + EDGE * UNIT;
    const out: [number, number][] = [];
    for (let x = ox - Math.ceil(ox / PITCH) * PITCH; x <= width; x += PITCH)
      for (let y = oy - Math.ceil(oy / PITCH) * PITCH; y <= height; y += PITCH) out.push([x, y]);
    return out;
  }, [width, height, left, top]);
  const gridOpacity = t.interpolate({
    inputRange: [BEAT.grid[0], BEAT.grid[1], BEAT.gridOut[0], BEAT.gridOut[1]],
    outputRange: [0, opacity.muted, opacity.muted, 0],
    extrapolate: "clamp",
  });

  if (gone) return null;
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, st.root, { opacity: screen }]}
      pointerEvents={ready ? "none" : "auto"}
      onLayout={start}
      accessibilityLabel="Rigg Survey is starting"
    >
      <StatusBar style="light" />

      {/* The grid, across the screen, one R-stem apart and lined up with the mark. */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: gridOpacity }]} pointerEvents="none">
        <Svg width={width} height={height}>
          {dots.map(([x, y]) => (
            <Circle key={`${x}-${y}`} cx={x} cy={y} r={size["status-dot"] / 4} fill={LINE} />
          ))}
        </Svg>
      </Animated.View>

      {/* The mark: it hands over to the grid, is traced dot to dot, then fills in. */}
      <Animated.View style={[st.mark, { left, top }]} pointerEvents="none">
        <Svg width={MARK} height={MARK} viewBox="0 0 24 24">
          <AnimatedPath
            d={OUTLINE}
            fill="none"
            stroke={LINE}
            strokeWidth={1.5 / UNIT}
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray={[OUTLINE_LEN, OUTLINE_LEN]}
            strokeDashoffset={during(BEAT.trace, OUTLINE_LEN, 0, Easing.inOut(Easing.cubic))}
            strokeOpacity={t.interpolate({ inputRange: [BEAT.trace[0], BEAT.fill[0], BEAT.fill[1]], outputRange: [1, 1, 0], extrapolate: "clamp" })}
          />
          <AnimatedPath
            d={MARK_PATH}
            fill={LINE}
            fillOpacity={t.interpolate({ inputRange: [0, BEAT.markOut[1], BEAT.fill[0], BEAT.fill[1]], outputRange: [1, 0, 0, 1], extrapolate: "clamp" })}
          />
        </Svg>
      </Animated.View>

      <Animated.View style={[st.word, { opacity: during(BEAT.word, 0, 1), transform: [{ translateY: during(BEAT.word, space[3], 0) }] }]}>
        <Svg width={WORD_W} height={WORD_H} viewBox={SURVEY_WORDMARK.viewBox} accessibilityLabel="Rigg Survey">
          {SURVEY_WORDMARK.paths.map((d) => (
            <Path key={d} d={d} fill={LINE} fillOpacity={opacity.soft} />
          ))}
        </Svg>
      </Animated.View>

      {/* Only when loading runs long: restoring the session or the first sync. */}
      <Animated.View style={[st.loader, { opacity: loader }]} accessibilityElementsHidden={!ready}>
        <ActivityIndicator color={LINE} accessibilityLabel="Loading" />
      </Animated.View>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  root: { backgroundColor: LOGO["logo-tile"], alignItems: "center", justifyContent: "center", zIndex: 100 },
  mark: { position: "absolute", width: MARK, height: MARK },
  // Below the centred mark, without moving it from where the native launch screen drew it.
  word: { position: "absolute", top: "50%", marginTop: MARK / 2 + WORD_GAP },
  loader: { position: "absolute", top: "50%", marginTop: MARK / 2 + WORD_GAP + WORD_H + space[9] },
});
