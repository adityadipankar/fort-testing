import AsyncStorage from "@react-native-async-storage/async-storage";
import { colors as tokenColors } from "@signal/tokens";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, G, Line, Path, Pattern, Rect } from "react-native-svg";
import { useTheme } from "../lib/ThemeContext";
import { closeTour } from "../lib/tour";
import { colors, line, motion, opacity, radius, sans, size, space, themed, tracking, type, weight } from "../theme";
import { Button } from "./ui";

/** The illustrations sit on the splash's green with its white lines, so the splash runs straight into the tour. */
const LOGO = tokenColors("light");
const INK = LOGO["logo-lines"];
const TILE = LOGO["logo-tile"];

/** The dot grid's pitch; every illustration is drawn on its dots. */
const P = space[7];
/** Each illustration is 10 by 7 grid cells. */
const COLS = 10;
const ROWS = 7;
/** One loop of an illustration: it draws itself, holds, and fades for the next pass. */
const LOOP = motion.linger;
/** Share of the screen the green illustration panel takes. */
const PANEL = 0.56;

type Card = { title: string; body: string; art: (t: Animated.Value) => ReactNode };

const CARDS: Card[] = [
  { title: "Survey any site from your phone", body: "Your projects and their rooms are in your pocket, ready when you walk in.", art: (t) => <PhoneArt t={t} /> },
  { title: "Sketch the room", body: "Draw the room's areas with your finger, then drop in the devices it needs.", art: (t) => <SketchArt t={t} /> },
  { title: "Capture the details", body: "Add photos and voice notes to any object, right where it goes.", art: (t) => <DetailsArt t={t} /> },
  { title: "Works offline, syncs to RiggStudio", body: "No signal on site is fine. Your team picks it up on the web as soon as you're back online.", art: (t) => <SyncArt t={t} /> },
];

/**
 * The first-launch tour: four full-screen cards you swipe through, each with a
 * looping drawing on the dot grid, a title and one sentence. Skip closes it at
 * any point; the last card's button starts surveying. Account > Replay tour
 * opens it again.
 */
