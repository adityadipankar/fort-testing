import { colors as tokenColors } from "@signal/tokens";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, StyleSheet, useWindowDimensions } from "react-native";
import Svg, { Circle, G, Path, Rect } from "react-native-svg";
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
const LINE = LOGO["logo-lines"];

/** The wordmark under the mark: a little wider than the mark, one mark-gap below it. */
const [, , WW, WH] = SURVEY_WORDMARK.viewBox.split(" ").map(Number);
const WORD_W = MARK * 1.4;
const WORD_H = (WORD_W * WH) / WW;
const WORD_GAP = space[7];

/**
 * The rig being set up, in a 200 × 140 box: a room is sketched on the grid, a
 * rack and a display are placed in it, a cable is run between them with rounded
 * bends, current runs along it and the display comes on. Then the scene gives way
 * to the mark and wordmark. Every beat is a step of the motion ramp.
 */
const BEAT = {
  markOut: [0, motion.normal],
  grid: [0, motion.slow],
  room: [motion.normal, motion.normal + motion.spin],
  rack: [motion.spin, motion.spin + motion.slow],
  display: [motion.spin + motion.normal, motion.spin + motion.normal + motion.slow],
  cable: [motion.spin + motion.slow, motion.spin * 2 + motion.slow],
  current: [motion.spin * 2 + motion.normal, motion.spin * 3 + motion.normal],
  on: [motion.spin * 3, motion.spin * 3 + motion.slow],
  sceneOut: [motion.spin * 3 + motion.slow, motion.spin * 3 + motion.slow + motion.normal],
  resolve: [motion.spin * 3 + motion.slow + motion.normal, motion.spin * 3 + motion.slow * 2 + motion.normal],
} as const;
const TOTAL = BEAT.resolve[1];
/** The mark and wordmark stay a moment before the first screen fades in. */
const HOLD = motion.spin;
/** If the app is still loading this long after the scene, a small loader appears, so fast launches never see one. */
const LOADER_AFTER_MS = TOTAL + HOLD + 600;

// The room: a rounded rectangle, drawn on from its top-left corner.
const ROOM = { x: 20, y: 18, w: 160, h: 104, r: 6 };
const ROOM_PATH = roundedRect(ROOM.x, ROOM.y, ROOM.w, ROOM.h, ROOM.r);
const ROOM_LEN = 2 * (ROOM.w + ROOM.h) - 8 * ROOM.r + 2 * Math.PI * ROOM.r;
// The rack (left) and the display (right), each with a port the cable meets.
const RACK = { x: 38, y: 40, w: 22, h: 30 };
const DISPLAY = { x: 128, y: 82, w: 34, h: 22 };
const RACK_PATH = roundedRect(RACK.x, RACK.y, RACK.w, RACK.h, 2);
const DISPLAY_PATH = roundedRect(DISPLAY.x, DISPLAY.y, DISPLAY.w, DISPLAY.h, 2);
const RACK_LEN = 2 * (RACK.w + RACK.h);
const DISPLAY_LEN = 2 * (DISPLAY.w + DISPLAY.h);
// The cable: out of the rack's side, down and across with rounded bends, into the display.
const BEND = 8;
const CABLE_PATH = `M60 55 H92 A${BEND} ${BEND} 0 0 1 100 63 V85 A${BEND} ${BEND} 0 0 0 108 93 H128`;
const CABLE_LEN = 32 + 22 + 20 + Math.PI * BEND;
const PULSE = 14;

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedRect = Animated.createAnimatedComponent(Rect);
const AnimatedG = Animated.createAnimatedComponent(G);

/**
 * The launch screen. The native splash shows the mark; the in-app one sets up a
 * small rig on a dot grid (about two and a half seconds), then shows the mark and
 * the Rigg Survey wordmark and fades into the first screen (Sketches when signed
 * in, otherwise Sign in). With Reduce Motion on it shows the mark and wordmark only.
 */
