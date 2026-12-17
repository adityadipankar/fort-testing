import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError } from "../api";
import { navigate, useLocation } from "../router";
import { setSession } from "../session";
import { BrandMark, ProductCollage } from "../ui/Brand";
import { Icon } from "../ui/Icon";

type Invite = { teamName: string; email: string; role: string };

/** A compact form on the left; the product collage on the right on wide screens. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <main className="auth-main">
        <div className="auth-panel">
          <BrandMark size={40} />
          {children}
        </div>
        <footer className="auth-legal">© {new Date().getFullYear()} RiggStudio</footer>
      </main>
      <aside className="auth-side">
        <ProductCollage />
      </aside>
    </div>
  );
}

/** Log in, or create an account (a new team, or joining one from an invite link). */
export function AuthPage() {
  const { query } = useLocation();
  const inviteCode = query.get("invite") ?? undefined;
  const [mode, setMode] = useState<"login" | "signup">(inviteCode ? "signup" : "login");
  const [invite, setInvite] = useState<Invite | null | undefined>(inviteCode ? undefined : null);
  const [form, setForm] = useState({ name: "", email: "", password: "", teamName: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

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

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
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
          : await api.signUp({ name: form.name, email: form.email, password: form.password, teamName: invite ? undefined : form.teamName, inviteCode: invite ? inviteCode : undefined });
      if (inviteCode && mode === "login") {
        // Already have an account: join the team from the link.
        setSession(await api.acceptInvite(inviteCode).catch(() => out.session));
      } else setSession(out.session);
      navigate(location.pathname === "/join" ? "/" : location.pathname + location.search.replace(/[?&]invite=[^&]*/, ""), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const title = invite ? `Join ${invite.teamName} on RiggStudio` : mode === "login" ? "Log in to RiggStudio" : "Create your account";

  return (
    <AuthLayout>
      <h1 className="auth-title">{title}</h1>
      {mode === "signup" && !invite && <p className="auth-sub">We'll start your team with a sample project.</p>}

      {inviteCode && invite === null && (
        <div className="auth-error" role="alert">
          <Icon name="alert" />
          <span>This invite link is invalid or has expired. Ask your teammate for a new one.</span>
        </div>
      )}

      <form className="auth-form" onSubmit={submit}>
        {mode === "signup" && (
          <label className="auth-field">
            <span className="auth-label">Full name</span>
            <input className="input" autoComplete="name" required value={form.name} onChange={set("name")} placeholder="Enter your name" autoFocus />
          </label>
        )}
        <label className="auth-field">
          <span className="auth-label">Email</span>
          <input className="input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required value={form.email} onChange={set("email")} placeholder="Enter your email address" autoFocus={mode === "login"} />
        </label>
        <label className="auth-field">
          <span className="auth-label">Password</span>
          <span className="auth-password">
            <input
              className="input"
              type={showPassword ? "text" : "password"}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
              minLength={mode === "signup" ? 8 : 1}
              value={form.password}
              onChange={set("password")}
              placeholder={mode === "signup" ? "At least 8 characters" : "Enter your password"}
            />
            <button type="button" className="auth-reveal" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>
              <Icon name="eye" />
            </button>
          </span>
        </label>
        {mode === "signup" && !invite && (
          <label className="auth-field">
            <span className="auth-label">
              Company <span className="auth-optional">(optional)</span>
            </span>
            <input className="input" autoComplete="organization" placeholder="Your company or team" value={form.teamName} onChange={set("teamName")} />
          </label>
        )}
        {error && (
          <div className="auth-error" role="alert">
            <Icon name="alert" />
            <span>{error}</span>
          </div>
        )}
        <button className="auth-submit" disabled={busy || !form.email || !form.password || (mode === "signup" && !form.name)}>
          {busy && <span className="auth-spinner" aria-hidden="true" />}
          {mode === "login" ? (invite ? `Log in and join` : "Log in") : invite ? `Join ${invite.teamName}` : "Create account"}
        </button>
      </form>

      <p className="auth-switch">
        {mode === "login" ? "Don't have an account yet? " : "Already have an account? "}
        <button type="button" className="auth-link" onClick={() => switchTo(mode === "login" ? "signup" : "login")}>
          {mode === "login" ? "Sign up" : "Log in"}
        </button>
      </p>
    </AuthLayout>
  );
}
