import AsyncStorage from "@react-native-async-storage/async-storage";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Easing,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type ImageSourcePropType,
  type NativeSyntheticEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, Path, Pattern, Rect } from "react-native-svg";
import { deviceName, isPad } from "../lib/device";
import { useTheme } from "../lib/ThemeContext";
import { FRAME_HELD, closeTour, frameFade } from "../lib/tour";
import { colors, column, currentScheme, line, motion, opacity, radius, sans, size, space, themed, tracking, type, weight } from "../theme";
import { Button } from "./ui";

/**
 * The pictures are the app's own screens (and RiggStudio's), taken from the
 * running apps with the demo company's project, in light and dark. They are
 * kept in assets/tour; retake them when a screen they show changes.
 */
const SHOTS = {
  light: {
    projects: require("../../assets/tour/projects-light.png") as ImageSourcePropType,
    project: require("../../assets/tour/project-light.png") as ImageSourcePropType,
    areas: require("../../assets/tour/areas-light.png") as ImageSourcePropType,
    objects: require("../../assets/tour/objects-light.png") as ImageSourcePropType,
    room: require("../../assets/tour/room-light.png") as ImageSourcePropType,
    object: require("../../assets/tour/object-light.png") as ImageSourcePropType,
    studioAreas: require("../../assets/tour/studio-areas-light.png") as ImageSourcePropType,
    studioRoom: require("../../assets/tour/studio-room-light.png") as ImageSourcePropType,
  },
  dark: {
    projects: require("../../assets/tour/projects-dark.png") as ImageSourcePropType,
    project: require("../../assets/tour/project-dark.png") as ImageSourcePropType,
    areas: require("../../assets/tour/areas-dark.png") as ImageSourcePropType,
    objects: require("../../assets/tour/objects-dark.png") as ImageSourcePropType,
    room: require("../../assets/tour/room-dark.png") as ImageSourcePropType,
    object: require("../../assets/tour/object-dark.png") as ImageSourcePropType,
    studioAreas: require("../../assets/tour/studio-areas-dark.png") as ImageSourcePropType,
    studioRoom: require("../../assets/tour/studio-room-dark.png") as ImageSourcePropType,
  },
};
type Shot = keyof (typeof SHOTS)["light"];

/** Width over height of the phone screens and of the RiggStudio window's page. */
const PHONE_RATIO = 320 / 660;
const STUDIO_RATIO = 540 / 360;

/** The dot grid's pitch; the drafting lines around each picture run along its dots. */
const P = space[7];
/** How long each screen of a card stays up. */
const FRAME_MS = motion.linger / 2;
/** Room kept under the picture for the title, two or three lines of text, the page dots and the button. */
const COPY = space[8] + line.title1 * 2 + space[4] + line.body * 3 + space[7] * 2 + size["status-dot"] + size["m-button"] + space[5];

/** Width Skip takes at the top right: its word and the padding around it. */
const SKIP_W = space[4] * 2 + space[8];

/** `phone`: the screens the drawn phone goes through. `studio`: the same for a RiggStudio window behind it. */
type Card = { title: string; body: string; phone: Shot[]; studio?: Shot[] };

const CARDS: Card[] = [
  { title: `Survey any site from your ${deviceName}`, body: `Your projects and their rooms are ${isPad ? "with you" : "in your pocket"}, ready when you walk in.`, phone: ["projects", "project"] },
  { title: "Sketch the room", body: "Draw the room's areas with your finger, then drop in the devices it needs.", phone: ["areas", "objects", "room"] },
  { title: "Capture the details", body: "Add photos and voice notes to any object, right where it goes.", phone: ["room", "object"] },
  { title: "Works offline, syncs to RiggStudio", body: "No signal on site is fine. Your team picks it up on the web as soon as you're back online.", phone: ["room"], studio: ["studioAreas", "studioRoom"] },
];

const framesOf = (c: Card) => c.studio ?? c.phone;

