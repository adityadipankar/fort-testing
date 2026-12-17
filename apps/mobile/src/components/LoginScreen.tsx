import { useState, type ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useStore, useStoreApi } from "../lib/StoreContext";
import { colors, radius, shadow } from "../theme";
import { BrandLockup } from "./Brand";
import { Icon } from "./Icon";

type Mode = "login" | "signup" | "join";

const COPY: Record<Mode, { title: string; sub: string; cta: string }> = {
  login: { title: "Welcome back", sub: "Log in once on this device. After that you can survey offline.", cta: "Log in" },
  signup: { title: "Create your account", sub: "Start a team. We'll add a sample project so you can look around.", cta: "Create account" },
  join: { title: "Join your team", sub: "Paste the invite link or code a colleague sent you.", cta: "Join team" },
};

/** Log in, create a team, or join one with an invite code. */
export function LoginScreen() {
  const insets = useSafeAreaInsets();
  const store = useStoreApi();
  const apiUrl = useStore((s) => s.settings.apiUrl);
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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

  const ready = !!(email.trim() && password && (mode === "login" || (name.trim() && (mode === "signup" || invite.trim()))));
  const copy = COPY[mode];

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: colors.surface }}>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24, paddingHorizontal: 24 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={st.panel}>
          <BrandLockup size={32} />
          <Text style={st.title}>{copy.title}</Text>
          <Text style={st.sub}>{copy.sub}</Text>

          <View style={st.tabs}>
            {(["login", "signup", "join"] as const).map((m) => (
              <Pressable
                key={m}
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === m }}
                onPress={() => (setMode(m), setError(""))}
                style={[st.tab, mode === m && st.tabOn]}
              >
                <Text style={[st.tabText, mode === m && st.tabTextOn]}>{m === "login" ? "Log in" : m === "signup" ? "Sign up" : "Invite"}</Text>
              </Pressable>
            ))}
          </View>

          {mode !== "login" && <Field label="Full name" value={name} onChangeText={setName} autoCapitalize="words" textContentType="name" autoComplete="name" placeholder="Jane Cooper" />}
          {mode === "join" && (
            <Field label="Invite link or code" value={invite} onChangeText={setInvite} autoCapitalize="none" autoCorrect={false} placeholder="riggstudio.app/join?invite=…" />
          )}
          <Field
            label="Work email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            placeholder="you@company.com"
          />
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            textContentType={mode === "login" ? "password" : "newPassword"}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            autoCapitalize="none"
            placeholder={mode === "login" ? "" : "At least 8 characters"}
            onSubmitEditing={() => ready && !busy && void submit()}
            accessory={
              <Pressable onPress={() => setShowPassword((v) => !v)} hitSlop={8} accessibilityLabel={showPassword ? "Hide password" : "Show password"} style={st.reveal}>
                <Text style={st.revealText}>{showPassword ? "Hide" : "Show"}</Text>
              </Pressable>
            }
          />
          {mode === "signup" && <Field label="Company" optional value={teamName} onChangeText={setTeamName} autoCapitalize="words" autoComplete="organization" placeholder="Acme AV Integration" />}

          {error ? (
            <View style={st.error} accessibilityRole="alert">
              <Icon name="info" size={16} color={colors.danger} />
              <Text style={st.errorText}>{error}</Text>
            </View>
          ) : null}

          <Pressable
            onPress={() => void submit()}
            disabled={busy || !ready}
            accessibilityRole="button"
            style={({ pressed }) => [st.cta, (busy || !ready) && { opacity: 0.5 }, pressed && { opacity: 0.85 }]}
          >
            {busy ? <ActivityIndicator color="#fff" /> : null}
            <Text style={st.ctaText}>{busy ? "One moment" : copy.cta}</Text>
          </Pressable>

          <Pressable onPress={() => setShowServer((v) => !v)} style={{ marginTop: 24, alignSelf: "center" }} hitSlop={8}>
            <Text style={st.link}>{showServer ? "Hide server address" : "Use a different server"}</Text>
          </Pressable>
          {showServer && <Field label="Server address" value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://…" />}
        </View>
        <Text style={st.legal}>Rigg Survey · part of RiggStudio</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({ label, optional, accessory, ...props }: TextInputProps & { label: string; optional?: boolean; accessory?: ReactNode }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ marginTop: 16 }}>
      <Text style={st.label}>
        {label}
        {optional ? <Text style={st.optional}> optional</Text> : null}
      </Text>
      <View style={[st.inputWrap, focused && st.inputFocused]}>
        <TextInput
          placeholderTextColor={colors.textFaint}
          {...props}
          onFocus={(e) => (setFocused(true), props.onFocus?.(e))}
          onBlur={(e) => (setFocused(false), props.onBlur?.(e))}
          style={[st.input, accessory ? { paddingRight: 72 } : null]}
        />
        {accessory}
      </View>
    </View>
  );
}

/** Accepts the full invite link or just the code. */
export function inviteCode(text: string) {
  const t = text.trim();
  const m = t.match(/[?&]invite=([^&#\s]+)/);
  return m ? decodeURIComponent(m[1]!) : t;
}

const st = StyleSheet.create({
  panel: { width: "100%", maxWidth: 420, alignSelf: "center" },
  title: { fontSize: 30, lineHeight: 36, fontWeight: "700", color: colors.text, letterSpacing: -0.5, marginTop: 36 },
  sub: { color: colors.textMuted, fontSize: 16, lineHeight: 22, marginTop: 6 },
  tabs: { flexDirection: "row", backgroundColor: colors.surfaceSubtle, borderRadius: radius.m, padding: 4, gap: 4, marginTop: 24, marginBottom: 4 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", height: 36, borderRadius: radius.s },
  tabOn: { backgroundColor: "#fff", ...shadow },
  tabText: { color: colors.textMuted, fontWeight: "600", fontSize: 15 },
  tabTextOn: { color: colors.text },
  label: { fontSize: 14, fontWeight: "600", color: colors.text, marginBottom: 6 },
  optional: { fontWeight: "400", color: colors.textFaint },
  inputWrap: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderWidth: 1, borderColor: colors.border, borderRadius: radius.m, minHeight: 50 },
  inputFocused: { borderColor: colors.ink, borderWidth: 1.5 },
  input: { flex: 1, width: "100%", minWidth: 0, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, color: colors.text },
  reveal: { position: "absolute", right: 0, top: 0, bottom: 0, paddingHorizontal: 14, justifyContent: "center" },
  revealText: { color: colors.textMuted, fontWeight: "600", fontSize: 14 },
  error: { flexDirection: "row", gap: 8, alignItems: "flex-start", backgroundColor: "#fdecec", borderRadius: radius.m, padding: 12, marginTop: 16 },
  errorText: { color: colors.danger, flex: 1, fontSize: 15, lineHeight: 20 },
  cta: { marginTop: 24, height: 52, borderRadius: radius.m, backgroundColor: colors.brand, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  ctaText: { color: "#fff", fontSize: 17, fontWeight: "600" },
  link: { color: colors.brand, fontWeight: "600", fontSize: 15 },
  legal: { marginTop: "auto", paddingTop: 32, textAlign: "center", color: colors.textFaint, fontSize: 13 },
});
