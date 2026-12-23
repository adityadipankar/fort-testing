import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import type { CommentLevel, NotificationPrefs } from "@signal/core";
import { Avatar } from "../../components/Avatar";
import { Icon, type IconName } from "../../components/Icon";
import { TabHeader } from "../../components/TabHeader";
import { Button, Field, Input } from "../../components/ui";
import { createApi } from "../../lib/api";
import { useStore, useStoreApi } from "../../lib/StoreContext";
import { colors, column, opacity, radius, sans, size, space, themed, type, weight } from "../../theme";
import { useTheme, type Preference } from "../../lib/ThemeContext";
import { deviceName } from "../../lib/device";
import { showTour } from "../../lib/tour";
import { disablePush, enablePush, openPhoneSettings, pushPermission, supported as pushSupported, type PushPermission } from "../../lib/push";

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
    <TabHeader title="Account" syncInTitle />
    <ScrollView contentContainerStyle={{ ...column, paddingHorizontal: space[5], paddingBottom: space[9] }} keyboardShouldPersistTaps="handled">
      {/* The cards sit one card-gap apart, as the cards on the other tabs. */}
      <View style={st.cards}>
      {auth && (
        <Pressable style={[st.account, st.syncRow, st.profile]} onPress={() => router.push("/profile")} accessibilityRole="button" accessibilityLabel={`${auth.session.user.name}. Profile`}>
          <Avatar />
          <View style={{ flex: 1 }}>
            <Text style={st.accountName}>{auth.session.user.name}</Text>
            <View style={[st.meta, { marginTop: space[6] }]}>
              <Icon name="phEnvelope" size={size["icon-md"]} color={colors.textMuted} />
              <Text style={st.metaText}>{auth.session.user.email}</Text>
            </View>
            <View style={[st.meta, { marginTop: space[6] }]}>
              <Icon name="phTeam" size={size["icon-md"]} color={colors.textMuted} />
              <Text style={st.metaText}>
                {auth.session.team.name} ({auth.session.role})
              </Text>
            </View>
          </View>
          <Icon name="chevron" size={size["icon-sm"]} color={colors.textFaint} />
        </Pressable>
      )}
      </View>
      {auth && pushSupported && <PushSettings />}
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
      <Pressable style={[st.row, { marginTop: space[7] }]} onPress={showTour} accessibilityRole="button" accessibilityLabel="Replay tour">
        <Icon name="play" size={size["icon-md"]} color={colors.textMuted} />
        <Text style={st.rowText}>Replay tour</Text>
        <Icon name="chevron" size={size["icon-sm"]} color={colors.textFaint} />
      </Pressable>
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

const COMMENTS: { value: CommentLevel; label: string }[] = [
  { value: "all", label: "All" },
  { value: "mentions", label: "Mentions and replies" },
  { value: "none", label: "None" },
];

/**
 * Push notifications for this account (the same Settings > Notifications as
 * RiggStudio on the web), and whether this phone lets Rigg Survey show them.
 */