/**
 * The first-launch tour: four full-screen cards you swipe through, each with
 * real screens of the app in a drawn phone on the dot grid, a title and one sentence. Skip closes it at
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

  // Only the card on screen moves; it starts over each time you land on it. Reduce Motion holds its last screen.
  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let live = true;
    t.setValue(0);
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (!live) return;
        if (reduce) return t.setValue(FRAME_HELD);
        loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: FRAME_MS * framesOf(CARDS[page]!).length, easing: Easing.linear, useNativeDriver: true }));
        loop.start();
      });
    return () => {
      live = false;
      loop?.stop();
    };
  }, [page, t]);

  // Turning an iPad changes how wide a card is: land on the same card again.
  const pageRef = useRef(page);
  useEffect(() => void (pageRef.current = page), [page]);
  useEffect(() => scroller.current?.scrollTo({ x: pageRef.current * width, animated: false }), [width]);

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

  const panelH = Math.round(height - insets.bottom - COPY);
  // The grid is centred across the panel; its rows start at the panel's top edge.
  const offX = (width / 2) % P;
  const top = insets.top + space[5];

  return (
    <Animated.View style={[StyleSheet.absoluteFill, st.root, { opacity: shown }]} pointerEvents={closing ? "none" : "auto"} accessibilityViewIsModal>
      <StatusBar style={currentScheme() === "dark" ? "light" : "dark"} />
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
                  <Pattern id={`dots${i}`} x={offX - P / 2} y={-P / 2} width={P} height={P} patternUnits="userSpaceOnUse">
                    <Circle cx={P / 2} cy={P / 2} r={size["status-dot"] / 5} fill={colors.mapGrid} />
                  </Pattern>
                </Defs>
                <Rect width={width} height={panelH} fill={`url(#dots${i})`} />
              </Svg>
              <Picture card={c} t={i === page ? t : STILL} width={width} top={top} bottom={panelH - space[5]} />
            </View>
            <View style={[st.copy, column]}>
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
/** Cards off screen hold their last screen. */
const STILL = new Animated.Value(FRAME_HELD);

/** A card's picture: its phone (and RiggStudio window) between drafting lines on the dot grid, shown whole. */
function Picture({ card, t, width, top, bottom }: { card: Card; t: Animated.Value; width: number; top: number; bottom: number }) {
  // The lines sit on whole grid steps, inside the space the panel has.
  const below = (y: number) => Math.ceil(y / P) * P;
  const y1 = Math.floor(bottom / P) * P;
  const mid = width / 2;

  if (!card.studio) {
    const fit = (y0: number) => {
      const inner = y1 - y0 - space[4] * 2;
      const w = Math.round(inner * PHONE_RATIO);
      return { y0, inner, w, half: Math.ceil((w / 2 + space[4]) / P) * P };
    };
    // Beside Skip when the lines clear it, below it when they don't.
    let box = fit(below(top));
    if (mid + box.half + P / 2 > width - SKIP_W) box = fit(below(top + space[7]));
    const { y0, inner, w, half } = box;
    return (
      <>
        <DraftingLines width={width} x0={mid - half} x1={mid + half} y0={y0} y1={y1} />
        <Phone shots={card.phone} t={t} style={{ left: mid - w / 2, top: y0 + space[4], width: w, height: inner }} />
      </>
    );
  }
  // The window across the width, with the phone in front of its empty corner.
  const y0 = below(top + space[7]);
  const inner = y1 - y0 - space[4] * 2;
  const half = Math.floor((mid - space[5]) / P) * P;
  const w = Math.min(half * 2 - space[4] * 2, (inner * 2) / 3 * STUDIO_RATIO);
  const phoneH = Math.min(Math.round(inner * 0.72), Math.round((w * 0.48) / PHONE_RATIO));
  const phoneW = Math.round(phoneH * PHONE_RATIO);
  return (
    <>
      <DraftingLines width={width} x0={mid - half} x1={mid + half} y0={y0} y1={y1} />
      <View style={[st.window, { left: mid - w / 2, top: y0 + space[4], width: w }]}>
        <View style={st.windowBar}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={st.windowDot} />
          ))}
        </View>
        <View style={{ aspectRatio: STUDIO_RATIO }}>
          <Frames shots={card.studio} t={t} />
        </View>
      </View>
      <Phone shots={card.phone} t={t} style={{ left: mid + w / 2 - phoneW, top: y1 - space[4] - phoneH, width: phoneW, height: phoneH }} />
    </>
  );
}