export function Tour() {
  useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const [page, setPage] = useState(0);
  const [x] = useState(() => new Animated.Value(0));
  const [t] = useState(() => new Animated.Value(0));
  const [shown] = useState(() => new Animated.Value(0));
  const [closing, setClosing] = useState(false);
  const last = page === CARDS.length - 1;

  useEffect(() => {
    Animated.timing(shown, { toValue: 1, duration: motion.slow, useNativeDriver: true }).start();
  }, [shown]);

  // Only the card on screen moves; it starts over each time you land on it. Reduce Motion shows it drawn, still.
  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let live = true;
    t.setValue(0);
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (!live) return;
        if (reduce) return t.setValue(HELD);
        loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: LOOP, easing: Easing.linear, useNativeDriver: false }));
        loop.start();
      });
    return () => {
      live = false;
      loop?.stop();
    };
  }, [page, t]);

  const close = () => {
    if (closing) return;
    setClosing(true);
    Animated.timing(shown, { toValue: 0, duration: motion.slow, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start(() => closeTour(AsyncStorage));
  };

  // Android's back button closes it, as Skip does.
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => (close(), true));
    return () => sub.remove();
  });

  const next = () => {
    if (last) return close();
    scroller.current?.scrollTo({ x: (page + 1) * width, animated: true });
    setPage(page + 1);
  };
  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => setPage(Math.round(e.nativeEvent.contentOffset.x / width));

  const panelH = Math.round(height * PANEL);
  // The grid is centred on the panel, and each drawing starts on one of its dots, centred below the status bar.
  const offX = (width % P) / 2;
  const offY = (panelH % P) / 2;
  const ox = offX + P * Math.floor(((width - offX) / P - COLS) / 2);
  const oy = offY + P * Math.round((insets.top + (panelH - insets.top) / 2 - (ROWS * P) / 2 - offY) / P);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, st.root, { opacity: shown }]} pointerEvents={closing ? "none" : "auto"} accessibilityViewIsModal>
      <StatusBar style="light" />
      <Animated.ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        bounces={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: false })}
        onMomentumScrollEnd={settle}
      >
        {CARDS.map((c, i) => (
          <View key={c.title} style={{ width }} accessibilityLabel={`${c.title}. ${c.body}`} accessible>
            <View style={[st.panel, { height: panelH }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Svg width={width} height={panelH}>
                <Defs>
                  <Pattern id={`dots${i}`} x={offX - P / 2} y={offY - P / 2} width={P} height={P} patternUnits="userSpaceOnUse">
                    <Circle cx={P / 2} cy={P / 2} r={size["status-dot"] / 4} fill={INK} fillOpacity={opacity.muted} />
                  </Pattern>
                </Defs>
                <Rect width={width} height={panelH} fill={`url(#dots${i})`} />
                <G transform={`translate(${ox} ${oy})`}>{i === page ? c.art(t) : c.art(STILL)}</G>
              </Svg>
            </View>
            <View style={st.copy}>
              <Text style={st.title}>{c.title}</Text>
              <Text style={st.body}>{c.body}</Text>
            </View>
          </View>
        ))}
      </Animated.ScrollView>

      <Pressable onPress={close} style={[st.skip, { top: insets.top + space[2] }]} accessibilityRole="button" accessibilityLabel="Skip the tour">
        <Text style={st.skipText}>Skip</Text>
      </Pressable>

      <View style={[st.foot, { paddingBottom: insets.bottom + space[5] }]}>
        <View style={st.dots} accessibilityLabel={`Page ${page + 1} of ${CARDS.length}`}>
          {CARDS.map((c, i) => {
            const range = [(i - 1) * width, i * width, (i + 1) * width];
            return (
              <Animated.View
                key={c.title}
                style={[
                  st.dot,
                  {
                    width: x.interpolate({ inputRange: range, outputRange: [DOT, DOT * 3, DOT], extrapolate: "clamp" }),
                    opacity: x.interpolate({ inputRange: range, outputRange: [opacity.tint, 1, opacity.tint], extrapolate: "clamp" }),
                  },
                ]}
              />
            );
          })}
        </View>
        <Button label={last ? "Start surveying" : "Next"} onPress={next} style={st.next} />
      </View>
    </Animated.View>
  );
}

const DOT = size["status-dot"];
/** Where a still drawing is frozen: fully drawn, before the loop fades it. */
const HELD = 0.85;
const STILL = new Animated.Value(HELD);

const st = themed(() =>
  StyleSheet.create({
    root: { backgroundColor: colors.canvas },
    panel: { backgroundColor: TILE, overflow: "hidden" },
    copy: { paddingHorizontal: space[7], paddingTop: space[8] },
    title: { fontFamily: sans, fontSize: type.title1, lineHeight: line.title1, fontWeight: weight.bold, letterSpacing: tracking.tight, color: colors.text },
    body: { fontFamily: sans, fontSize: type.body, lineHeight: line.body, color: colors.textMuted, marginTop: space[4] },
    skip: { position: "absolute", right: space[4], paddingHorizontal: space[4], paddingVertical: space[3] },
    skipText: { fontFamily: sans, fontSize: type.body, fontWeight: weight.semibold, color: INK },
    foot: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: space[7], gap: space[7] },
    dots: { flexDirection: "row", gap: space[3], alignSelf: "center" },
    dot: { height: DOT, borderRadius: radius.full, backgroundColor: colors.text },
    next: { alignSelf: "stretch" },
  }),
);

// ------------------------------------------------------------ illustrations

const AG = Animated.createAnimatedComponent(G);
const APath = Animated.createAnimatedComponent(Path);
const ARect = Animated.createAnimatedComponent(Rect);
const ACircle = Animated.createAnimatedComponent(Circle);

