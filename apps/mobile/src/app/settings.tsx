import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../components/Icon";
import { Button, Field, Input } from "../components/ui";
import { createApi } from "../lib/api";
import { useStore, useStoreApi } from "../lib/StoreContext";
import { colors, radius, size, space, themed, type, weight } from "../theme";
import { useTheme, type Preference } from "../lib/ThemeContext";

export default function SettingsScreen() {
  const { preference, setPreference } = useTheme();
  const insets = useSafeAreaInsets();
  const store = useStoreApi();
  const settings = useStore((s) => s.settings);
  const [apiUrl, setApiUrl] = useState(settings.apiUrl);
  const [userName, setUserName] = useState(settings.userName);
  const [check, setCheck] = useState("");
  const auth = useStore((s) => s.auth);
  const [confirmLogOut, setConfirmLogOut] = useState(false);
  const pending = store.pendingCount();

  const logOut = async () => {
    // Unsynced edits are lost on log out, so ask once when there are any.
    if (pending > 0 && !confirmLogOut) return setConfirmLogOut(true);
    await store.logOut();
    router.replace("/");
  };

  const save = async () => {
    await store.updateSettings({ apiUrl: apiUrl.trim(), userName: userName.trim() });
    void store.sync();
    router.back();
  };
  const test = async () => {
    setCheck("Checking…");
    try {
      await createApi(apiUrl.trim()).health();
      setCheck("Connected");
    } catch (e) {
      setCheck(`Can't reach the server: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <ScrollView style={{ backgroundColor: colors.canvas }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: space[5], paddingBottom: space[9] }}>
      <Pressable onPress={() => router.back()} style={st.back} accessibilityLabel="Back">
        <Icon name="back" size={18} color={colors.brand} />
        <Text style={{ color: colors.brand, fontSize: type.callout }}>Projects</Text>
      </Pressable>
      <Text style={st.title}>Settings</Text>
      {auth && (
        <View style={st.account}>
          <Text style={st.accountName}>{auth.session.user.name}</Text>
          <Text style={st.muted}>{auth.session.user.email}</Text>
          <Text style={[st.muted, { marginTop: space[3] }]}>
            Team: {auth.session.team.name} ({auth.session.role})
          </Text>
          {confirmLogOut && (
            <Text style={{ color: colors.danger, marginTop: space[3] }}>
              {pending} change{pending === 1 ? " has" : "s have"} not synced yet and will be lost. Sync first, or log out anyway.
            </Text>
          )}
          <Button label={confirmLogOut ? "Log out anyway" : "Log out"} kind={confirmLogOut ? "danger" : "secondary"} onPress={() => void logOut()} style={{ marginTop: space[4] }} />
        </View>
      )}
      <Field label="Appearance">
        <View style={st.segments} accessibilityRole="radiogroup">
          {APPEARANCE.map((o) => {
            const on = preference === o.value;
            return (
              <Pressable key={o.value} onPress={() => setPreference(o.value)} style={[st.segment, on && st.segmentOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                <Text style={[st.segmentText, on && st.segmentTextOn]}>{o.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </Field>
      <Field label="Your name (shown as Surveyed by)">
        <Input value={userName} onChangeText={setUserName} placeholder="e.g. Stefan Brandt" autoCapitalize="words" />
      </Field>
      <Field label="Server address">
        <Input value={apiUrl} onChangeText={setApiUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://…" />
      </Field>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[4], marginTop: space[3] }}>
        <Button label="Test connection" kind="secondary" onPress={test} />
        <Text style={{ color: colors.textMuted, flex: 1 }}>{check}</Text>
      </View>
      <Button label="Save" onPress={save} style={{ marginTop: space[7] }} />
    </ScrollView>
  );
}

const APPEARANCE: { value: Preference; label: string }[] = [
  { value: "system", label: "Automatic" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const st = themed(() => StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: space[2], height: size["control-xl"] },
  title: { fontSize: type.display, fontWeight: weight.bold, color: colors.text, marginBottom: space[2] },
  account: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[5], marginTop: space[3], borderWidth: 1, borderColor: colors.border },
  accountName: { fontSize: type.body, fontWeight: weight.semibold, color: colors.text },
  muted: { color: colors.textMuted },
  segments: { flexDirection: "row", backgroundColor: colors.surfaceSubtle, borderRadius: radius.md, padding: 3, gap: 3 },
  segment: { flex: 1, height: size["dock-btn"], borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: colors.segmentOn },
  segmentText: { fontSize: type.label, color: colors.textMuted },
  segmentTextOn: { color: colors.text, fontWeight: weight.semibold },
}));