/** A plain drawn phone, no maker's frame, with the app's screens inside it. */
function Phone({ shots, t, style }: { shots: Shot[]; t: Animated.Value; style: { left: number; top: number; width: number; height: number } }) {
  return (
    <View style={[st.phone, style]}>
      <View style={st.screen}>
        <Frames shots={shots} t={t} />
      </View>
    </View>
  );
}

/** Screens stacked on each other, each fading in over the one before. */
function Frames({ shots, t }: { shots: Shot[]; t: Animated.Value }) {
  const set = SHOTS[currentScheme()];
  return (
    <>
      {shots.map((s, i) => (
        <Animated.View key={s} style={[StyleSheet.absoluteFill, i > 0 && { opacity: t.interpolate({ ...frameFade(i, shots.length), extrapolate: "clamp" }) }]}>
          <Image source={set[s]} style={st.shot} resizeMode="cover" fadeDuration={0} />
        </Animated.View>
      ))}
    </>
  );
}

/** Thin green lines along the picture's edges, crossing a step past each corner, as on a drafting sheet. */
function DraftingLines({ width, x0, x1, y0, y1 }: { width: number; x0: number; x1: number; y0: number; y1: number }) {
  const over = P / 2;
  const edges = [x0, x1].map((x) => `M${x} ${y0 - over} V${y1 + over}`).concat([y0, y1].map((y) => `M${x0 - over} ${y} H${x1 + over}`));
  const crosses = [x0, x1].flatMap((x) => [y0, y1].map((y) => `M${x - over} ${y} H${x + over} M${x} ${y - over} V${y + over}`));
  return (
    <Svg width={width} height={y1 + P} style={StyleSheet.absoluteFill}>
      <Path d={edges.join(" ")} stroke={colors.brand} strokeOpacity={opacity.tint} strokeWidth={1} />
      <Path d={crosses.join(" ")} stroke={colors.brand} strokeWidth={1} />
    </Svg>
  );
}

const st = themed(() =>
  StyleSheet.create({
    root: { backgroundColor: colors.canvas },
    panel: { backgroundColor: colors.surface, overflow: "hidden" },
    phone: { position: "absolute", padding: space[2], borderRadius: radius.xl + space[2], borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface },
    screen: { flex: 1, borderRadius: radius.xl, overflow: "hidden" },
    window: { position: "absolute", borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: "hidden" },
    windowBar: { flexDirection: "row", alignItems: "center", gap: space[2], height: space[5], paddingHorizontal: space[3], borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
    windowDot: { width: space[2], height: space[2], borderRadius: radius.full, backgroundColor: colors.borderStrong },
    shot: { width: "100%", height: "100%" },
    copy: { paddingHorizontal: space[7], paddingTop: space[8] },
    title: { fontFamily: sans, fontSize: type.title1, lineHeight: line.title1, fontWeight: weight.bold, letterSpacing: tracking.tight, color: colors.text },
    body: { fontFamily: sans, fontSize: type.body, lineHeight: line.body, color: colors.textMuted, marginTop: space[4] },
    skip: { position: "absolute", right: space[4], paddingHorizontal: space[4], paddingVertical: space[3] },
    skipText: { fontFamily: sans, fontSize: type.body, fontWeight: weight.semibold, color: colors.textMuted },
    foot: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: space[7], gap: space[7] },
    dots: { flexDirection: "row", gap: space[3], alignSelf: "center" },
    dot: { height: DOT, borderRadius: radius.full, backgroundColor: colors.text },
    /** As wide as the words above it. */
    next: { width: "100%", maxWidth: column.maxWidth - space[7] * 2, alignSelf: "center" },
  }),
);
