import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError } from "../api";
import { navigate, useLocation } from "../router";
import { setSession } from "../session";
import { BrandLockup, HeroDiagram } from "../ui/Brand";
import { Icon } from "../ui/Icon";

type Invite = { teamName: string; email: string; role: string };

/** Brand panel beside the form on wide screens; just the logo above it on phones. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-hero" data-theme="dark">
        <BrandLockup size={36} />
        <div className="auth-hero-body">
          <h2 className="auth-hero-title">From site survey to signed-off BOM.</h2>
          <p className="auth-hero-text">
            Survey rooms on site with Rigg Survey, map every signal in RiggStudio, and hand your client a bill of materials they can approve.
          </p>
          <HeroDiagram />
        </div>
        <ul className="auth-steps">
          <li>
            <span className="auth-step-n">1</span>Survey on site, even offline
          </li>
          <li>
            <span className="auth-step-n">2</span>Map signals to the rack
          </li>
          <li>
            <span className="auth-step-n">3</span>Price and approve the BOM
          </li>
        </ul>
      </aside>
      <main className="auth-main">
        <div className="auth-panel">
          <div className="auth-mobile-brand">
            <BrandLockup size={32} />
          </div>
          {children}
        </div>
        <footer className="auth-legal">© {new Date().getFullYear()} RiggStudio</footer>
      </main>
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

  const title = invite ? `Join ${invite.teamName}` : mode === "login" ? "Welcome back" : "Create your account";
  const subtitle = invite
    ? `You've been invited to ${invite.teamName} on RiggStudio.`
    : mode === "login"
      ? "Log in to your RiggStudio team."
      : "Start a team. We'll add a sample project so you can look around.";

  return (
    <AuthLayout>
      <header className="auth-head">
        <h1 className="auth-title">{title}</h1>
        <p className="auth-sub">{subtitle}</p>
      </header>

      <div className="auth-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "on" : ""} onClick={() => switchTo("login")}>
          Log in
        </button>
        <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "on" : ""} onClick={() => switchTo("signup")}>
          {invite ? "New account" : "Sign up"}
        </button>
      </div>

      {inviteCode && invite === null && (
        <div className="auth-error" role="alert">
          <Icon name="alert" />
          <span>This invite link is invalid or has expired. Ask your teammate for a new one.</span>
        </div>
      )}

      <form className="auth-form" onSubmit={submit} noValidate={false}>
        {mode === "signup" && (
          <label className="auth-field">
            <span className="auth-label">Full name</span>
            <input className="input" autoComplete="name" required value={form.name} onChange={set("name")} placeholder="Jane Cooper" autoFocus />
          </label>
        )}
        <label className="auth-field">
          <span className="auth-label">Work email</span>
          <input className="input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required value={form.email} onChange={set("email")} placeholder="you@company.com" autoFocus={mode === "login"} />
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
              placeholder={mode === "signup" ? "At least 8 characters" : ""}
            />
            <button type="button" className="auth-reveal" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Hide password" : "Show password"}>
              {showPassword ? "Hide" : "Show"}
            </button>
          </span>
        </label>
        {mode === "signup" && !invite && (
          <label className="auth-field">
            <span className="auth-label">
              Company <span className="auth-optional">optional</span>
            </span>
            <input className="input" autoComplete="organization" placeholder="Acme AV Integration" value={form.teamName} onChange={set("teamName")} />
          </label>
        )}
        {error && (
          <div className="auth-error" role="alert">
            <Icon name="alert" />
            <span>{error}</span>
          </div>
        )}
        <button className="btn primary auth-submit" disabled={busy}>
          {busy && <span className="auth-spinner" aria-hidden="true" />}
          {busy ? "One moment" : mode === "login" ? (invite ? `Log in and join ${invite.teamName}` : "Log in") : invite ? `Join ${invite.teamName}` : "Create account"}
        </button>
      </form>

      <p className="auth-switch">
        {mode === "login" ? "New to RiggStudio? " : "Already have an account? "}
        <button type="button" className="auth-link" onClick={() => switchTo(mode === "login" ? "signup" : "login")}>
          {mode === "login" ? "Create an account" : "Log in"}
        </button>
      </p>
    </AuthLayout>
  );
}