function PushSettings() {
  const store = useStoreApi();
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [perm, setPerm] = useState<PushPermission>("undetermined");
  const [error, setError] = useState("");
  useFocusEffect(
    useCallback(() => {
      let live = true;
      store.api().notificationPrefs().then((p) => live && setPrefs(p), () => live && setError("Connect to the internet to change notifications."));
      void pushPermission().then((p) => live && setPerm(p));
      return () => {
        live = false;
      };
    }, [store]),
  );
  const set = async (patch: Partial<NotificationPrefs>) => {
    if (!prefs) return;
    const before = prefs;
    setPrefs({ ...prefs, ...patch });
    setError("");
    try {
      setPrefs(await store.api().setNotificationPrefs(patch));
    } catch {
      setPrefs(before);
      setError("Couldn't save. Check your connection and try again.");
    }
  };
  const toggle = async (on: boolean) => {
    await set({ push: on });
    const api = store.api();
    if (on) setPerm(await enablePush(api, { force: true }).catch(() => perm));
    else await disablePush(api);
  };
  const on = !!prefs?.push;
  return (
    <Field label="Notifications">
      <View style={st.row}>
        <Icon name="phBell" size={size["icon-md"]} color={colors.textMuted} />
        <Text style={st.rowText}>Push notifications</Text>
        <Switch
          value={on}
          disabled={!prefs}
          onValueChange={(v) => void toggle(v)}
          trackColor={{ true: colors.brand, false: colors.fieldFill }}
          thumbColor={colors.onBrand}
          ios_backgroundColor={colors.fieldFill}
          accessibilityLabel="Push notifications"
          style={{ alignSelf: "center" }}
        />
      </View>
      {error ? (
        <Text style={st.caption}>{error}</Text>
      ) : on && perm === "denied" ? (
        <Pressable onPress={openPhoneSettings} accessibilityRole="button">
          <Text style={st.caption}>
            Your {deviceName} is blocking notifications from Rigg Survey. <Text style={st.link}>Open Settings</Text> to allow them.
          </Text>
        </Pressable>
      ) : (
        <Text style={st.caption}>Comments, invites, seat requests and client approvals from RiggStudio.</Text>
      )}
      {on && (
        <>
          <View style={[st.row, { marginTop: space[4] }]}>
            <Icon name="phSpeaker" size={size["icon-md"]} color={colors.textMuted} />
            <Text style={st.rowText}>Sound</Text>
            <Switch
              value={!!prefs?.pushSound}
              onValueChange={(v) => void set({ pushSound: v })}
              trackColor={{ true: colors.brand, false: colors.fieldFill }}
              thumbColor={colors.onBrand}
              ios_backgroundColor={colors.fieldFill}
              accessibilityLabel="Notification sound"
              style={{ alignSelf: "center" }}
            />
          </View>
          <Text style={st.subLabel}>File comments</Text>
          <View style={st.segments} accessibilityRole="radiogroup">
            {COMMENTS.map((o) => {
              const picked = prefs?.pushComments === o.value;
              return (
                <Pressable key={o.value} onPress={() => void set({ pushComments: o.value })} style={[st.segment, picked && st.segmentOn]} accessibilityRole="radio" accessibilityLabel={o.label} accessibilityState={{ selected: picked }}>
                  <Text style={[st.segmentText, picked && st.segmentTextOn]} numberOfLines={1}>
                    {o.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </Field>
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
  count: { fontFamily: sans, fontSize: type.subhead, color: colors.textMuted },
  caption: { fontFamily: sans, fontSize: type.caption2, color: colors.textMuted, marginTop: space[3], paddingHorizontal: space[2] },
  rowText: { flex: 1, fontFamily: sans, fontSize: type.body, color: colors.text },
  account: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[5], borderWidth: 1, borderColor: colors.border },
  accountName: { fontFamily: sans, fontSize: type.body, fontWeight: weight.semibold, color: colors.text },
  muted: { color: colors.textMuted },
  profile: { padding: space[6] },
  meta: { flexDirection: "row", alignItems: "center", gap: space[3] },
  // Email and team: the name's size, in regular weight.
  metaText: { flex: 1, fontFamily: sans, fontSize: type.body, fontWeight: weight.regular, color: colors.textMuted },
  segments: { flexDirection: "row", backgroundColor: colors.surfaceSubtle, borderRadius: radius.md, padding: space[1], gap: space[1] },
  // Wider for a longer label, so none is cut off in a narrow window.
  segment: { flexGrow: 1, flexShrink: 1, flexBasis: "auto", paddingHorizontal: space[3], height: size["dock-btn"], borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: colors.segmentOn },
  segmentText: { fontFamily: sans, fontSize: type.label, color: colors.textMuted },
  segmentTextOn: { color: colors.text, fontWeight: weight.semibold },
  link: { color: colors.brand, fontWeight: weight.semibold },
  subLabel: { fontFamily: sans, fontSize: type.caption2, color: colors.textMuted, marginTop: space[5], marginBottom: space[2], paddingHorizontal: space[2] },
}));
