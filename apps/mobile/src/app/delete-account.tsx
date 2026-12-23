import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Icon } from "../components/Icon";
import { SyncBar } from "../components/SyncBadge";
import { Button, Field, Input } from "../components/ui";
import { useStore, useStoreApi } from "../lib/StoreContext";
import { deviceName } from "../lib/device";
import { useTheme } from "../lib/ThemeContext";
import { useInsets } from "../lib/layout";
import { colors, column, radius, sans, size, space, themed, type, weight } from "../theme";

type Plan = Awaited<ReturnType<ReturnType<ReturnType<typeof useStoreApi>["api"]>["deletionPlan"]>>;

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * Delete account, from Profile. Says what goes with the account (teams it is
 * alone in, their projects, any subscription) and what stays (teams others are
 * in, which get its projects), and what blocks it; then asks for DELETE typed
 * out before it deletes the account for good.
 */
export default function DeleteAccountScreen() {
  useTheme();
  const insets = useInsets();
  const store = useStoreApi();
  const email = useStore((s) => s.auth?.session.user.email ?? "");
  const pending = store.pendingCount();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    store
      .api()
      .deletionPlan()
      .then((p) => live && setPlan(p))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [store]);

  const remove = async () => {
    setError("");
    setBusy(true);
    try {
      await store.deleteAccount();
      router.replace("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const blocked = !!plan?.blockers.length;
  return (
    <KeyboardAvoidingView behavior="padding" enabled={Platform.OS === "android"} style={[st.root, { paddingTop: insets.top }]}>
      <SyncBar />
      <View style={[st.nav, column]}>
        <Pressable onPress={() => router.back()} style={st.back} accessibilityLabel="Back to Profile">
          <Icon name="back" size={18} color={colors.brand} />
          <Text style={st.backText}>Profile</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
      </View>
      <ScrollView contentContainerStyle={{ ...column, paddingHorizontal: space[5], paddingBottom: space[9] + insets.bottom }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Text style={st.title}>Delete account</Text>
        <Text style={st.body}>This deletes {email || "your account"} for good. You can&apos;t undo it.</Text>

        {!plan && !error && <ActivityIndicator style={{ marginTop: space[7] }} color={colors.textMuted} />}

        {plan && (
          <View style={[st.card, { marginTop: space[6] }]}>
            {plan.teamsDeleted.map((t) => (
              <Text key={t.id} style={st.item}>
                <Text style={st.strong}>{t.name}</Text> is deleted too, with {plural(t.projects, "project")} and all their sketches and flowmaps.
                {t.subscriptionId ? " Its subscription is canceled now, with no refund for the rest of the period." : ""}
              </Text>
            ))}
            {plan.teamsLeft.map((t) => (
              <Text key={t.id} style={st.item}>
                You leave <Text style={st.strong}>{t.name}</Text>.{" "}
                {t.projects ? `Your ${plural(t.projects, "project")} there pass to its owner.` : "The team and its work stay."}
              </Text>
            ))}
            <Text style={st.item}>Your profile, sign-ins and access to projects shared with you are removed.</Text>
          </View>
        )}

        {plan?.blockers.map((b) => (
          <Text key={b} style={[st.warn, { marginTop: space[5] }]}>
            {b} You can change roles in Team on the web.
          </Text>
        ))}

        {pending > 0 && (
          <Text style={[st.warn, { marginTop: space[5] }]}>
            {plural(pending, "change")} on this {deviceName} {pending === 1 ? "hasn't" : "haven't"} synced and will be lost.
          </Text>
        )}

        {plan && !blocked && (
          <>
            <View style={{ marginTop: space[4] }}>
              <Field label="Type DELETE to confirm">
                <Input value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} placeholder="DELETE" accessibilityLabel="Type DELETE to confirm" />
              </Field>
            </View>
            <Button label={busy ? "Deleting…" : "Delete my account"} kind="danger" disabled={typed.trim() !== "DELETE" || busy} onPress={() => void remove()} style={{ marginTop: space[4] }} />
          </>
        )}
        {error ? <Text style={[st.warn, { marginTop: space[5] }]}>{error}</Text> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const st = themed(() =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.canvas },
    nav: { flexDirection: "row", alignItems: "center", paddingRight: space[5] },
    back: { flexDirection: "row", alignItems: "center", gap: space[2], height: size["control-xl"], paddingHorizontal: space[5] },
    backText: { color: colors.brand, fontFamily: sans, fontSize: type.callout },
    title: { fontFamily: sans, fontSize: type.display, fontWeight: weight.bold, color: colors.text, marginBottom: space[2] },
    body: { fontFamily: sans, fontSize: type.body, color: colors.text },
    card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[5], borderWidth: 1, borderColor: colors.border, gap: space[4] },
    item: { fontFamily: sans, fontSize: type.callout, color: colors.text },
    strong: { fontWeight: weight.semibold },
    warn: { fontFamily: sans, fontSize: type.callout, color: colors.danger },
  }),
);
