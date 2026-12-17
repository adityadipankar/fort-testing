import { useEffect, useState, type FormEvent } from "react";
import { checkPassword, PASSWORD_MAX, PASSWORD_MIN } from "@signal/core";
import { api, ApiError } from "../api";
import { navigate, useLocation } from "../router";
import { setSession, useSession } from "../session";
import { Icon } from "../ui/Icon";
import { AuthLayout, PasswordMeter } from "./AuthPage";

const failure = (err: unknown) => (err instanceof ApiError ? err.message : "Couldn't reach the server. Check your connection and try again.");

function ErrorNote({ text }: { text: string }) {
  return (
    <div className="auth-error" role="alert">
      <Icon name="alert" />
      <span>{text}</span>
    </div>
  );
}

function BackToLogin({ label = "Back to log in" }: { label?: string }) {
  return (
    <p className="auth-switch">
      <button type="button" className="auth-link" onClick={() => navigate("/", { replace: true })}>
        {label}
      </button>
    </p>
  );
}

/** "Forgot password?": email a reset link. */
export function ForgotPage() {
  const { query } = useLocation();
  const [email, setEmail] = useState(query.get("email") ?? "");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api.forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(failure(err));
    } finally {
      setBusy(false);
    }
  };

  if (sent)
    return (
      <AuthLayout>
        <h1 className="auth-title">Check your email</h1>
        <p className="auth-sub">
          If an account uses {email}, we've sent it a link to choose a new password. The link works for an hour.
        </p>
        <div className="auth-actions">
          <button type="button" className="auth-secondary" onClick={() => setSent(false)}>
            Use a different email
          </button>
        </div>
        <BackToLogin />
      </AuthLayout>
    );

  return (
    <AuthLayout>
      <h1 className="auth-title">Reset your password</h1>
      <p className="auth-sub">Enter your account's email and we'll send you a link to choose a new password.</p>
      <form className="auth-form" onSubmit={submit}>
        <label className="auth-field">
          <span className="auth-label">Email</span>
          <input className="input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter your email address" />
        </label>
        {error && <ErrorNote text={error} />}
        <button className="auth-submit" disabled={busy || !email}>
          {busy && <span className="auth-spinner" aria-hidden="true" />}
          Send reset link
        </button>
      </form>
      <BackToLogin />
    </AuthLayout>
  );
}

/** The link from the reset email: choose a new password, then you're signed in. */
export function ResetPage() {
  const { query } = useLocation();
  const token = query.get("token") ?? "";
  const [who, setWho] = useState<{ email: string; name: string } | null | undefined>(token ? undefined : null);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (token) api.resetInfo(token).then(setWho, () => setWho(null));
  }, [token]);

  const check = checkPassword(password, { email: who?.email, name: who?.name });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const out = await api.resetPassword(token, password);
      setSession(out.session);
      navigate("/", { replace: true });
    } catch (err) {
      setError(failure(err));
    } finally {
      setBusy(false);
    }
  };

  if (who === undefined) return <div className="empty">Loading…</div>;
  if (who === null)
    return (
      <AuthLayout>
        <h1 className="auth-title">This link has expired</h1>
        <p className="auth-sub">Reset links work once, for an hour. Ask for a new one.</p>
        <div className="auth-actions">
          <button type="button" className="auth-submit" onClick={() => navigate("/forgot", { replace: true })}>
            Send a new link
          </button>
        </div>
        <BackToLogin />
      </AuthLayout>
    );

  return (
    <AuthLayout>
      <h1 className="auth-title">Choose a new password</h1>
      <p className="auth-sub">For {who.email}. You'll be logged out everywhere else.</p>
      <form className="auth-form" onSubmit={submit}>
        {/* Lets password managers save the new password against the right account. */}
        <input type="email" autoComplete="username" value={who.email} readOnly hidden />
        <label className="auth-field">
          <span className="auth-label">New password</span>
          <span className="auth-password">
            <input
              className="input"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              required
              autoFocus
              minLength={PASSWORD_MIN}
              maxLength={PASSWORD_MAX}
              aria-describedby="pw-meter"
              aria-invalid={!!password && !check.ok}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={`At least ${PASSWORD_MIN} characters, a short phrase works`}
            />
            <button type="button" className="auth-reveal" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}>
              <Icon name="eye" />
            </button>
          </span>
          {password ? <PasswordMeter check={check} id="pw-meter" /> : <span className="pw-hint" id="pw-meter">Use a phrase you'll remember, like four unrelated words. No symbols needed.</span>}
        </label>
        {error && <ErrorNote text={error} />}
        <button className="auth-submit" disabled={busy || !check.ok}>
          {busy && <span className="auth-spinner" aria-hidden="true" />}
          Save and log in
        </button>
      </form>
    </AuthLayout>
  );
}

/** The link from the sign-up email. Works whether or not this browser is signed in. */
export function VerifyPage() {
  const { query } = useLocation();
  const token = query.get("token") ?? "";
  const session = useSession();
  const [state, setState] = useState<"busy" | "done" | "failed">(token ? "busy" : "failed");
  const [error, setError] = useState("This verification link is invalid or has expired.");

  useEffect(() => {
    if (!token) return;
    api.verifyEmail(token).then(
      () => {
        setState("done");
        // Refresh the banner if this browser is signed in.
        api.me().then(setSession, () => undefined);
      },
      (err) => {
        setError(failure(err));
        setState("failed");
      },
    );
  }, [token]);

  if (state === "busy") return <div className="empty">Confirming your email…</div>;
  const signedIn = !!session;
  return (
    <AuthLayout>
      <h1 className="auth-title">{state === "done" ? "Email confirmed" : "Couldn't confirm your email"}</h1>
      <p className="auth-sub">
        {state === "done"
          ? "Thanks. You can now reset your password by email if you ever need to."
          : `${error}${signedIn ? " You can send a new link from the banner in the app." : " Log in to send a new link."}`}
      </p>
      <div className="auth-actions">
        <button type="button" className="auth-submit" onClick={() => navigate("/", { replace: true })}>
          {signedIn ? "Go to RiggStudio" : "Log in"}
        </button>
      </div>
    </AuthLayout>
  );
}

/** Asks signed-in users who haven't confirmed their email to do so. */
export function VerifyBanner() {
  const session = useSession();
  const [state, setState] = useState<"idle" | "busy" | "sent" | "hidden">("idle");
  const [error, setError] = useState("");
  if (!session || session.user.emailVerified !== false || state === "hidden") return null;
  const resend = async () => {
    setState("busy");
    setError("");
    try {
      await api.resendVerification();
      setState("sent");
    } catch (err) {
      setError(failure(err));
      setState("idle");
    }
  };
  return (
    <div className="verify-banner" role="status">
      <span>
        {state === "sent" ? `We've sent a new link to ${session.user.email}.` : `Confirm your email: open the link we sent to ${session.user.email}.`}
        {error && <span className="verify-banner-error"> {error}</span>}
      </span>
      {state !== "sent" && (
        <button type="button" className="auth-link" disabled={state === "busy"} onClick={resend}>
          Send it again
        </button>
      )}
      <button type="button" className="verify-banner-close" aria-label="Hide" onClick={() => setState("hidden")}>
        <Icon name="close" />
      </button>
    </div>
  );
}
