import { useState, type ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { checkPassword, PASSWORD_MAX, PASSWORD_MIN, type PasswordCheck } from "@signal/core";
import { useStore, useStoreApi } from "../lib/StoreContext";
import { colors, radius } from "../theme";
import { BrandMark } from "./Brand";
import { Icon } from "./Icon";

type Mode = "login" | "signup" | "join";

const INK = "#212c28";
const ON_DARK = "#f9fbfa";
const FILL = "#eef1ef";

const COPY: Record<Mode, { title: string; sub: string; cta: string }> = {
  login: { title: "Log in to Rigg Survey", sub: "Log in once. After that you can survey offline.", cta: "Log in" },
  signup: { title: "Create your account", sub: "We'll start your team with a sample project.", cta: "Create account" },
  join: { title: "Join your team", sub: "Paste the invite link a colleague sent you.", cta: "Join team" },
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

  const pwCheck = checkPassword(password, { email: email.trim(), name: name.trim(), teamName: mode === "signup" ? teamName.trim() : undefined });
  const ready = !!(email.trim() && password && (mode === "login" || (name.trim() && pwCheck.ok && (mode === "signup" || invite.trim()))));
  const copy = COPY[mode];

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: colors.surface }}>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24, paddingHorizontal: 24 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={st.panel}>
          <View style={{ alignItems: "center" }}>
            <BrandMark size={48} />
          </View>
          <Text style={st.title}>{copy.title}</Text>
          <Text style={st.sub}>{copy.sub}</Text>
          <View style={{ height: 12 }} />

          {mode !== "login" && <Field label="Full name" value={name} onChangeText={setName} autoCapitalize="words" textContentType="name" autoComplete="name" placeholder="Enter your name" />}
          {mode === "join" && (
            <Field label="Invite link or code" value={invite} onChangeText={setInvite} autoCapitalize="none" autoCorrect={false} placeholder="riggstudio.app/join?invite=…" />
          )}
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            placeholder="Enter your email address"
          />
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            textContentType={mode === "login" ? "password" : "newPassword"}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            autoCapitalize="none"
            placeholder={mode === "login" ? "Enter your password" : `At least ${PASSWORD_MIN} characters`}
            maxLength={mode === "login" ? undefined : PASSWORD_MAX}
            onSubmitEditing={() => ready && !busy && void submit()}
            accessory={
              <Pressable onPress={() => setShowPassword((v) => !v)} hitSlop={8} accessibilityLabel={showPassword ? "Hide password" : "Show password"} style={st.reveal}>
                <Icon name="eye" size={20} color={showPassword ? colors.text : colors.textFaint} />
              </Pressable>
            }
          />
          {mode !== "login" && <PasswordMeter check={pwCheck} empty={!password} />}
          {mode === "signup" && <Field label="Company" optional value={teamName} onChangeText={setTeamName} autoCapitalize="words" autoComplete="organization" placeholder="Your company or team" />}

          {error ? (
            <View style={st.error} accessibilityRole="alert">
              <Icon name="alert" size={16} color={colors.danger} />
              <Text style={st.errorText}>{error}</Text>
            </View>
          ) : null}

          <Pressable
            onPress={() => void submit()}
            disabled={busy || !ready}
            accessibilityRole="button"
            style={({ pressed }) => [st.cta, (busy || !ready) && { opacity: 0.5 }, pressed && { opacity: 0.85 }]}
          >
            {busy ? <ActivityIndicator color={ON_DARK} /> : null}
            <Text style={st.ctaText}>{busy ? "One moment" : copy.cta}</Text>
          </Pressable>

          <View style={st.switchRow}>
            {mode === "login" ? (
              <>
                <Text style={st.switchText}>{"Don't have an account yet? "}</Text>
                <Link label="Sign up" onPress={() => (setMode("signup"), setError(""))} />
              </>
            ) : (
              <>
                <Text style={st.switchText}>Already have an account? </Text>
                <Link label="Log in" onPress={() => (setMode("login"), setError(""))} />
              </>
            )}
          </View>
          <View style={[st.switchRow, { marginTop: 12 }]}>
            {mode !== "join" ? <Link label="I have an invite link" onPress={() => (setMode("join"), setError(""))} /> : null}
            {mode !== "join" ? <Text style={st.switchText}>{"   ·   "}</Text> : null}
            <Link label={showServer ? "Hide server" : "Server address"} onPress={() => setShowServer((v) => !v)} />
          </View>
          {showServer && <Field label="Server address" value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://…" />}
        </View>
        <Text style={st.legal}>© {new Date().getFullYear()} RiggStudio</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="link">
      <Text style={st.link}>{label}</Text>
    </Pressable>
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

const METER = ["", colors.danger, colors.warning, colors.brand, colors.brand];

/** Live strength bars and the one thing to fix, under the new-password field. */
function PasswordMeter({ check, empty }: { check: PasswordCheck; empty: boolean }) {
  if (empty) return <Text style={st.pwHint}>Use a phrase you{"'"}ll remember, like four unrelated words. No symbols needed.</Text>;
  return (
    <View accessibilityLiveRegion="polite">
      <View style={st.pwBars}>
        {[1, 2, 3, 4].map((i) => (
          <View key={i} style={[st.pwBar, check.strength >= i && { backgroundColor: METER[check.strength] }]} />
        ))}
      </View>
      <Text style={st.pwHint}>
        <Text style={st.pwLabel}>{check.label}. </Text>
        {check.problems[0] ?? (check.strength === 4 ? "Great, this is hard to guess." : "Good. A few more words make it stronger.")}
      </Text>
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
  panel: { width: "100%", maxWidth: 380, alignSelf: "center", marginTop: 40 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: "600", color: colors.text, letterSpacing: -0.4, marginTop: 20, textAlign: "center" },
  sub: { color: colors.textMuted, fontSize: 15, lineHeight: 21, marginTop: 6, textAlign: "center" },
  label: { fontSize: 14, fontWeight: "500", color: colors.text, marginBottom: 6 },
  optional: { fontWeight: "400", color: colors.textFaint },
  inputWrap: { flexDirection: "row", alignItems: "center", backgroundColor: FILL, borderWidth: 1, borderColor: FILL, borderRadius: radius.m, minHeight: 50 },
  inputFocused: { borderColor: INK, backgroundColor: "#fff" },
  input: { flex: 1, width: "100%", minWidth: 0, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, color: colors.text },
  reveal: { position: "absolute", right: 0, top: 0, bottom: 0, paddingHorizontal: 14, justifyContent: "center" },
  error: { flexDirection: "row", gap: 8, alignItems: "flex-start", backgroundColor: "#faf1e6", borderRadius: radius.m, padding: 12, marginTop: 16 },
  errorText: { color: colors.danger, flex: 1, fontSize: 15, lineHeight: 20 },
  cta: { marginTop: 24, height: 52, borderRadius: radius.m, backgroundColor: INK, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  ctaText: { color: ON_DARK, fontSize: 17, fontWeight: "500" },
  switchRow: { flexDirection: "row", justifyContent: "center", alignItems: "center", flexWrap: "wrap", marginTop: 28 },
  switchText: { color: colors.text, fontSize: 15, fontWeight: "500" },
  link: { color: colors.text, fontSize: 15, textDecorationLine: "underline", textDecorationStyle: "dotted", textDecorationColor: colors.textFaint },
  pwBars: { flexDirection: "row", gap: 4, marginTop: 10 },
  pwBar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border },
  pwHint: { marginTop: 8, color: colors.textMuted, fontSize: 14, lineHeight: 19 },
  pwLabel: { color: colors.text, fontWeight: "500" },
  legal: { marginTop: "auto", paddingTop: 32, textAlign: "center", color: colors.textFaint, fontSize: 13 },
});