/** A value that runs from `from` to `to` between two points of the loop (0 to 1), eased out. */
const at = (t: Animated.Value, a: number, b: number, from = 0, to = 1) =>
  t.interpolate({ inputRange: [a, b], outputRange: [from, to], easing: Easing.out(Easing.cubic), extrapolate: "clamp" });

/** Every drawing fades in at the start of the loop and out at its end, so the next pass starts clean. */
function Loop({ t, children }: { t: Animated.Value; children: ReactNode }) {
  return <AG opacity={t.interpolate({ inputRange: [0, 0.06, 0.9, 1], outputRange: [0, 1, 1, 0], extrapolate: "clamp" })}>{children}</AG>;
}

const STROKE = 2;
const g = (n: number) => n * P;

/** A list row in a drawn phone: a small tile and a bar that grows. */
function Row({ t, x, y, w, start, strong }: { t: Animated.Value; x: number; y: number; w: number; start: number; strong?: boolean }) {
  return (
    <AG opacity={at(t, start, start + 0.08)}>
      <Rect x={g(x)} y={g(y)} width={g(0.75)} height={g(0.75)} rx={radius.xs} fill={INK} fillOpacity={strong ? 1 : opacity.soft} />
      <ARect x={g(x + 1)} y={g(y + 0.25)} height={g(0.25)} rx={radius.xs} width={at(t, start, start + 0.15, 0, g(w))} fill={INK} fillOpacity={strong ? 1 : opacity.muted} />
    </AG>
  );
}

/** Card 1: a phone, its project, then the project's rooms, and a tap on one. */
function PhoneArt({ t }: { t: Animated.Value }) {
  return (
    <Loop t={t}>
      <Rect x={g(3)} y={0} width={g(4)} height={g(7)} rx={radius.xl} fill={TILE} stroke={INK} strokeWidth={STROKE} />
      <Line x1={g(4.5)} y1={g(0.4)} x2={g(5.5)} y2={g(0.4)} stroke={INK} strokeWidth={STROKE} strokeLinecap="round" />
      <Row t={t} x={3.5} y={1.25} w={2} start={0.08} strong />
      <Line x1={g(3.5)} y1={g(2.5)} x2={g(6.5)} y2={g(2.5)} stroke={INK} strokeOpacity={opacity.tint} strokeWidth={StyleSheet.hairlineWidth * 2} />
      <Row t={t} x={3.5} y={3} w={1.75} start={0.2} />
      <Row t={t} x={3.5} y={4.25} w={1.25} start={0.3} />
      <Row t={t} x={3.5} y={5.5} w={1.5} start={0.4} />
      <ACircle cx={g(5.5)} cy={g(4.625)} r={at(t, 0.58, 0.78, 0, g(0.9))} fill="none" stroke={INK} strokeWidth={STROKE} strokeOpacity={at(t, 0.58, 0.8, 1, 0)} />
      <ACircle cx={g(5.5)} cy={g(4.625)} r={g(0.3)} fill={INK} fillOpacity={t.interpolate({ inputRange: [0.55, 0.6, 0.72, 0.8], outputRange: [0, opacity.soft, opacity.soft, 0], extrapolate: "clamp" })} />
    </Loop>
  );
}

