import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Icon } from "../components/Icon";
import { SyncBar } from "../components/SyncBadge";
import { Button, Field, Input } from "../components/ui";
import { useStore, useStoreApi } from "../lib/StoreContext";
import { deviceName } from "../lib/device";
import { useTheme } from "../lib/ThemeContext";
import { useInsets } from "../lib/layout";
import { colors, column, radius, sans, size, space, themed, type, weight } from "../theme";

/** The name on their sketches, Log out and Delete account. Opened from the card at the top of Account, which already shows the email and team. */
export default function ProfileScreen() {
  useTheme();
  const insets = useInsets();
  const store = useStoreApi();
  const auth = useStore((s) => s.auth);
  const savedName = useStore((s) => s.settings.userName);
  const [userName, setUserName] = useState(savedName);
  const [saved, setSaved] = useState(false);
  const [confirmLogOut, setConfirmLogOut] = useState(false);
  const pending = store.pendingCount();

  const save = async () => {
    await store.updateSettings({ userName: userName.trim() });
    setSaved(true);
  };
  const logOut = async () => {
    // Changes not synced yet are lost on log out, so ask once when there are any.
    if (pending > 0 && !confirmLogOut) return setConfirmLogOut(true);
    await store.logOut();
    router.replace("/");
  };

  return (
    <KeyboardAvoidingView behavior="padding" enabled={Platform.OS === "android"} style={[st.root, { paddingTop: insets.top }]}>
      <SyncBar />
      <View style={[st.nav, column]}>
        <Pressable onPress={() => router.back()} style={st.back} accessibilityLabel="Back to Account">
          <Icon name="back" size={18} color={colors.brand} />
          <Text style={st.backText}>Account</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
      </View>
      <ScrollView contentContainerStyle={{ ...column, paddingHorizontal: space[5], paddingBottom: space[9] + insets.bottom }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Text style={st.title}>Profile</Text>
        <Field label="Your name (shown as Surveyed by)">
          <Input value={userName} onChangeText={(v) => (setUserName(v), setSaved(false))} placeholder="e.g. Stefan Brandt" autoCapitalize="words" />
        </Field>
        <Button label={saved ? "Saved" : "Save"} icon={saved ? "check" : undefined} disabled={userName.trim() === savedName} onPress={() => void save()} style={{ marginTop: space[3] }} />
        <View style={{ marginTop: space[9], gap: space[4] }}>
          {confirmLogOut && (
            <Text style={{ color: colors.danger }}>
              {pending} change{pending === 1 ? " is" : "s are"} only on this {deviceName} and will be lost. Sync first from Account, or log out anyway.
            </Text>
          )}
          <Pressable style={st.row} onPress={() => void logOut()} accessibilityRole="button" accessibilityLabel={confirmLogOut ? "Log out anyway" : "Log out"}>
            <Text style={st.danger}>{confirmLogOut ? "Log out anyway" : "Log out"}</Text>
          </Pressable>
          {auth && (
            <Pressable onPress={() => router.push("/delete-account")} accessibilityRole="button" style={st.deleteLink}>
              <Text style={st.deleteText}>Delete account</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const st = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  nav: { flexDirection: "row", alignItems: "center", paddingRight: space[5] },
  back: { flexDirection: "row", alignItems: "center", gap: space[2], height: size["control-xl"], paddingHorizontal: space[5] },
  backText: { color: colors.brand, fontFamily: sans, fontSize: type.callout },
  title: { fontFamily: sans, fontSize: type.display, fontWeight: weight.bold, color: colors.text, marginBottom: space[2] },
  row: { alignItems: "center", justifyContent: "center", backgroundColor: colors.surface, borderRadius: radius.lg, height: size["control-xl"] + space[4], borderWidth: 1, borderColor: colors.border },
  danger: { fontFamily: sans, fontSize: type.body, color: colors.danger, fontWeight: weight.semibold },
  /** Well clear of Log out, so neither is tapped by mistake. */
  deleteLink: { alignSelf: "center", paddingVertical: space[3], marginTop: space[11] },
  deleteText: { fontFamily: sans, fontSize: type.callout, color: colors.textMuted },
}));
