import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";
import { Animated, Easing, Platform, StyleSheet, Text } from "react-native";
import { colors, space, themed, tracking, type, weight } from "../theme";
import { BrandMark } from "./Brand";
import { useTheme } from "../lib/ThemeContext";

// Keep the native splash (the mark on the canvas colour) up until the
// in-app splash below has drawn the same mark in the same place.
void SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 200, fade: true });

const MIN_SHOW_MS = 700;
const MARK = 96; // same width as the native splash image (app.json)

/**
 * The launch screen: the Rigg mark, then the name fades in under it. Fades
 * away once the app has loaded its local data, so the first screen appears
 * fully drawn instead of popping in.
 */
export function Splash({ ready }: { ready: boolean }) {
  useTheme(); // re-render with the new colours when the scheme changes
  const [shownAt] = useState(() => Date.now());
  const [gone, setGone] = useState(false);
  const [screen] = useState(() => new Animated.Value(1));
  const [name] = useState(() => new Animated.Value(0));
  const native = Platform.OS !== "web";

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(
      () => Animated.timing(screen, { toValue: 0, duration: 300, easing: Easing.inOut(Easing.quad), useNativeDriver: native }).start(() => setGone(true)),
      Math.max(0, MIN_SHOW_MS - (Date.now() - shownAt)),
    );
    return () => clearTimeout(t);
  }, [ready, screen, shownAt, native]);

  if (gone) return null;
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, st.root, { opacity: screen }]}
      pointerEvents={ready ? "none" : "auto"}
      onLayout={() => {
        void SplashScreen.hideAsync().catch(() => {});
        Animated.timing(name, { toValue: 1, duration: 300, delay: 100, easing: Easing.out(Easing.quad), useNativeDriver: native }).start();
      }}
      accessibilityLabel="Rigg Survey is starting"
    >
      <BrandMark size={MARK} />
      <Animated.View style={[st.below, { opacity: name, transform: [{ translateY: name.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }] }]}>
        <Text style={st.name}>
          <Text style={{ fontWeight: weight.bold }}>Rigg</Text> Survey
        </Text>
        <Text style={st.tag}>Site surveys for AV teams</Text>
      </Animated.View>
    </Animated.View>
  );
}

const st = themed(() => StyleSheet.create({
  root: { backgroundColor: colors.canvas, alignItems: "center", justifyContent: "center", zIndex: 100 },
  // Absolutely placed so the mark stays exactly centred, where the native splash drew it.
  below: { position: "absolute", top: "50%", marginTop: MARK / 2 + 20, alignItems: "center" },
  name: { fontSize: type.title2, color: colors.text, letterSpacing: tracking.tight },
  tag: { fontSize: type.footnote, color: colors.textMuted, marginTop: space[3] },
}));
