import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from "react";
import Svg, { Path } from "react-native-svg";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { checkPassword, PASSWORD_MAX, PASSWORD_MIN, type PasswordCheck } from "@signal/core";
import { pendingWebGoogleResult, startGoogleSignIn, type GoogleResult } from "../lib/googleSignIn";
import * as AppleAuthentication from "expo-apple-authentication";
import { appleSignInAvailable, startAppleSignIn } from "../lib/appleSignIn";
import { useStore, useStoreApi } from "../lib/StoreContext";
import { colors, line, opacity, radius, sans, size, space, themed, tracking, type, weight } from "../theme";
import { BrandMark } from "./Brand";
import { FormScroll } from "./FormScroll";
import { Icon } from "./Icon";

/** The logo tile beside the wordmark, and the wordmark sized to half the tile's height. */
const LOGO = size["m-logo"];
/** The corner of the logo tile: radius.lg at button size, kept in proportion. */
const LOGO_CORNER = (radius.lg * LOGO) / size["m-cta"];

const [, , WORD_VW, WORD_VH] = SURVEY_WORDMARK.viewBox.split(" ").map(Number) as [number, number, number, number];
const WORD_H = size["m-cta"] * 0.5;
const WORD_W = (WORD_H * WORD_VW) / WORD_VH;
import { useTheme } from "../lib/ThemeContext";
import { useInsets } from "../lib/layout";
import { SURVEY_WORDMARK, wordmarkCapOffset } from "./wordmark";

type Mode = "login" | "signup" | "join";

const COPY: Record<Mode, { title: string; sub: string; cta: string }> = {
  login: { title: "Log in", sub: "", cta: "Log in" },
  signup: { title: "Sign up", sub: "", cta: "Create account" },
  join: { title: "Join your team", sub: "Paste the invite link a colleague sent you.", cta: "Join team" },
};

