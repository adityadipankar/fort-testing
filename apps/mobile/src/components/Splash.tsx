import { colors as tokenColors } from "@signal/tokens";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, PixelRatio, StyleSheet, useWindowDimensions } from "react-native";
import Svg, { Circle, G, Path } from "react-native-svg";
import { motion, opacity, size, space } from "../theme";
import { MARK_PATH } from "./Brand";
import { SURVEY_WORDMARK } from "./wordmark";

// Keep the native splash (plain brand green, app.json) up until the in-app
// splash below is on screen, on the same green, so the R first appears traced.
void SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: motion.normal, fade: true });

/** The mark's size on the splash. */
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
 * The R built on a grid, like a drawing: the dots come in row by row from the
 * top, each row flashing a little before it settles; four faint guide lines are
 * ruled one after another along the R's stem and bar (two down, two across);
 * the R is traced along them and filled in; the guides go, then the dots, and
 * the name appears. Every beat is a step of the motion ramp.
 */
const BEAT = {
  rows: [0, motion.spin],
  guides: [motion.spin - motion.normal, motion.spin + motion.normal * 2],
  trace: [motion.spin + motion.slow * 2 + motion.normal, motion.spin + motion.slow * 2 + motion.normal + motion.draw],
  guidesOut: [motion.spin + motion.slow * 2 + motion.normal + motion.draw, motion.spin + motion.slow * 3 + motion.normal + motion.draw],
  fill: [motion.spin + motion.slow * 2 + motion.normal + motion.draw, motion.spin * 2 + motion.slow * 2 + motion.normal + motion.draw],
  gridOut: [motion.spin + motion.slow * 3 + motion.normal + motion.draw, motion.spin * 2 + motion.slow * 3 + motion.normal + motion.draw],
  word: [motion.spin * 2 + motion.slow * 2 + motion.normal + motion.draw, motion.spin * 3 + motion.slow * 2 + motion.normal + motion.draw],
} as const;
const TOTAL = BEAT.word[1];
/** The mark and wordmark stay a moment before the first screen fades in (about 4.5 s in all). */
const HOLD = motion.slow;
/** If the app is still loading this long after, a small loader appears, so fast launches never see one. */
const LOADER_AFTER_MS = TOTAL + HOLD + 600;

/** The mark's 24-unit box at its splash size. */
const UNIT = MARK / 24;
/** Where the R starts, in the mark's units. */
const EDGE = 3;
/** The R's full height (and the bar's full length), in the mark's units: 3 to 21. */
const SPAN = 21 - EDGE;
/**
 * Grid pitch: a third of the R's height, close to its stem width, with a dot on
 * the R's top-left corner, so the R's top, bottom, left and right edges all run
 * along lines of dots.
 */
const PITCH = (SPAN / 3) * UNIT;
/** The R's outline in the mark's units: up the stem, round the outer bend, along the top, back round the inner bend. */
const OUTER_R = 12.2842 - 3;
const INNER_R = 12.2842 - 9.44141;
const OUTLINE = `M3 21 V12.2842 A${OUTER_R} ${OUTER_R} 0 0 1 12.2842 3 H21 V9.44141 H12.2842 A${INNER_R} ${INNER_R} 0 0 0 9.44141 12.2842 V21 Z`;
const OUTLINE_LEN = 4 * (21 - 12.2842) + 2 * (9.44141 - 3) + (Math.PI / 2) * (OUTER_R + INNER_R);

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedG = Animated.createAnimatedComponent(G);

/**
 * The launch screen. The native splash is plain green; the in-app one draws the
 * mark from a dot grid (about four seconds), then shows the Rigg Survey wordmark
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
  const ox = left + EDGE * UNIT;
  const oy = top + EDGE * UNIT;
  // Rows of dots, top to bottom, on the grid that runs along the R's stem and bar edges.
  const rows = useMemo(() => {
    const xs: number[] = [];
    for (let x = ox - Math.ceil(ox / PITCH) * PITCH; x <= width; x += PITCH) xs.push(x);
    const out: { y: number; xs: number[] }[] = [];
    for (let y = oy - Math.ceil(oy / PITCH) * PITCH; y <= height; y += PITCH) out.push({ y, xs });
    return out;
  }, [width, height, ox, oy]);
  /** Each row comes in a little after the one above, brightens, then settles. */
  const rowOpacity = (i: number) => {
    const s0 = BEAT.rows[0] + ((BEAT.rows[1] - BEAT.rows[0]) * i) / Math.max(1, rows.length - 1);
    return t.interpolate({ inputRange: [s0, s0 + motion.normal, s0 + motion.normal + motion.slow], outputRange: [0, 1, opacity.muted], extrapolate: "clamp" });
  };
  // The four guides: down the R's left and right edges, then across its top and bottom, one after another.
  const guides = [
    { d: `M${ox} 0 V${height}`, len: height },
    { d: `M${ox + SPAN * UNIT} 0 V${height}`, len: height },
    { d: `M0 ${oy} H${width}`, len: width },
    { d: `M0 ${oy + SPAN * UNIT} H${width}`, len: width },
  ];
  const guideStep = (BEAT.guides[1] - BEAT.guides[0]) / guides.length;
  const guidesOpacity = t.interpolate({ inputRange: [BEAT.guidesOut[0], BEAT.guidesOut[1]], outputRange: [opacity.disabled, 0], extrapolate: "clamp" });
  const gridOpacity = during(BEAT.gridOut, 1, 0);

  if (gone) return null;
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, st.root, { opacity: screen }]}
      pointerEvents={ready ? "none" : "auto"}
      onLayout={start}
      accessibilityLabel="Rigg Survey is starting"
    >
      <StatusBar style="light" />

      {/* The grid, across the screen, a third of the R apart and lined up with its edges, and the guides the R is drawn on. */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: gridOpacity }]} pointerEvents="none">
        <Svg width={width} height={height}>
          {rows.map((row, i) => (
            <AnimatedG key={row.y} opacity={rowOpacity(i)}>
              {row.xs.map((x) => (
                <Circle key={x} cx={x} cy={row.y} r={size["status-dot"] / 4} fill={LINE} />
              ))}
            </AnimatedG>
          ))}
          <AnimatedG opacity={guidesOpacity}>
            {guides.map((g, i) => (
              <AnimatedPath
                key={g.d}
                d={g.d}
                stroke={LINE}
                strokeWidth={StyleSheet.hairlineWidth * 2}
                strokeDasharray={[g.len, g.len]}
                strokeDashoffset={during([BEAT.guides[0] + guideStep * i, BEAT.guides[0] + guideStep * i + motion.slow + motion.normal], g.len, 0, Easing.inOut(Easing.cubic))}
              />
            ))}
          </AnimatedG>
        </Svg>
      </Animated.View>

      {/* The mark: traced dot to dot, then filled in. */}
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
            fillOpacity={during(BEAT.fill, 0, 1)}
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
