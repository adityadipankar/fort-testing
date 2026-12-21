import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { onToast } from "../lib/toast";
import { colors, mono, motion, radius, space, themed, type } from "../theme";

/**
 * The app-wide toast, the same dark pill as the sketch's "Tap to place" hint: it slides up from
 * the bottom, stays a moment, then slides back out. Sits above the tab bar.
 */
export function Toast() {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState<string | null>(null);
  const [y] = useState(() => new Animated.Value(1));
  const anim = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(
    () =>
      onToast((t) => {
        anim.current?.stop();
        setText(t);
        AccessibilityInfo.announceForAccessibility(t);
        const slide = (to: number) => Animated.timing(y, { toValue: to, duration: motion.slow, easing: Easing.out(Easing.cubic), useNativeDriver: true });
        y.setValue(1);
        anim.current = Animated.sequence([slide(0), Animated.delay(motion.draw), slide(1)]);
        anim.current.start(({ finished }) => finished && setText(null));
      }),
    [y],
  );

  if (!text) return null;
  const drop = space[12] + insets.bottom;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        st.toast,
        { bottom: insets.bottom + space[12], opacity: y.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, drop] }) }] },
      ]}
    >
      <Text style={st.text}>{text}</Text>
    </Animated.View>
  );
}

const st = themed(() =>
  StyleSheet.create({
    toast: { position: "absolute", alignSelf: "center", backgroundColor: colors.dark, borderRadius: radius.full, paddingHorizontal: space[5], paddingVertical: space[3] },
    text: { color: colors.onBrand, fontSize: type.caption, fontFamily: mono },
  }),
);