/** Log in, create a team, or join one with an invite code. */
export function LoginScreen() {
  const { scheme } = useTheme(); // re-render with the new colours when the scheme changes
  const insets = useInsets();
  const store = useStoreApi();
  const apiUrl = useStore((s) => s.settings.apiUrl);
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [invite, setInvite] = useState("");
  const [server, setServer] = useState(apiUrl);
  const [showServer, setShowServer] = useState(false);
  const [busy, setBusy] = useState(false);
  // Web build: back from Google with a result in the address.
  const [pendingGoogle] = useState<GoogleResult>(() => pendingWebGoogleResult());
  const [error, setError] = useState(pendingGoogle && "error" in pendingGoogle ? pendingGoogle.error : "");
  const [google, setGoogle] = useState(false);
  const [apple, setApple] = useState(false);
  const [canReset, setCanReset] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let live = true;
    void store
      .api()
      .providers()
      .then((p) => {
        if (!live) return;
        setGoogle(p.google);
        if (p.apple) void appleSignInAvailable().then((ok) => live && setApple(ok));
        else setApple(false);
        setCanReset(!!p.passwordReset);
      });
    return () => {
      live = false;
    };
  }, [store, apiUrl]);

  useEffect(() => {
    if (pendingGoogle && "code" in pendingGoogle)
      store.logInWithGoogle(pendingGoogle.code, pendingGoogle.verifier).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [store, pendingGoogle]);

  const continueWithGoogle = async () => {
    setError("");
    setBusy(true);
    try {
      if (server.trim() && server.trim() !== apiUrl) await store.updateSettings({ apiUrl: server.trim() });
      const res = await startGoogleSignIn(store.api(), mode === "join" && invite.trim() ? inviteCode(invite) : undefined);
      if (res && "error" in res) setError(res.error);
      else if (res) await store.logInWithGoogle(res.code, res.verifier);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const continueWithApple = async () => {
    setError("");
    setBusy(true);
    try {
      if (server.trim() && server.trim() !== apiUrl) await store.updateSettings({ apiUrl: server.trim() });
      const res = await startAppleSignIn();
      if (res && "error" in res) setError(res.error);
      else if (res) await store.logInWithApple({ ...res, ...(mode === "join" && invite.trim() ? { inviteCode: inviteCode(invite) } : {}) });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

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

  // Emails a reset link; the link opens the web app to choose a new password.
  const forgot = async () => {
    setError("");
    setNotice("");
    if (!email.trim()) return setError("Enter your email above, then tap Forgot password? again.");
    try {
      await store.api().forgotPassword(email.trim());
      setNotice(`If an account uses ${email.trim()}, we've emailed it a link to choose a new password. Then log in here with it.`);
    } catch (e) {
      setError(e instanceof Error && "status" in e ? e.message : "Couldn't reach the server. Check your connection and try again.");
    }
  };

  const pwCheck = checkPassword(password, { email: email.trim(), name: name.trim(), teamName: mode === "signup" ? teamName.trim() : undefined });
  const ready = !!(email.trim() && password && (mode === "login" || (name.trim() && pwCheck.ok && (mode === "signup" || invite.trim()))));
  const copy = COPY[mode];

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: colors.surface }}>
      <FormScroll
        contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24, paddingHorizontal: space[7] }}
      >
        <View style={st.panel}>
          {/* Development builds only: hold the logo to point the app at another server. Release builds always use RiggStudio. */}
          <Pressable style={st.lockup} accessible accessibilityLabel="Rigg Survey" onLongPress={__DEV__ ? () => setShowServer((v) => !v) : undefined} delayLongPress={600}>
            <BrandMark size={LOGO} corner={LOGO_CORNER} padding={space[4]} />
            <Svg width={WORD_W} height={WORD_H} viewBox={SURVEY_WORDMARK.viewBox} style={st.word}>
              {SURVEY_WORDMARK.paths.map((d) => (
                <Path key={d} d={d} fill={colors.text} />
              ))}
            </Svg>
          </Pressable>
          <Text style={st.title}>{copy.title}</Text>
          {copy.sub ? <Text style={st.sub}>{copy.sub}</Text> : null}
          <View style={{ height: space[6] }} />

          {apple ? (
            // Apple's own button, as its guidelines ask: black on light, white on dark.
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={mode === "login" ? AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN : AppleAuthentication.AppleAuthenticationButtonType.SIGN_UP}
              buttonStyle={scheme === "dark" ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={radius.lg}
              style={[st.apple, busy && { opacity: opacity.disabled }]}
              onPress={() => (busy ? undefined : void continueWithApple())}
            />
          ) : null}
          {google ? (
            <>
              <Pressable
                onPress={() => void continueWithGoogle()}
                disabled={busy}
                accessibilityRole="button"
                style={({ pressed }) => [st.google, apple && st.afterApple, pressed && { backgroundColor: colors.fieldFill }]}
              >
                <GoogleG />
                <Text style={st.googleText}>Continue with Google</Text>
              </Pressable>
            </>
          ) : null}
          {google || apple ? (
            <View style={st.orRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <View style={st.orLine} />
              <Text style={st.orText}>or</Text>
              <View style={st.orLine} />
            </View>
          ) : null}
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
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />
          <Field
            ref={passwordRef}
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
          {mode === "login" && canReset ? (
            <View style={st.forgotRow}>
              <Link label="Forgot password?" onPress={forgot} />
            </View>
          ) : null}
          {notice ? <Text style={st.notice}>{notice}</Text> : null}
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
            style={({ pressed }) => [st.cta, (busy || !ready) && { opacity: opacity.disabled }, pressed && { opacity: opacity.soft }]}
          >
            {busy ? <ActivityIndicator color={colors.onInk2} /> : null}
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
          <View style={[st.switchRow, { marginTop: space[6] }]}>
            {mode !== "join" ? <Link label="I have an invite link" onPress={() => (setMode("join"), setError(""))} /> : null}
          </View>
          {__DEV__ && showServer && <Field label="Server address" value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://…" />}
        </View>
        <Text style={st.legal}>© {new Date().getFullYear()} RiggStudio</Text>
      </FormScroll>
    </KeyboardAvoidingView>
  );
}

/** Google's "G" mark, as their sign-in button guidelines ask. */
// ramp-exempt: Google's own brand colours, required by their sign-in guidelines.
const G = { yellow: "#FFC107", red: "#FF3D00", green: "#4CAF50", blue: "#1976D2" } as const;
function GoogleG() {
  return (
    <Svg width={18} height={18} viewBox="0 0 48 48">
      <Path fill={G.yellow} d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" />
      <Path fill={G.red} d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z" />
      <Path fill={G.green} d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" />
      <Path fill={G.blue} d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z" />
    </Svg>
  );
}

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="link">
      <Text style={st.link}>{label}</Text>
    </Pressable>
  );
}

function Field({ label, optional, accessory, ...props }: TextInputProps & { label: string; optional?: boolean; accessory?: ReactNode; ref?: Ref<ComponentRef<typeof TextInput>> }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ marginTop: space[6] }}>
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
          style={[st.input, accessory ? { paddingRight: space[12] } : null]}
        />
        {accessory}
      </View>
    </View>
  );
}

const meter = (strength: number) => ["", colors.danger, colors.warning, colors.brand, colors.brand][strength];

