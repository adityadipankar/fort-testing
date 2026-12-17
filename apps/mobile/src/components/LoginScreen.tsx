import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useStore, useStoreApi } from "../lib/StoreContext";
import { colors, radius } from "../theme";
import { Button, Field, Input } from "./ui";

type Mode = "login" | "signup" | "join";

/** Log in, create a team, or join one with an invite code. */
export function LoginScreen() {
  const insets = useSafeAreaInsets();
  const store = useStoreApi();
  const apiUrl = useStore((s) => s.settings.apiUrl);
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [teamName, setTeamName] = useState("");
  const [invite, setInvite] = useState("");
  const [server, setServer] = useState(apiUrl);
  const [showServer, setShowServer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setError("");
    setBusy(true);
    try {
      if (server.trim() && server.trim() !== apiUrl) await store.updateSettings({ apiUrl: server.trim() });
      if (mode === "login") await store.logIn(email.trim(), password);
      else
        await store.signUp({
          name: name.trim(),
          email: email.trim(),
          password,
          ...(mode === "signup" ? { teamName: teamName.trim() || undefined } : { inviteCode: inviteCode(invite) }),
        });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const ready = email.trim() && password && (mode === "login" || (name.trim() && (mode === "signup" || invite.trim())));

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 48, paddingHorizontal: 24, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={st.title}>{mode === "login" ? "Log in" : mode === "signup" ? "Create your team" : "Join your team"}</Text>
        <Text style={st.sub}>
          {mode === "login"
            ? "Sign in once on this device. You can keep surveying offline after that."
            : mode === "signup"
              ? "You will be the team owner and can invite colleagues from the web app."
              : "Paste the invite link or code a colleague sent you."}
        </Text>

        <View style={st.tabs}>
          {(["login", "signup", "join"] as const).map((m) => (
            <Pressable key={m} onPress={() => (setMode(m), setError(""))} style={[st.tab, mode === m && st.tabOn]}>
              <Text style={[st.tabText, mode === m && st.tabTextOn]}>{m === "login" ? "Log in" : m === "signup" ? "New team" : "Invite"}</Text>
            </Pressable>
          ))}
        </View>

        {mode !== "login" && (
          <Field label="Your name">
            <Input value={name} onChangeText={setName} autoCapitalize="words" textContentType="name" placeholder="e.g. Stefan Brandt" />
          </Field>
        )}
        {mode === "join" && (
          <Field label="Invite link or code">
            <Input value={invite} onChangeText={setInvite} autoCapitalize="none" autoCorrect={false} placeholder="https://…/join?invite=…" />
          </Field>
        )}
        <Field label="Email">
          <Input value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" autoComplete="email" />
        </Field>
        <Field label={mode === "login" ? "Password" : "Password (at least 8 characters)"}>
          <Input value={password} onChangeText={setPassword} secureTextEntry textContentType={mode === "login" ? "password" : "newPassword"} autoCapitalize="none" />
        </Field>
        {mode === "signup" && (
          <Field label="Team or company name (optional)">
            <Input value={teamName} onChangeText={setTeamName} autoCapitalize="words" placeholder="e.g. Fort AV" />
          </Field>
        )}

        {error ? <Text style={st.error}>{error}</Text> : null}
        <Button label={busy ? "Please wait…" : mode === "login" ? "Log in" : mode === "signup" ? "Create account" : "Join team"} onPress={submit} disabled={busy || !ready} style={{ marginTop: 20 }} />

        <Pressable onPress={() => setShowServer((v) => !v)} style={{ marginTop: 28 }}>
          <Text style={st.link}>{showServer ? "Hide server address" : "Server address"}</Text>
        </Pressable>
        {showServer && (
          <Field label="Server address">
            <Input value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://…" />
          </Field>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Accepts the full invite link or just the code. */
export function inviteCode(text: string) {
  const t = text.trim();
  const m = t.match(/[?&]invite=([^&#\s]+)/);
  return m ? decodeURIComponent(m[1]!) : t;
}

const st = StyleSheet.create({
  title: { fontSize: 30, fontWeight: "700", color: colors.text },
  sub: { color: colors.textMuted, fontSize: 15, marginTop: 6, marginBottom: 20, lineHeight: 21 },
  tabs: { flexDirection: "row", backgroundColor: colors.surfaceSubtle, borderRadius: radius.m, padding: 3, marginBottom: 12 },
  tab: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: radius.s },
  tabOn: { backgroundColor: colors.surface },
  tabText: { color: colors.textMuted, fontWeight: "600" },
  tabTextOn: { color: colors.text },
  error: { color: colors.danger, marginTop: 14 },
  link: { color: colors.brand, fontWeight: "600" },
});