export function Splash({ ready }: { ready: boolean }) {
  const { width } = useWindowDimensions();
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

  const scene = Math.min(width - space[7] * 2, 340);
  const sceneOut = during(BEAT.sceneOut, 1, 0, Easing.in(Easing.quad));
  const brandIn = during(BEAT.resolve, 0, 1);

  if (gone) return null;
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, st.root, { opacity: screen }]}
      pointerEvents={ready ? "none" : "auto"}
      onLayout={start}
      accessibilityLabel="Rigg Survey is starting"
    >
      <StatusBar style="light" />

      {/* The rig being set up. */}
      <Animated.View style={[StyleSheet.absoluteFill, st.center, { opacity: sceneOut }]} pointerEvents="none">
        <Svg width={scene} height={(scene * 140) / 200} viewBox="0 0 200 140">
          <AnimatedG opacity={during(BEAT.grid, 0, opacity.faint)}>
            {DOTS.map(([x, y, o]) => (
              <Circle key={`${x}-${y}`} cx={x} cy={y} r={0.9} fill={LINE} fillOpacity={o} />
            ))}
          </AnimatedG>

          {/* The room, sketched on, then lightly filled. */}
          <AnimatedPath d={ROOM_PATH} fill={LINE} fillOpacity={during(BEAT.rack, 0, 0.06)} />
          <AnimatedPath
            d={ROOM_PATH}
            fill="none"
            stroke={LINE}
            strokeOpacity={opacity.soft}
            strokeWidth={1.4}
            strokeLinecap="round"
            strokeDasharray={[ROOM_LEN, ROOM_LEN]}
            strokeDashoffset={during(BEAT.room, ROOM_LEN, 0, Easing.inOut(Easing.cubic))}
          />

          {/* The rack, with its three units. */}
          <AnimatedG opacity={during(BEAT.rack, 0, 1)}>
            <AnimatedPath
              d={RACK_PATH}
              fill="none"
              stroke={LINE}
              strokeWidth={1.4}
              strokeDasharray={[RACK_LEN, RACK_LEN]}
              strokeDashoffset={during(BEAT.rack, RACK_LEN, 0)}
            />
            {[0, 1, 2].map((i) => (
              <Rect key={i} x={RACK.x + 4} y={RACK.y + 5 + i * 8} width={RACK.w - 8} height={4} rx={1} fill={LINE} fillOpacity={opacity.muted} />
            ))}
          </AnimatedG>

          {/* The display, dark until the current reaches it. */}
          <AnimatedG opacity={during(BEAT.display, 0, 1)}>
            <AnimatedPath
              d={DISPLAY_PATH}
              fill="none"
              stroke={LINE}
              strokeWidth={1.4}
              strokeDasharray={[DISPLAY_LEN, DISPLAY_LEN]}
              strokeDashoffset={during(BEAT.display, DISPLAY_LEN, 0)}
            />
            <AnimatedRect x={DISPLAY.x + 3} y={DISPLAY.y + 3} width={DISPLAY.w - 6} height={DISPLAY.h - 6} rx={1} fill={LINE} fillOpacity={during(BEAT.on, 0, opacity.soft)} />
          </AnimatedG>
          {/* Light spilling from the display once it's on. */}
          <AnimatedRect
            x={DISPLAY.x - 6}
            y={DISPLAY.y - 6}
            width={DISPLAY.w + 12}
            height={DISPLAY.h + 12}
            rx={6}
            fill="none"
            stroke={LINE}
            strokeWidth={1}
            strokeOpacity={t.interpolate({ inputRange: [BEAT.on[0], BEAT.on[1], BEAT.resolve[1]], outputRange: [0, opacity.disabled, opacity.disabled], extrapolate: "clamp" })}
          />

          {/* The cable, run with rounded bends, then the current along it. */}
          <AnimatedPath
            d={CABLE_PATH}
            fill="none"
            stroke={LINE}
            strokeOpacity={opacity.muted}
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={[CABLE_LEN, CABLE_LEN]}
            strokeDashoffset={during(BEAT.cable, CABLE_LEN, 0, Easing.inOut(Easing.cubic))}
          />
          {[{ w: 6, o: opacity.faint }, { w: 2.4, o: 1 }].map(({ w, o }) => (
            <AnimatedPath
              key={w}
              d={CABLE_PATH}
              fill="none"
              stroke={LINE}
              strokeOpacity={t.interpolate({ inputRange: [BEAT.current[0] - 1, BEAT.current[0], BEAT.current[1] - motion.normal, BEAT.current[1]], outputRange: [0, o, o, 0], extrapolate: "clamp" })}
              strokeWidth={w}
              strokeLinecap="round"
              strokeDasharray={[PULSE, CABLE_LEN + PULSE]}
              strokeDashoffset={during(BEAT.current, PULSE, -CABLE_LEN, Easing.inOut(Easing.quad))}
            />
          ))}
          {/* The ports the cable plugs into. */}
          <AnimatedG opacity={during(BEAT.cable, 0, 1)}>
            <Circle cx={60} cy={55} r={2} fill={LINE} />
            <Circle cx={128} cy={93} r={2} fill={LINE} />
          </AnimatedG>
        </Svg>
      </Animated.View>

      {/* The mark, where the native launch screen drew it: it hands over to the scene, and the scene hands back. */}
      <Animated.View style={[StyleSheet.absoluteFill, st.center]} pointerEvents="none">
        <Animated.View style={{ opacity: t.interpolate({ inputRange: [0, BEAT.markOut[1], BEAT.resolve[0], BEAT.resolve[1]], outputRange: [1, 0, 0, 1], extrapolate: "clamp" }) }}>
          <Svg width={MARK} height={MARK} viewBox="0 0 24 24">
            <Path d={MARK_PATH} fill={LINE} />
          </Svg>
        </Animated.View>
      </Animated.View>
      <Animated.View style={[st.word, { opacity: brandIn, transform: [{ translateY: during(BEAT.resolve, space[3], 0) }] }]}>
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

/** The dot grid, one dot every 10 units, fading out towards the edges. */
const DOTS: [number, number, number][] = [];
for (let x = 0; x <= 200; x += 10)
  for (let y = 0; y <= 140; y += 10) {
    const d = Math.hypot((x - 100) / 100, (y - 70) / 70);
    DOTS.push([x, y, Math.max(0, Math.min(1, (1.15 - d) / 0.6))]);
  }

/** A rounded rectangle as one path, starting after the top-left corner and going clockwise. */
function roundedRect(x: number, y: number, w: number, h: number, r: number): string {
  return `M${x + r} ${y} H${x + w - r} A${r} ${r} 0 0 1 ${x + w} ${y + r} V${y + h - r} A${r} ${r} 0 0 1 ${x + w - r} ${y + h} H${x + r} A${r} ${r} 0 0 1 ${x} ${y + h - r} V${y + r} A${r} ${r} 0 0 1 ${x + r} ${y} Z`;
}

const st = StyleSheet.create({
  root: { backgroundColor: LOGO["logo-tile"], alignItems: "center", justifyContent: "center", zIndex: 100 },
  center: { alignItems: "center", justifyContent: "center" },
  // Below the centred mark, without moving it from where the native launch screen drew it.
  word: { position: "absolute", top: "50%", marginTop: MARK / 2 + WORD_GAP },
  loader: { position: "absolute", top: "50%", marginTop: MARK / 2 + WORD_GAP + WORD_H + space[9] },
});
