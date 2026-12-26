import { appleSignIn } from "../appleSignIn";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { track } from "../analytics";
import {
  checkPassword,
  PASSWORD_MAX,
  PASSWORD_MIN,
  type PasswordCheck,
} from "@signal/core";
import { api, ApiError } from "../api";
import { desktopApp, MAC_UPDATE_URL } from "../desktopApp";
import { navigate, useLocation } from "../router";
import { AGENT_SIGN_IN_PATH } from "./agentReturn";
import { setSession } from "../session";
import { AuthBackdrop } from "../ui/AuthBackdrop";
import { BrandMark } from "../ui/Brand";
import { Icon } from "../ui/Icon";

/** Links to one file, or to the Sign in with Rigg page, still open after logging in. */
const keepsPlace = (path: string) =>
  /^\/(projects|options|rooms|proposals|drawings|d)\//.test(path) ||
  path === AGENT_SIGN_IN_PATH;

type Invite = { teamName: string; email: string; role: string };

/** Live strength meter and the one thing to fix, under the new-password field. */
export function PasswordMeter({
  check,
  id,
}: {
  check: PasswordCheck;
  id: string;
}) {
  return (
    <div className="pw-meter" id={id} aria-live="polite">
      <div
        className="pw-bars"
        data-strength={check.strength}
        aria-hidden="true"
      >
        <span />
        <span />
        <span />
        <span />
      </div>
      <p className="pw-hint">
        {check.label && <strong className="pw-label">{check.label}. </strong>}
        {check.problems[0] ??
          (check.strength === 4
            ? "Great, this is hard to guess."
            : "Good. A few more words make it stronger.")}
      </p>
    </div>
  );
}

