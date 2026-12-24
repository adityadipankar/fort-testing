import { useState, type ReactNode } from "react";
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, motion, sans, size, space, themed, type, weight } from "../theme";

const WIDTH = size["m-tile"];

/** A list row that slides left to show Remove. Screen readers get it as an action on the row. */
export function SwipeRow({ children, label, onPress, onRemove }: { children: ReactNode; label: string; onPress: () => void; onRemove: () => void }) {
  const [x] = useState(() => new Animated.Value(0));
  const [open, setOpen] = useState(false);
  const [pan] = useState(() => {
    let from = 0;
    const settle = (to: number) => {
      from = to;
      setOpen(to !== 0);
      Animated.timing(x, { toValue: to, duration: motion.fast, useNativeDriver: true }).start();
    };
    return {
      close: () => settle(0),
      handlers: PanResponder.create({
        // Sideways only: up and down is the list's.
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > space[3] && Math.abs(g.dx) > Math.abs(g.dy) * 2,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_e, g) => x.setValue(Math.min(0, Math.max(-WIDTH * 1.25, from + g.dx))),
        onPanResponderRelease: (_e, g) => settle(from + g.dx < -WIDTH / 2 ? -WIDTH : 0),
        onPanResponderTerminate: () => settle(0),
      }).panHandlers,
    };
  });
  return (
    <View style={st.wrap}>
      <Pressable
        style={st.remove}
        onPress={() => (pan.close(), onRemove())}
        // Behind the row until it is slid open.
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? "yes" : "no-hide-descendants"}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${label}`}
      >
        <Text style={st.removeText}>Remove</Text>
      </Pressable>
      <Animated.View style={{ transform: [{ translateX: x }] }} {...pan.handlers}>
        <Pressable
          onPress={() => (open ? pan.close() : onPress())}
          style={({ pressed }) => [st.row, pressed && { backgroundColor: colors.surfaceSubtle }]}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityActions={[{ name: "remove", label: "Remove" }]}
          onAccessibilityAction={(e) => e.nativeEvent.actionName === "remove" && onRemove()}
        >
          {children}
        </Pressable>
      </Animated.View>
    </View>
  );
}

const st = themed(() => StyleSheet.create({
  wrap: { overflow: "hidden" },
  row: { backgroundColor: colors.surface, flexDirection: "row", alignItems: "flex-start", gap: space[4], paddingHorizontal: space[4], paddingVertical: space[4] },
  remove: { position: "absolute", top: 0, bottom: 0, right: 0, width: WIDTH, alignItems: "center", justifyContent: "center", backgroundColor: colors.danger },
  removeText: { fontFamily: sans, fontSize: type.footnote, fontWeight: weight.semibold, color: colors.onBrand },
}));