/** Card 2: a room's area traced dot to dot and hatched, then devices dropped in. */
function SketchArt({ t }: { t: Animated.Value }) {
  const len = g(26);
  return (
    <Loop t={t}>
      <APath d={`M${g(1)} ${g(1)} H${g(9)} V${g(6)} H${g(1)} Z`} fill={INK} fillOpacity={at(t, 0.38, 0.48, 0, opacity.faint)} />
      <APath
        d={`M${g(1)} ${g(1)} H${g(9)} V${g(6)} H${g(1)} Z`}
        fill="none"
        stroke={INK}
        strokeWidth={STROKE}
        strokeLinejoin="round"
        strokeDasharray={[len, len]}
        strokeDashoffset={t.interpolate({ inputRange: [0.06, 0.38], outputRange: [len, 0], easing: Easing.inOut(Easing.cubic), extrapolate: "clamp" })}
      />
      {/* A speaker in the ceiling, a screen on the wall, an outlet low in the corner. */}
      <AG opacity={at(t, 0.48, 0.54)}>
        <ACircle cx={g(3)} cy={g(3.5)} r={at(t, 0.48, 0.58, 0, g(0.6))} fill={TILE} stroke={INK} strokeWidth={STROKE} />
        <ACircle cx={g(3)} cy={g(3.5)} r={at(t, 0.5, 0.6, 0, g(0.2))} fill={INK} />
      </AG>
      <AG opacity={at(t, 0.58, 0.66)}>
        <ARect x={g(5)} y={at(t, 0.58, 0.68, g(0.4), g(1) - g(0.3))} width={g(3)} height={g(0.6)} rx={radius.xs} fill={INK} />
      </AG>
      <AG opacity={at(t, 0.68, 0.76)}>
        <ARect x={g(7.5)} y={at(t, 0.68, 0.78, g(4), g(4.5))} width={g(1)} height={g(1)} rx={radius.xs} fill={TILE} stroke={INK} strokeWidth={STROKE} />
        <Line x1={g(7.85)} y1={g(4.85)} x2={g(7.85)} y2={g(5.15)} stroke={INK} strokeWidth={STROKE} />
        <Line x1={g(8.15)} y1={g(4.85)} x2={g(8.15)} y2={g(5.15)} stroke={INK} strokeWidth={STROKE} />
      </AG>
    </Loop>
  );
}

/** Card 3: a device, then a photo and a voice note pinned to it. */
function DetailsArt({ t }: { t: Animated.Value }) {
  const link = g(2);
  const bars = [0.5, 0.9, 0.6, 1, 0.7, 0.4, 0.8];
  return (
    <Loop t={t}>
      <Rect x={g(1)} y={g(2.5)} width={g(2)} height={g(2)} rx={radius.md} fill={TILE} stroke={INK} strokeWidth={STROKE} />
      <Circle cx={g(2)} cy={g(3.5)} r={g(0.45)} fill="none" stroke={INK} strokeWidth={STROKE} />
      <Circle cx={g(2)} cy={g(3.5)} r={g(0.12)} fill={INK} />
      {/* Leads out to the photo and to the voice note. */}
      {[`M${g(3)} ${g(3)} H${g(4)} V${g(2)} H${g(5)}`, `M${g(3)} ${g(4)} H${g(4)} V${g(5.5)} H${g(5)}`].map((d, i) => (
        <APath
          key={d}
          d={d}
          fill="none"
          stroke={INK}
          strokeWidth={STROKE}
          strokeOpacity={opacity.soft}
          strokeDasharray={[link * 1.5, link * 1.5]}
          strokeDashoffset={at(t, 0.1 + i * 0.3, 0.22 + i * 0.3, link * 1.5, 0)}
        />
      ))}
      {/* The photo: a frame with a hill and a sun, and a flash as it's taken. */}
      <AG opacity={at(t, 0.22, 0.3)}>
        <Rect x={g(5)} y={g(0.5)} width={g(4)} height={g(3)} rx={radius.sm} fill={TILE} stroke={INK} strokeWidth={STROKE} />
        <Path d={`M${g(5)} ${g(3.5)} L${g(6.5)} ${g(2)} L${g(7.5)} ${g(3)} L${g(8)} ${g(2.5)} L${g(9)} ${g(3.5)} Z`} fill={INK} fillOpacity={opacity.muted} />
        <Circle cx={g(8)} cy={g(1.4)} r={g(0.35)} fill={INK} />
        <ARect x={g(5)} y={g(0.5)} width={g(4)} height={g(3)} rx={radius.sm} fill={INK} fillOpacity={t.interpolate({ inputRange: [0.22, 0.25, 0.34], outputRange: [0, opacity.soft, 0], extrapolate: "clamp" })} />
      </AG>
      {/* The voice note: bars that move while it plays. */}
      <AG opacity={at(t, 0.52, 0.6)}>
        <Rect x={g(5)} y={g(4.5)} width={g(4)} height={g(2)} rx={g(1)} fill={TILE} stroke={INK} strokeWidth={STROKE} />
        {bars.map((b, i) => {
          const steps = [0.55, 0.62, 0.69, 0.76, 0.83];
          const h = steps.map((_, k) => g(1.2) * (0.25 + 0.75 * Math.abs(Math.sin((i + k * 2) * 0.9)) * b));
          const hh = t.interpolate({ inputRange: steps, outputRange: h, extrapolate: "clamp" });
          const cx = g(5.75 + i * 0.42);
          return <ARect key={i} x={cx - STROKE} width={STROKE * 2} rx={STROKE} height={hh} y={Animated.subtract(g(5.5), Animated.multiply(hh, 0.5))} fill={INK} />;
        })}
      </AG>
    </Loop>
  );
}

