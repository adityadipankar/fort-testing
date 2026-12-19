import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Icon, type IconName } from "../../components/Icon";
import { useSyncStatus } from "../../components/SyncBadge";
import { TabHeader } from "../../components/TabHeader";
import { Button, Field, Input } from "../../components/ui";
import { createApi } from "../../lib/api";
import { useStore, useStoreApi } from "../../lib/StoreContext";
import { colors, opacity, radius, size, space, themed, type, weight } from "../../theme";
import { useTheme, type Preference } from "../../lib/ThemeContext";

/** Account, as the dashboard's account menu: who is signed in, settings, and Recently Deleted. */
export default function AccountScreen() {
  const { preference, setPreference } = useTheme();
  const store = useStoreApi();
  const settings = useStore((s) => s.settings);
  const [apiUrl, setApiUrl] = useState(settings.apiUrl);
  const [check, setCheck] = useState("");
  const auth = useStore((s) => s.auth);
  // How many items are in Recently Deleted: it lives on the server, so it's looked up each time Account opens, and hidden offline.
  const [deletedCount, setDeletedCount] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      store.trash().then((t) => live && setDeletedCount(t.length), () => live && setDeletedCount(0));
      return () => {
        live = false;
      };
    }, [store]),
  );
  const syncStatus = useSyncStatus();

  const [saved, setSaved] = useState(false);
  const save = async () => {
    await store.updateSettings({ apiUrl: apiUrl.trim() });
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
        <Pressable style={[st.account, st.syncRow, st.profile]} onPress={() => router.push("/profile")} accessibilityRole="button" accessibilityLabel={`${auth.session.user.name}. Profile`}>
          <View style={{ flex: 1 }}>
            <Text style={st.accountName}>{auth.session.user.name}</Text>
            <View style={[st.meta, { marginTop: space[3] }]}>
              <Icon name="phEnvelope" size={size["icon-sm"]} color={colors.textMuted} />
              <Text style={st.muted}>{auth.session.user.email}</Text>
            </View>
            <View style={[st.meta, { marginTop: space[3] }]}>
              <Icon name="phTeam" size={size["icon-sm"]} color={colors.textMuted} />
              <Text style={st.muted}>
                {auth.session.team.name} ({auth.session.role})
              </Text>
            </View>
          </View>
          <Icon name="chevron" size={size["icon-sm"]} color={colors.textFaint} />
        </Pressable>
      )}
      {/* Backup: what "synced" means (on RiggStudio, where the team sees it, or only on this phone). */}
      <Pressable
        style={[st.account, st.syncRow]}
        disabled={!syncStatus.action || syncStatus.syncing}
        onPress={() => void store.sync()}
        accessibilityRole={syncStatus.action ? "button" : undefined}
        accessibilityLabel={[syncStatus.title, syncStatus.detail].filter(Boolean).join(". ")}
      >
        <View style={[st.dot, { backgroundColor: syncStatus.tone }]} />
        <View style={{ flex: 1 }}>
          <Text style={st.accountName}>{syncStatus.title}</Text>
          {syncStatus.detail ? <Text style={[st.muted, { marginTop: space[1] }]}>{syncStatus.detail}</Text> : null}
        </View>
        {/* Only when there is something to back up; pull to refresh still syncs. */}
        {(syncStatus.action || syncStatus.syncing) && (
          <Pressable
            onPress={() => void store.sync()}
            disabled={syncStatus.syncing}
            hitSlop={space[3]}
            style={({ pressed }) => [st.iconBtn, (pressed || syncStatus.syncing) && { opacity: opacity.muted }]}
            accessibilityRole="button"
            accessibilityLabel={syncStatus.syncing ? "Backing up" : "Back up now"}
          >
            <Icon name="sync" size={size["icon-md"]} color={colors.text} />
          </Pressable>
        )}
      </Pressable>
      </View>
      <Field label="Appearance">
        <View style={st.segments} accessibilityRole="radiogroup">
          {APPEARANCE.map((o) => {
            const on = preference === o.value;
            return (
              <Pressable key={o.value} onPress={() => setPreference(o.value)} style={[st.segment, on && st.segmentOn]} accessibilityRole="radio" accessibilityLabel={o.label} accessibilityState={{ selected: on }}>
                <Icon name={o.icon} size={size["icon-md"]} color={on ? colors.text : colors.textMuted} />
              </Pressable>
            );
          })}
        </View>
      </Field>
      {/* Pointing the app at another server is for development only; release builds always use RiggStudio. */}
      {__DEV__ && (
        <>
          <Field label="Server address (development builds only)">
            <Input value={apiUrl} onChangeText={(v) => (setApiUrl(v), setSaved(false))} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://…" />
          </Field>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space[4], marginTop: space[3] }}>
            <Button label="Test connection" kind="secondary" onPress={test} />
            <Button label={saved ? "Saved" : "Save"} icon={saved ? "check" : undefined} onPress={save} />
            <Text style={{ color: colors.textMuted, flex: 1 }}>{check}</Text>
          </View>
        </>
      )}
      <Pressable
        style={[st.row, { marginTop: space[7] }]}
        onPress={() => router.push("/trash")}
        accessibilityRole="button"
        accessibilityLabel={deletedCount ? `Recently Deleted, ${deletedCount} item${deletedCount === 1 ? "" : "s"}` : "Recently Deleted"}
      >
        <Icon name="phTrash" size={size["icon-md"]} color={colors.textMuted} />
        <Text style={st.rowText}>Recently Deleted</Text>
        {deletedCount ? <Text style={st.count}>{deletedCount}</Text> : null}
        <Icon name="chevron" size={size["icon-sm"]} color={colors.textFaint} />
      </Pressable>
      <Text style={st.caption}>Items are deleted permanently 30 days after you delete them.</Text>
    </ScrollView>
    </View>
  );
}

const APPEARANCE: { value: Preference; label: string; icon: IconName }[] = [
  { value: "system", label: "Automatic", icon: "phAuto" },
  { value: "light", label: "Light", icon: "phSun" },
  { value: "dark", label: "Dark", icon: "phMoon" },
];

const st = themed(() => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space[4], backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: space[5], height: size["control-xl"] + space[4], borderWidth: 1, borderColor: colors.border },
  cards: { gap: space[4] },
  dot: { width: size["status-dot"], height: size["status-dot"], borderRadius: radius.full },
  syncRow: { flexDirection: "row", alignItems: "center", gap: space[4] },
  iconBtn: { width: size["control-xl"], height: size["control-xl"], borderRadius: radius.full, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceSubtle },
  count: { fontSize: type.subhead, color: colors.textMuted },
  caption: { fontSize: type.caption2, color: colors.textMuted, marginTop: space[3], paddingHorizontal: space[2] },
  rowText: { flex: 1, fontSize: type.body, color: colors.text },
  account: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[5], borderWidth: 1, borderColor: colors.border },
  accountName: { fontSize: type.body, fontWeight: weight.semibold, color: colors.text },
  muted: { color: colors.textMuted },
  profile: { padding: space[6] },
  meta: { flexDirection: "row", alignItems: "center", gap: space[2] },
  segments: { flexDirection: "row", backgroundColor: colors.surfaceSubtle, borderRadius: radius.md, padding: space[1], gap: space[1] },
  segment: { flex: 1, height: size["dock-btn"], borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: colors.segmentOn },
  segmentText: { fontSize: type.label, color: colors.textMuted },
  segmentTextOn: { color: colors.text, fontWeight: weight.semibold },
}));