/** A compact form in the middle of the page, over a plain dotted canvas. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <AuthBackdrop />
      <main className="auth-main">
        <div className="auth-panel">
          <BrandMark size={52} rounded />
          {children}
        </div>
        <footer className="auth-legal">
          © {new Date().getFullYear()} RiggStudio ·{" "}
          <a href="https://rigg.design/pricing">Pricing</a> ·{" "}
          <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> ·{" "}
          <a href="/refunds">Refunds</a> ·{" "}
          <a href="mailto:hey@rigg.design">Contact</a>
        </footer>
      </main>
    </div>
  );
}

/** Log in, or create an account (a new team, or joining one from an invite link). */
export function AuthPage() {
  const { query } = useLocation();
  const inviteCode = query.get("invite") ?? undefined;
  // "?signup" comes from the website's "Get started" buttons.
  const [mode, setMode] = useState<"login" | "signup">(
    inviteCode || query.has("signup") ? "signup" : "login",
  );
  const [invite, setInvite] = useState<Invite | null | undefined>(
    inviteCode ? undefined : null,
  );
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    teamName: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [google, setGoogle] = useState(false);
  // In the Mac app, Google sign-in continues in the browser.
  const [inBrowser, setInBrowser] = useState(false);
  const desktop = desktopApp();
  const [appleWeb, setAppleWeb] = useState<{
    clientId: string;
    redirectUri: string;
  } | null>(null);
  const [canReset, setCanReset] = useState(false);

  useEffect(() => {
    void api.providers().then((p) => {
      setGoogle(p.google);
      setAppleWeb(p.appleWeb ?? null);
      setCanReset(!!p.passwordReset);
    });
    // Coming back from a Google sign-in that didn't work.
    const failed = new URLSearchParams(location.search).get("auth_error");
    if (failed) {
      setError(failed);
      history.replaceState(
        history.state,
        "",
        location.pathname +
          location.search
            .replace(/[?&]auth_error=[^&]*/, "")
            .replace(/^&/, "?"),
      );
    }
  }, []);

  useEffect(() => {
    if (!inviteCode) return;
    api.invite(inviteCode).then(
      (inv) => {
        setInvite(inv);
        if (inv.email) setForm((f) => ({ ...f, email: f.email || inv.email }));
      },
      () => setInvite(null),
    );
  }, [inviteCode]);

  const pwCheck = checkPassword(form.password, {
    email: form.email,
    name: form.name,
    teamName: invite?.teamName ?? form.teamName,
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const switchTo = (m: "login" | "signup") => {
    setMode(m);
    setError("");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const out =
        mode === "login"
          ? await api.logIn(form.email, form.password)
          : await api.signUp({
              name: form.name,
              email: form.email,
              password: form.password,
              teamName: invite ? undefined : form.teamName,
              inviteCode: invite ? inviteCode : undefined,
            });
      if (inviteCode && mode === "login") {
        // Already have an account: join the team from the link.
        setSession(await api.acceptInvite(inviteCode).catch(() => out.session));
      } else setSession(out.session);
      // Logging in lands on Recent (Aditya, 2026-12-21), unless a link brought them to one file.
      const fileLink = keepsPlace(location.pathname);
      navigate(
        fileLink
          ? location.pathname + location.search.replace(/[?&]invite=[^&]*/, "")
          : "/",
        { replace: true },
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Couldn't reach the server. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  const withApple = async () => {
    if (!appleWeb) return;
    setError("");
    setBusy(true);
    track("apple_auth_start", {
      invited: Boolean(invite),
      screen: mode === "signup" ? "sign_up" : "log_in",
    });
    try {
      const got = await appleSignIn(appleWeb);
      if (!got) return;
      const out = await api.appleSignIn({
        ...got,
        inviteCode: invite ? inviteCode : undefined,
      });
      setSession(out.session);
      const fileLink = keepsPlace(location.pathname);
      navigate(
        fileLink
          ? location.pathname + location.search.replace(/[?&]invite=[^&]*/, "")
          : "/",
        { replace: true },
      );
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Couldn't sign in with Apple. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  const title = invite
    ? `Join ${invite.teamName} on RiggStudio`
    : mode === "login"
      ? "Log in to RiggStudio"
      : "Create your account";

  return (
    <AuthLayout>
      <h1 className="auth-title">{title}</h1>
      {mode === "signup" && !invite && (
        <p className="auth-sub">We'll start your team with a sample project.</p>
      )}

      {inviteCode && invite === null && (
        <div className="auth-error" role="alert">
          <Icon name="alert" />
          <span>
            This invite link is invalid or has expired. Ask your teammate for a
            new one.
          </span>
        </div>
      )}

      {(google || appleWeb) && !(inviteCode && invite === null) && (
        <>
          {appleWeb && (
            <button
              type="button"
              className="auth-google"
              onClick={withApple}
              disabled={busy}
            >
              <svg
                viewBox="0 0 814 1000"
                width={16}
                height={18}
                aria-hidden="true"
              >
                <path
                  fill="currentColor"
                  d="M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.5 0-103.7 40.8-165.9 40.8s-105.6-57-155.5-127C46.7 790.7 0 663 0 541.8c0-194.4 126.4-297.5 250.8-297.5 66.1 0 121.2 43.4 162.7 43.4 39.5 0 101.1-46 176.3-46 28.5 0 130.9 2.6 198.3 99.2zm-234-181.5c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z"
                />
              </svg>
              Continue with Apple
            </button>
          )}
          {google && desktop === "outdated" && (
            <a className="auth-google" href={MAC_UPDATE_URL}>
              <img src="/google-g.svg" alt="" width={18} height={18} />
              Update the app to use Google
            </a>
          )}
          {google && desktop !== "outdated" && (
            <a
              className="auth-google"
              href={api.googleUrl({ invite: invite ? inviteCode : undefined })}
              onClick={() => {
                track("google_auth_start", {
                  invited: Boolean(invite),
                  screen: mode === "signup" ? "sign_up" : "log_in",
                });
                if (desktop) {
                  setError("");
                  setInBrowser(true);
                }
              }}
            >
              <img src="/google-g.svg" alt="" width={18} height={18} />
              Continue with Google
            </a>
          )}
          {inBrowser && !error && (
            <p className="auth-sub" role="status">
              Finish signing in with Google in your browser. RiggStudio opens
              again when you're done.
            </p>
          )}
          <div className="auth-or" role="separator">
            <span>or</span>
          </div>
        </>
      )}

      <form className="auth-form" onSubmit={submit}>
        {mode === "signup" && (
          <label className="auth-field">
            <span className="auth-label">Full name</span>
            <input
              className="input"
              autoComplete="name"
              required
              value={form.name}
              onChange={set("name")}
              placeholder="Enter your name"
              autoFocus
            />
          </label>
        )}
        <label className="auth-field">
          <span className="auth-label">Email</span>
          <input
            className="input"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={form.email}
            onChange={set("email")}
            placeholder="Enter your email address"
            autoFocus={mode === "login"}
          />
        </label>
        <label className="auth-field">
          <span className="auth-label-row">
            <span className="auth-label">Password</span>
            {mode === "login" && canReset && (
              <a
                className="auth-link auth-forgot"
                href="/forgot"
                onClick={(e) => {
                  e.preventDefault();
                  navigate(
                    `/forgot${form.email ? `?email=${encodeURIComponent(form.email)}` : ""}`,
                  );
                }}
              >
                Forgot password?
              </a>
            )}
          </span>
          <span className="auth-password">
            <input
              className="input"
              type={showPassword ? "text" : "password"}
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              required
              minLength={mode === "signup" ? PASSWORD_MIN : 1}
              maxLength={mode === "signup" ? PASSWORD_MAX : undefined}
              aria-describedby={mode === "signup" ? "pw-meter" : undefined}
              aria-invalid={mode === "signup" && !!form.password && !pwCheck.ok}
              value={form.password}
              onChange={set("password")}
              placeholder={
                mode === "signup"
                  ? `At least ${PASSWORD_MIN} characters, a short phrase works`
                  : "Enter your password"
              }
            />
            <button
              type="button"
              className="auth-reveal"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
            >
              <Icon name="eye" />
            </button>
          </span>
          {mode === "signup" &&
            (form.password ? (
              <PasswordMeter check={pwCheck} id="pw-meter" />
            ) : (
              <span className="pw-hint" id="pw-meter">
                Use a phrase you'll remember, like four unrelated words. No
                symbols needed.
              </span>
            ))}
        </label>
        {mode === "signup" && !invite && (
          <label className="auth-field">
            <span className="auth-label">
              Company <span className="auth-optional">(optional)</span>
            </span>
            <input
              className="input"
              autoComplete="organization"
              placeholder="Your company or team"
              value={form.teamName}
              onChange={set("teamName")}
            />
          </label>
        )}
        {error && (
          <div className="auth-error" role="alert">
            <Icon name="alert" />
            <span>{error}</span>
          </div>
        )}
        <button
          className="auth-submit"
          disabled={
            busy ||
            !form.email ||
            !form.password ||
            (mode === "signup" && (!form.name || !pwCheck.ok))
          }
        >
          {busy && <span className="auth-spinner" aria-hidden="true" />}
          {mode === "login"
            ? invite
              ? `Log in and join`
              : "Log in"
            : invite
              ? `Join ${invite.teamName}`
              : "Create account"}
        </button>
      </form>

      <p className="auth-switch">
        {mode === "login"
          ? "Don't have an account yet? "
          : "Already have an account? "}
        <button
          type="button"
          className="auth-link"
          onClick={() => switchTo(mode === "login" ? "signup" : "login")}
        >
          {mode === "login" ? "Sign up" : "Log in"}
        </button>
      </p>
    </AuthLayout>
  );
}
