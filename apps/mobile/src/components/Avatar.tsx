import { useState } from "react";
import { Image, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";
import { defaultAvatarOf, type DefaultAvatarId } from "@signal/core";
import { useStoreApi, useStore } from "../lib/StoreContext";
import { initials } from "../lib/initials";
import { colors, radius, sans, size, themed, type, weight } from "../theme";

/** The pictures new accounts start with (core DEFAULT_AVATARS), in the app so they show offline. */
const DEFAULTS: Record<DefaultAvatarId, ImageSourcePropType> = {
  "sage-terracotta-1": require("../../assets/avatars/sage-terracotta-1.webp") as ImageSourcePropType,
  "sage-terracotta-2": require("../../assets/avatars/sage-terracotta-2.webp") as ImageSourcePropType,
  "sage-terracotta-3": require("../../assets/avatars/sage-terracotta-3.webp") as ImageSourcePropType,
  "sage-terracotta-4": require("../../assets/avatars/sage-terracotta-4.webp") as ImageSourcePropType,
  "sage-terracotta-5": require("../../assets/avatars/sage-terracotta-5.webp") as ImageSourcePropType,
  "sage-teal-1": require("../../assets/avatars/sage-teal-1.webp") as ImageSourcePropType,
  "sage-teal-2": require("../../assets/avatars/sage-teal-2.webp") as ImageSourcePropType,
  "sage-teal-3": require("../../assets/avatars/sage-teal-3.webp") as ImageSourcePropType,
  "sage-teal-4": require("../../assets/avatars/sage-teal-4.webp") as ImageSourcePropType,
  "misty-teal-1": require("../../assets/avatars/misty-teal-1.webp") as ImageSourcePropType,
  "misty-teal-2": require("../../assets/avatars/misty-teal-2.webp") as ImageSourcePropType,
  "misty-teal-3": require("../../assets/avatars/misty-teal-3.webp") as ImageSourcePropType,
  "misty-teal-4": require("../../assets/avatars/misty-teal-4.webp") as ImageSourcePropType,
  "misty-teal-5": require("../../assets/avatars/misty-teal-5.webp") as ImageSourcePropType,
  "soft-ivory-1": require("../../assets/avatars/soft-ivory-1.webp") as ImageSourcePropType,
  "soft-ivory-2": require("../../assets/avatars/soft-ivory-2.webp") as ImageSourcePropType,
  "soft-ivory-3": require("../../assets/avatars/soft-ivory-3.webp") as ImageSourcePropType,
  "soft-ivory-4": require("../../assets/avatars/soft-ivory-4.webp") as ImageSourcePropType,
  "soft-ivory-5": require("../../assets/avatars/soft-ivory-5.webp") as ImageSourcePropType,
  "soft-ivory-6": require("../../assets/avatars/soft-ivory-6.webp") as ImageSourcePropType,
};

/** The signed-in person's round picture, or their initials when they have none (or it can't load, as when offline). */
export function Avatar() {
  const store = useStoreApi();
  const auth = useStore((s) => s.auth);
  const [failed, setFailed] = useState<string | null>(null);
  if (!auth) return null;
  const { id, name, email, avatar } = auth.session.user;
  const preset = defaultAvatarOf(avatar);
  const uri = preset ? null : store.api().avatarUrl(id, avatar);
  const source = preset ? DEFAULTS[preset] : uri && failed !== uri ? { uri, headers: { Authorization: `Bearer ${auth.token}` } } : null;
  return (
    <View style={st.circle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {source ? <Image source={source} style={st.photo} resizeMode="cover" onError={() => setFailed(uri)} /> : <Text style={st.initials}>{initials(name || email)}</Text>}
    </View>
  );
}

const st = themed(() => StyleSheet.create({
  circle: { width: size["avatar-lg"], height: size["avatar-lg"], borderRadius: radius.full, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceSubtle },
  photo: { width: size["avatar-lg"], height: size["avatar-lg"] },
  initials: { fontFamily: sans, fontSize: type.body, fontWeight: weight.semibold, color: colors.textMuted },
}));
