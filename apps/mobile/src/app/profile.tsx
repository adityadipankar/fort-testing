import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../components/Icon";
import { SyncBadge } from "../components/SyncBadge";
import { Button, Field, Input } from "../components/ui";
import { useStore, useStoreApi } from "../lib/StoreContext";
import { useTheme } from "../lib/ThemeContext";
import { colors, radius, size, space, themed, type, weight } from "../theme";

/** Who is signed in: the name on their sketches, their email and team, and Log out. Opened from the card at the top of Account. */
export default function ProfileScreen() {
  useTheme();
  const insets = useSafeAreaInsets();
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
    <View style={[st.root, { paddingTop: insets.top }]}>
      <View style={st.nav}>
        <Pressable onPress={() => router.back()} style={st.back} accessibilityLabel="Back to Account">
          <Icon name="back" size={18} color={colors.brand} />
          <Text style={st.backText}>Account</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <SyncBadge />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space[5], paddingBottom: space[9] + insets.bottom }} keyboardShouldPersistTaps="handled">
        <Text style={st.title}>Profile</Text>
        <Field label="Your name (shown as Surveyed by)">
          <Input value={userName} onChangeText={(v) => (setUserName(v), setSaved(false))} placeholder="e.g. Stefan Brandt" autoCapitalize="words" />
        </Field>
        <Button label={saved ? "Saved" : "Save"} icon={saved ? "check" : undefined} disabled={userName.trim() === savedName} onPress={() => void save()} style={{ marginTop: space[3] }} />
        {auth && (
          <View style={[st.card, { marginTop: space[7] }]}>
            <View style={st.meta}>
              <Icon name="phEnvelope" size={size["icon-md"]} color={colors.textMuted} />
              <View>
                <Text style={st.label}>Email</Text>
                <Text style={st.value}>{auth.session.user.email}</Text>
              </View>
            </View>
            <View style={[st.meta, { marginTop: space[4] }]}>
              <Icon name="phTeam" size={size["icon-md"]} color={colors.textMuted} />
              <View>
                <Text style={st.label}>Team</Text>
                <Text style={st.value}>
                  {auth.session.team.name} ({auth.session.role})
                </Text>
              </View>
            </View>
          </View>
        )}
        <View style={{ marginTop: space[9], gap: space[4] }}>
          {confirmLogOut && (
            <Text style={{ color: colors.danger }}>
              {pending} change{pending === 1 ? " is" : "s are"} only on this phone and will be lost. Sync first from Account, or log out anyway.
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
    </View>
  );
}

const st = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  nav: { flexDirection: "row", alignItems: "center", paddingRight: space[5] },
  back: { flexDirection: "row", alignItems: "center", gap: space[2], height: size["control-xl"], paddingHorizontal: space[5] },
  backText: { color: colors.brand, fontSize: type.callout },
  title: { fontSize: type.display, fontWeight: weight.bold, color: colors.text, marginBottom: space[2] },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[5], borderWidth: 1, borderColor: colors.border },
  meta: { flexDirection: "row", alignItems: "center", gap: space[4] },
  label: { fontSize: type.caption, color: colors.textMuted },
  value: { fontSize: type.body, color: colors.text, marginTop: space[1] },
  row: { alignItems: "center", justifyContent: "center", backgroundColor: colors.surface, borderRadius: radius.lg, height: size["control-xl"] + space[4], borderWidth: 1, borderColor: colors.border },
  danger: { fontSize: type.body, color: colors.danger, fontWeight: weight.semibold },
  deleteLink: { alignSelf: "center", paddingVertical: space[3] },
  deleteText: { fontSize: type.callout, color: colors.textMuted },
}));