/** Live strength bars and the one thing to fix, under the new-password field. */
function PasswordMeter({ check, empty }: { check: PasswordCheck; empty: boolean }) {
  if (empty) return <Text style={st.pwHint}>Use a phrase you{"'"}ll remember, like four unrelated words. No symbols needed.</Text>;
  return (
    <View accessibilityLiveRegion="polite">
      <View style={st.pwBars}>
        {[1, 2, 3, 4].map((i) => (
          <View key={i} style={[st.pwBar, check.strength >= i && { backgroundColor: meter(check.strength) }]} />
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

const st = themed(() => StyleSheet.create({
  panel: { width: "100%", maxWidth: size["m-panel-w"], alignSelf: "center", marginTop: space[8] },
  lockup: { flexDirection: "row", alignItems: "center", gap: space[5] },
  // centre the capitals, not the box (which includes the descenders), on the mark
  word: { transform: [{ translateY: wordmarkCapOffset(WORD_H) }] },
  title: { fontFamily: sans, fontSize: type.large, lineHeight: line.large, fontWeight: weight.light, color: colors.text, letterSpacing: tracking.tighter, marginTop: space[10] },
  sub: { color: colors.textMuted, fontFamily: sans, fontSize: type.subhead, lineHeight: line.subhead, marginTop: space[3] },
  label: { fontFamily: sans, fontSize: type.callout, lineHeight: line.callout, fontWeight: weight.medium, color: colors.text, marginBottom: space[4] },
  optional: { fontWeight: weight.regular, color: colors.textFaint },
  inputWrap: { flexDirection: "row", alignItems: "center", backgroundColor: colors.fieldFill, borderWidth: 1, borderColor: colors.fieldFill, borderRadius: radius.lg, minHeight: size["m-input"] },
  inputFocused: { borderColor: colors.ink2, backgroundColor: colors.surface },
  input: { flex: 1, width: "100%", minWidth: 0, paddingHorizontal: space[4], paddingVertical: space[4], fontFamily: sans, fontSize: type.body, color: colors.text },
  reveal: { position: "absolute", right: 0, top: 0, bottom: 0, paddingHorizontal: space[4], justifyContent: "center" },
  error: { flexDirection: "row", gap: space[3], alignItems: "flex-start", backgroundColor: colors.dangerSoft, borderRadius: radius.lg, padding: space[4], marginTop: space[5] },
  errorText: { color: colors.danger, flex: 1, fontFamily: sans, fontSize: type.subhead, lineHeight: line.subhead },
  cta: { marginTop: space[8], height: size["m-cta"], borderRadius: radius.lg, backgroundColor: colors.ink2, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space[3] },
  ctaText: { color: colors.onInk2, fontFamily: sans, fontSize: type.body, fontWeight: weight.medium },
  forgotRow: { flexDirection: "row", justifyContent: "flex-end", marginTop: space[5] },
  notice: { marginTop: space[5], color: colors.textMuted, fontFamily: sans, fontSize: type.label, lineHeight: line.label },
  switchRow: { flexDirection: "row", justifyContent: "flex-start", alignItems: "center", flexWrap: "wrap", marginTop: space[8] },
  switchText: { color: colors.text, fontFamily: sans, fontSize: type.subhead, fontWeight: weight.medium },
  link: { color: colors.text, fontFamily: sans, fontSize: type.subhead, textDecorationLine: "underline", textDecorationStyle: "dotted", textDecorationColor: colors.textFaint },
  google: { marginTop: space[8], height: size["m-cta"], borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space[3] },
  apple: { marginTop: space[8], height: size["m-cta"], width: "100%" },
  afterApple: { marginTop: space[4] },
  googleText: { color: colors.text, fontFamily: sans, fontSize: type.body, fontWeight: weight.medium },
  orRow: { flexDirection: "row", alignItems: "center", gap: space[4], marginTop: space[6], marginBottom: space[2] },
  orLine: { flex: 1, height: 1, backgroundColor: colors.border },
  orText: { color: colors.textFaint, fontFamily: sans, fontSize: type.label },
  pwBars: { flexDirection: "row", gap: space[2], marginTop: space[3] },
  pwBar: { flex: 1, height: space[2], borderRadius: radius.xs, backgroundColor: colors.border },
  pwHint: { marginTop: space[3], color: colors.textMuted, fontFamily: sans, fontSize: type.label, lineHeight: line.label },
  pwLabel: { color: colors.text, fontWeight: weight.medium },
  legal: { width: "100%", maxWidth: size["m-panel-w"], alignSelf: "center", marginTop: "auto", paddingTop: space[8], textAlign: "left", color: colors.textFaint, fontFamily: sans, fontSize: type.footnote },
}));
