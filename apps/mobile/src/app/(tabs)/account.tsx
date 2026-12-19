import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Icon } from "../../components/Icon";
import { useSyncStatus } from "../../components/SyncBadge";
import { TabHeader } from "../../components/TabHeader";
import { Button, Field, Input } from "../../components/ui";
import { createApi } from "../../lib/api";
import { useStore, useStoreApi } from "../../lib/StoreContext";
import { colors, radius, size, space, themed, type, weight } from "../../theme";
import { useTheme, type Preference } from "../../lib/ThemeContext";

/** Account, as the dashboard's account menu: who is signed in, settings, and the Trash. */
export default function AccountScreen() {
  const { preference, setPreference } = useTheme();
  const store = useStoreApi();
  const settings = useStore((s) => s.settings);
  const [apiUrl, setApiUrl] = useState(settings.apiUrl);
  const [userName, setUserName] = useState(settings.userName);
  const [check, setCheck] = useState("");
  const auth = useStore((s) => s.auth);
  const [confirmLogOut, setConfirmLogOut] = useState(false);
  const pending = store.pendingCount();
  const syncStatus = useSyncStatus();
  const syncing = useStore((s) => s.sync.state === "syncing");
  const lastSyncedAt = useStore((s) => s.sync.lastSyncedAt);

  const logOut = async () => {
    // Unsynced edits are lost on log out, so ask once when there are any.
    if (pending > 0 && !confirmLogOut) return setConfirmLogOut(true);
    await store.logOut();
    router.replace("/");
  };

  const [saved, setSaved] = useState(false);
  const save = async () => {
    await store.updateSettings({ apiUrl: apiUrl.trim(), userName: userName.trim() });
    setSaved(true);
    void store.sync();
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
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
    <TabHeader title="Account" />
    <ScrollView contentContainerStyle={{ paddingHorizontal: space[5], paddingBottom: space[9] }} keyboardShouldPersistTaps="handled">
      {/* The cards sit one card-gap apart, as the cards on the other tabs. */}
      <View style={st.cards}>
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
      <View style={st.account}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
          <View style={[st.dot, { backgroundColor: syncStatus.tone }]} />
          <Text style={[st.accountName, { flex: 1 }]}>{syncStatus.label}</Text>
          <Button label={syncing ? "Syncing…" : "Sync now"} kind="secondary" icon="sync" disabled={syncing} onPress={() => void store.sync()} />
        </View>
        <Text style={[st.muted, { marginTop: space[3] }]}>
          {lastSyncedAt ? `Last synced ${new Date(lastSyncedAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : "Not synced yet"}
          {pending ? ` · ${pending} change${pending === 1 ? "" : "s"} waiting on this device` : ""}
        </Text>
      </View>
      <Pressable style={st.row} onPress={() => router.push("/trash")} accessibilityRole="button" accessibilityLabel="Trash">
        <Icon name="phTrash" size={size["icon-md"]} color={colors.textMuted} />
        <Text style={st.rowText}>Trash</Text>
        <Icon name="chevron" size={size["icon-sm"]} color={colors.textFaint} />
      </Pressable>
      </View>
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
        <Input value={userName} onChangeText={(v) => (setUserName(v), setSaved(false))} placeholder="e.g. Stefan Brandt" autoCapitalize="words" />
      </Field>
      <Field label="Server address">
        <Input value={apiUrl} onChangeText={(v) => (setApiUrl(v), setSaved(false))} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://…" />
      </Field>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[4], marginTop: space[3] }}>
        <Button label="Test connection" kind="secondary" onPress={test} />
        <Text style={{ color: colors.textMuted, flex: 1 }}>{check}</Text>
      </View>
      <Button label={saved ? "Saved" : "Save"} icon={saved ? "check" : undefined} onPress={save} style={{ marginTop: space[7] }} />
    </ScrollView>
    </View>
  );
}

const APPEARANCE: { value: Preference; label: string }[] = [
  { value: "system", label: "Automatic" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const st = themed(() => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space[4], backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: space[5], height: size["control-xl"] + space[4], borderWidth: 1, borderColor: colors.border },
  cards: { gap: space[4] },
  dot: { width: size["status-dot"], height: size["status-dot"], borderRadius: radius.full },
  rowText: { flex: 1, fontSize: type.body, color: colors.text },
  account: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[5], borderWidth: 1, borderColor: colors.border },
  accountName: { fontSize: type.body, fontWeight: weight.semibold, color: colors.text },
  muted: { color: colors.textMuted },
  segments: { flexDirection: "row", backgroundColor: colors.surfaceSubtle, borderRadius: radius.md, padding: space[1], gap: space[1] },
  segment: { flex: 1, height: size["dock-btn"], borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: colors.segmentOn },
  segmentText: { fontSize: type.label, color: colors.textMuted },
  segmentTextOn: { color: colors.text, fontWeight: weight.semibold },
}));