/** Card 4: work saved on the phone, then sent across to RiggStudio on a laptop when it's back online. */
function SyncArt({ t }: { t: Animated.Value }) {
  return (
    <Loop t={t}>
      {/* The phone, with rows saved while offline. */}
      <Rect x={g(0.5)} y={g(1.5)} width={g(2.5)} height={g(4.5)} rx={radius.lg} fill={TILE} stroke={INK} strokeWidth={STROKE} />
      {[0, 1, 2].map((i) => (
        <ARect key={i} x={g(1)} y={g(2.5 + i)} height={g(0.3)} rx={radius.xs} width={at(t, 0.08 + i * 0.07, 0.18 + i * 0.07, 0, g(1.5))} fill={INK} fillOpacity={opacity.soft} />
      ))}
      {/* The laptop. */}
      <Rect x={g(5)} y={g(1)} width={g(4.5)} height={g(3.5)} rx={radius.sm} fill={TILE} stroke={INK} strokeWidth={STROKE} />
      <Path d={`M${g(4.5)} ${g(5)} H${g(10)}`} stroke={INK} strokeWidth={STROKE} strokeLinecap="round" />
      <Line x1={g(5)} y1={g(4.5)} x2={g(4.5)} y2={g(5)} stroke={INK} strokeWidth={STROKE} />
      <Line x1={g(9.5)} y1={g(4.5)} x2={g(10)} y2={g(5)} stroke={INK} strokeWidth={STROKE} />
      {/* The link between them, and the changes travelling across it. */}
      <Line x1={g(3)} y1={g(3.75)} x2={g(5)} y2={g(2.75)} stroke={INK} strokeOpacity={opacity.tint} strokeWidth={STROKE} strokeDasharray={[STROKE * 2, STROKE * 2]} />
      {[0, 1, 2].map((i) => {
        const a = 0.34 + i * 0.06;
        const b = a + 0.14;
        return (
          <ACircle
            key={i}
            cx={t.interpolate({ inputRange: [a, b], outputRange: [g(3), g(5)], extrapolate: "clamp" })}
            cy={t.interpolate({ inputRange: [a, b], outputRange: [g(3.75), g(2.75)], extrapolate: "clamp" })}
            r={g(0.15)}
            fill={INK}
            opacity={t.interpolate({ inputRange: [a - 0.01, a, b - 0.02, b], outputRange: [0, 1, 1, 0], extrapolate: "clamp" })}
          />
        );
      })}
      {[0, 1, 2].map((i) => (
        <ARect key={i} x={g(5.5)} y={g(1.75 + i * 0.75)} height={g(0.3)} rx={radius.xs} width={at(t, 0.5 + i * 0.06, 0.6 + i * 0.06, 0, g(i === 0 ? 3.5 : 2.5))} fill={INK} fillOpacity={i === 0 ? 1 : opacity.muted} />
      ))}
      {/* A tick once it's synced. */}
      <APath d={`M${g(8)} ${g(3.6)} l${g(0.3)} ${g(0.3)} l${g(0.6)} ${-g(0.6)}`} fill="none" stroke={INK} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round" opacity={at(t, 0.7, 0.76)} />
    </Loop>
  );
}
