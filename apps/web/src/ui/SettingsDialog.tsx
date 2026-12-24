import type { SessionSummary, TeamFont, TeamInfo, TeamRole } from "@signal/client";
import { DEFAULT_NOTIFICATION_PREFS, type CommentLevel, type NotificationPrefs, type RequestLevel } from "@signal/core";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError } from "../api";
import { InvoicingBlock } from "../invoice/InvoicingBlock";
import { TeamLogoBlock } from "../pages/TeamLogoBlock";
import { DrawingSheetBlock } from "../drawings/DrawingSheetBlock";
import { ProposalHeaderFooterBlock } from "../proposal/PageLineFields";
import { linkProps, navigate } from "../router";
import { endSession, setSession, useSession } from "../session";
import { setThemePreference, useThemePreference, type ThemePreference } from "../theme";
import { Avatar } from "./Avatar";
import { confirmDialog, noticeDialog, promptDialog } from "./Dialog";
import { Icon } from "./Icon";
import { playSound } from "./sounds";
import { registerTeamFonts } from "./teamFonts";
import { toast } from "./Toast";
import { useExitAnimation } from "./useExitAnimation";
import { askDesktopPermission, desktopPermission, forgetInboxPrefs } from "./Inbox";

export type SettingsTab = "account" | "company" | "notifications" | "security";
const TABS: { id: SettingsTab; label: string }[] = [
  { id: "account", label: "Account" },
  { id: "company", label: "Company" },
  { id: "notifications", label: "Notifications" },
  { id: "security", label: "Security" },
];

let openSettingsFn: ((tab: SettingsTab) => void) | null = null;
/** Open Settings at a tab (from the account menu, the inbox's gear…). */
export function openSettings(tab: SettingsTab = "account") {
  openSettingsFn?.(tab);
}

const TEAM_CHANGED = "signal:team-changed";
/** Run something when the team's details are saved in Settings, e.g. to redraw an open invoice. */
export function useTeamChanged(onChange: () => void) {
  const f = useRef(onChange);
  f.current = onChange;
  useEffect(() => {
    const go = () => f.current();
    window.addEventListener(TEAM_CHANGED, go);
    return () => window.removeEventListener(TEAM_CHANGED, go);
  }, []);
}

/** Mount once (in App). */
export function SettingsHost() {
  const [tab, setTab] = useState<SettingsTab | null>(null);
  useEffect(() => {
    openSettingsFn = setTab;
    return () => {
      openSettingsFn = null;
    };
  }, []);
  const close = useCallback(() => setTab(null), []);
  return tab ? <SettingsDialog tab={tab} onTab={setTab} onClose={close} /> : null;
}

const message = (e: unknown) => (e instanceof ApiError ? e.message : "Couldn't reach the server. Try again.");

/** Settings, like Figma's: Account, Company, Notifications and Security tabs in one dialog. */
function SettingsDialog({ tab: asked, onTab, onClose }: { tab: SettingsTab; onTab: (t: SettingsTab) => void; onClose: () => void }) {
  // People only see settings they can change: the company's are for owners and admins.
  const isAdmin = useSession()?.role !== "member";
  const tabs = TABS.filter((t) => t.id !== "company" || isAdmin);
  const tab = tabs.some((t) => t.id === asked) ? asked : "account";
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".dialog-modal") && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div ref={ref} className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal settings-modal" role="dialog" aria-modal="true" aria-label="Settings">
        <div className="settings-head">
          <div className="seg settings-tabs" role="tablist" aria-label="Settings">
            {tabs.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => onTab(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
          <span className="grow" />
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="settings-body" role="tabpanel">
          {tab === "account" && <AccountTab onClose={onClose} />}
          {tab === "company" && <CompanyTab />}
          {tab === "notifications" && <NotificationsTab />}
          {tab === "security" && <SecurityTab onClose={onClose} />}
        </div>
      </div>
    </div>
  );
}

function Section({ title, children, note }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="settings-section">
      <h3 className="settings-title">{title}</h3>
      {note && <p className="muted settings-note">{note}</p>}
      {children}
    </section>
  );
}

// ------------------------------------------------------------------ Company

/** What proposals and invoices say about the team: the same blocks as Team › Settings. */
function CompanyTab() {
  const [info, setInfo] = useState<TeamInfo | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => api.team().then(setInfo), []);
  useEffect(() => void load().catch((e) => setError(message(e))), [load]);
  const run = async (f: () => Promise<unknown>) => {
    setError("");
    try {
      await f();
      await load();
      window.dispatchEvent(new Event(TEAM_CHANGED));
    } catch (e) {
      setError(message(e));
    }
  };
  return (
    <div className="settings-company">
      {error && (
        <div className="auth-error" role="alert">
          <Icon name="alert" />
          <span>{error}</span>
        </div>
      )}
      {!info && !error && <div className="muted">Loading…</div>}
      {info && (
        <>
          <InvoicingBlock canEdit run={run} />
          <TeamLogoBlock logoUrl={info.logoUrl} canEdit run={run} />
          <ProposalHeaderFooterBlock settings={info.settings} canEdit run={run} />
          <DrawingSheetBlock settings={info.settings} canEdit run={run} />
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Account

const ROLE_LABEL: Record<TeamRole, string> = { owner: "Owner", admin: "Admin", member: "Member" };
const THEMES: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

function AccountTab({ onClose }: { onClose: () => void }) {
  const session = useSession()!;
  const { user } = session;
  const theme = useThemePreference();
  const [name, setName] = useState(user.name);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [emailForm, setEmailForm] = useState<{ email: string; password: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const run = async (what: string, f: () => Promise<void>) => {
    setError("");
    setBusy(what);
    try {
      await f();
    } catch (e) {
      setError(e instanceof Error && !(e instanceof ApiError) ? e.message : message(e));
    } finally {
      setBusy("");
    }
  };

  const saveName = () => {
    const n = name.trim();
    if (!n || n === user.name) return setName(user.name);
    void run("name", async () => {
      setSession(await api.updateProfile({ name: n }));
      toast("Name saved");
    });
  };

  const upload = (f: File) =>
    run("photo", async () => {
      if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) throw new Error("Choose a JPG, PNG or WebP picture.");
      const form = await api.avatarUpload(f.type);
      if (f.size > form.maxBytes) throw new Error(`Pictures can be up to ${Math.round(form.maxBytes / 1024 / 1024)} MB.`);
      const data = new FormData();
      for (const [k, v] of Object.entries(form.fields)) data.append(k, v);
      data.append("file", f);
      const res = await fetch(form.url, { method: "POST", body: data });
      if (!res.ok) throw new Error("The upload failed. Try again.");
      setSession(await api.setAvatar(form.key));
    });

  const changeEmail = (e: FormEvent) => {
    e.preventDefault();
    if (!emailForm) return;
    void run("email", async () => {
      setSession(await api.changeEmail(emailForm.email, user.hasPassword === false ? undefined : emailForm.password));
      setEmailForm(null);
      toast("Email changed. We sent a link to confirm the new address.");
    });
  };

  const owners = session.teams.length; // shown only to explain who can change roles
  const changeRole = (role: TeamRole) =>
    run("role", async () => {
      if (role === session.role) return;
      const ok = await confirmDialog({
        title: `Make yourself ${ROLE_LABEL[role].toLowerCase() === "admin" ? "an admin" : `a ${ROLE_LABEL[role].toLowerCase()}`}?`,
        body:
          role === "member"
            ? `You won't be able to manage ${session.team.name}'s people, roles or billing any more. Another owner can change it back.`
            : `You'll stop being an owner of ${session.team.name}. Only owners can change roles, so another owner would have to make you one again.`,
        action: "Change my role",
        danger: true,
      });
      if (!ok) return;
      await api.setRole(user.id, role);
      setSession(await api.me());
    });

  return (
    <>
      {error && (
        <div className="auth-error" role="alert">
          <Icon name="alert" />
          <span>{error}</span>
        </div>
      )}
      <Section title="Profile">
        <div className="settings-photo">
          <Avatar id={user.id} name={user.name || user.email} avatar={user.avatar} size="large" />
          <div className="settings-photo-actions">
            <div className="row">
              <button className="btn" disabled={busy === "photo"} onClick={() => file.current?.click()}>
                {busy === "photo" ? "Uploading…" : user.avatar ? "Change photo" : "Upload photo"}
              </button>
              {user.avatar && (
                <button className="btn ghost" disabled={busy === "photo"} onClick={() => void run("photo", async () => setSession(await api.setAvatar(null)))}>
                  Remove
                </button>
              )}
            </div>
            <span className="faint text-caption">JPG, PNG or WebP, up to 5 MB. Teammates see it on comments and in the team list.</span>
          </div>
          <input
            ref={file}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void upload(f);
            }}
          />
        </div>
        <div className="settings-rows">
          <label className="settings-row">
            <span className="settings-label">Name</span>
            <input
              className="input"
              value={name}
              maxLength={100}
              onChange={(e) => setName(e.target.value)}
              onBlur={saveName}
              onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
            />
          </label>
          <div className="settings-row">
            <span className="settings-label">Email</span>
            {emailForm ? (
              <form className="settings-inline-form" onSubmit={changeEmail}>
                <input className="input" type="email" autoFocus required placeholder="New email" aria-label="New email" value={emailForm.email} onChange={(e) => setEmailForm({ ...emailForm, email: e.target.value })} />
                {user.hasPassword !== false && (
                  <input className="input" type="password" required placeholder="Your password" aria-label="Your password" autoComplete="current-password" value={emailForm.password} onChange={(e) => setEmailForm({ ...emailForm, password: e.target.value })} />
                )}
                <div className="row">
                  <button className="btn primary" type="submit" disabled={busy === "email"}>
                    {busy === "email" ? "Saving…" : "Change email"}
                  </button>
                  <button className="btn ghost" type="button" onClick={() => setEmailForm(null)}>
                    Cancel
                  </button>
                </div>
                <span className="faint text-caption">We'll send a link to confirm the new address, and tell the old one it changed.</span>
              </form>
            ) : (
              <div className="settings-value">
                <span className="grow ellipsis">
                  {user.email}
                  {user.emailVerified === false && <span className="chip settings-chip">Not confirmed</span>}
                </span>
                <button className="link-btn" onClick={() => setEmailForm({ email: "", password: "" })}>
                  Change
                </button>
              </div>
            )}
          </div>
          <div className="settings-row">
            <span className="settings-label">Role</span>
            {session.role === "owner" ? (
              <div className="settings-value">
                <select className="input auto" aria-label={`Your role in ${session.team.name}`} value={session.role} disabled={busy === "role"} onChange={(e) => void changeRole(e.target.value as TeamRole)}>
                  <option value="owner">Owner</option>
                  <option value="admin">Admin</option>
                  <option value="member">Member</option>
                </select>
                <span className="faint text-caption grow">in {session.team.name}. A team always keeps at least one owner.</span>
              </div>
            ) : (
              <div className="settings-value">
                <span className="chip">{ROLE_LABEL[session.role]}</span>
                <span className="faint text-caption grow">in {session.team.name}. Only an owner can change roles{owners > 1 ? "; each team has its own" : ""}.</span>
              </div>
            )}
          </div>
          <div className="settings-row">
            <span className="settings-label">Theme</span>
            <div className="seg" role="radiogroup" aria-label="Theme">
              {THEMES.map((t) => (
                <button key={t.value} role="radio" aria-checked={theme === t.value} className={theme === t.value ? "on" : ""} onClick={() => setThemePreference(t.value)}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Section>
      {session.role !== "member" && <FontsSection />}
      <Section title="Delete account" note="Deletes your account for good, with any team only you are in. You can't undo it.">
        <div>
          <button
            className="btn danger"
            onClick={() => {
              onClose();
              void deleteAccount();
            }}
          >
            Delete account…
          </button>
        </div>
      </Section>
    </>
  );
}

// -------------------------------------------------------------- Team fonts

const FORMATS: Record<string, TeamFont["format"]> = { woff2: "woff2", woff: "woff", ttf: "ttf", otf: "otf" };
const WEIGHTS: [number, string][] = [
  [100, "Thin"],
  [200, "Extra light"],
  [300, "Light"],
  [400, "Regular"],
  [500, "Medium"],
  [600, "Semibold"],
  [700, "Bold"],
  [800, "Extra bold"],
  [900, "Black"],
];
const weightName = (w: number) => WEIGHTS.find(([n]) => n === w)?.[1] ?? String(w);

/** Guess family, weight and style from a file name like "Inter-SemiBoldItalic.woff2". */
function guessFont(fileName: string): { family: string; weight: number; style: TeamFont["style"] } {
  const base = fileName.replace(/\.[^.]+$/, "");
  const italic = /italic|oblique/i.test(base);
  const words = base.replace(/([a-z])([A-Z])/g, "$1 $2").split(/[-_ ]+/);
  const weightWords: [RegExp, number][] = [
    [/^(thin|hairline)$/i, 100],
    [/^(extra ?light|ultra ?light)$/i, 200],
    [/^light$/i, 300],
    [/^(regular|normal|book|roman)$/i, 400],
    [/^medium$/i, 500],
    [/^(semi ?bold|demi ?bold)$/i, 600],
    [/^bold$/i, 700],
    [/^(extra ?bold|ultra ?bold|heavy)$/i, 800],
    [/^black$/i, 900],
  ];
  let weight = 400;
  const family: string[] = [];
  const style = italic ? "italic" : "normal";
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const pair = `${w} ${words[i + 1] ?? ""}`.trim();
    const hit2 = weightWords.find(([re]) => re.test(pair.replace(/italic/i, "").trim()) && /^(extra|ultra|semi|demi)$/i.test(w));
    if (hit2) {
      weight = hit2[1];
      i++;
      continue;
    }
    const hit = weightWords.find(([re]) => re.test(w.replace(/italic|oblique/i, "")));
    if (hit && w.replace(/italic|oblique/i, "")) weight = hit[1];
    else if (!/^(italic|oblique)$/i.test(w)) family.push(w);
  }
  return { family: family.join(" ").trim() || base, weight, style };
}

/** The team's fonts, for the owners and admins who manage them. */
function FontsSection() {
  const session = useSession()!;
  const [fonts, setFonts] = useState<TeamFont[] | null>(null);
  const [draft, setDraft] = useState<{ file: File; format: TeamFont["format"]; family: string; weight: number; style: TeamFont["style"]; licenceNote: string; licensed: boolean } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const load = useCallback(() => api.fonts().then((f) => (setFonts(f), registerTeamFonts(f)), () => setFonts([])), []);
  useEffect(() => void load(), [load]);
  // Which family proposals and invoices are set in ("" = Merriweather Sans, the default).
  const [docFamily, setDocFamily] = useState<string | null>(null);
  useEffect(() => void api.team().then((t) => setDocFamily(t.settings?.documentFont ?? ""), () => setDocFamily("")), []);
  const families = [...new Set((fonts ?? []).map((f) => f.family))].sort((a, b) => a.localeCompare(b));
  const chooseDocFamily = async (family: string) => {
    const before = docFamily;
    setDocFamily(family);
    try {
      await api.updateTeamSettings({ documentFont: family || null });
      toast(family ? `Proposals and invoices now use ${family}` : "Proposals and invoices now use Merriweather Sans");
    } catch (err) {
      setDocFamily(before);
      setError(message(err));
    }
  };

  const pick = (f: File) => {
    setError("");
    const format = FORMATS[f.name.split(".").pop()?.toLowerCase() ?? ""];
    if (!format) return setError("Choose a WOFF2, WOFF, TTF or OTF font file.");
    setDraft({ file: f, format, ...guessFont(f.name), licenceNote: "", licensed: false });
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setError("");
    setBusy(true);
    try {
      const form = await api.fontUpload(draft.format);
      if (draft.file.size > form.maxBytes) throw new Error(`Font files can be up to ${Math.round(form.maxBytes / 1024 / 1024)} MB.`);
      const data = new FormData();
      for (const [k, v] of Object.entries(form.fields)) data.append(k, v);
      data.append("file", draft.file);
      const res = await fetch(form.url, { method: "POST", body: data });
      if (!res.ok) throw new Error("The upload failed. Try again.");
      await api.addFont({ id: form.id, key: form.key, family: draft.family.trim(), weight: draft.weight, style: draft.style, format: draft.format, fileName: draft.file.name.slice(0, 200), licenceNote: draft.licenceNote, licensed: true });
      setDraft(null);
      await load();
      toast(`${draft.family} added`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (f: TeamFont) => {
    const ok = await confirmDialog({ title: `Remove ${f.family} ${weightName(f.weight)}${f.style === "italic" ? " Italic" : ""}?`, body: "Text set in it falls back to the default font.", action: "Remove", danger: true });
    if (!ok) return;
    try {
      await api.removeFont(f.id);
      await load();
    } catch (err) {
      setError(message(err));
    }
  };

  return (
    <Section
      title="Team fonts"
      note={`Fonts for everyone in ${session.team.name}, such as your brand typeface. Upload only fonts your team holds a license to use on the web and in documents you share.`}
    >
      {error && (
        <div className="auth-error" role="alert">
          <Icon name="alert" />
          <span>{error}</span>
        </div>
      )}
      {fonts === null ? (
        <div className="muted">Loading…</div>
      ) : fonts.length === 0 && !draft ? (
        <p className="faint settings-note">No fonts yet.</p>
      ) : (
        <ul className="settings-list">
          {fonts.map((f) => (
            <li key={f.id} className="settings-list-row">
              <div className="grow settings-font">
                <span className="settings-font-sample" data-font={f.id}>
                  {f.family}
                </span>
                <span className="faint text-caption">
                  {weightName(f.weight)}
                  {f.style === "italic" ? " Italic" : ""} · {f.format.toUpperCase()}
                  {` · license confirmed by ${f.licenceConfirmedBy ? f.licenceConfirmedBy.name || f.licenceConfirmedBy.email : "a former member"} on ${new Date(f.licenceConfirmedAt).toLocaleDateString()}`}
                  {f.licenceNote ? ` (${f.licenceNote})` : ""}
                </span>
              </div>
              <button className="btn ghost small danger" onClick={() => void remove(f)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {draft ? (
          <form className="settings-font-form" onSubmit={add}>
            <div className="faint text-caption">{draft.file.name}</div>
            <div className="row wrap">
              <input className="input wide" required maxLength={80} aria-label="Family name" placeholder="Family name" value={draft.family} onChange={(e) => setDraft({ ...draft, family: e.target.value })} />
              <select className="input auto" aria-label="Weight" value={draft.weight} onChange={(e) => setDraft({ ...draft, weight: Number(e.target.value) })}>
                {WEIGHTS.map(([w, n]) => (
                  <option key={w} value={w}>
                    {n} ({w})
                  </option>
                ))}
              </select>
              <select className="input auto" aria-label="Style" value={draft.style} onChange={(e) => setDraft({ ...draft, style: e.target.value as TeamFont["style"] })}>
                <option value="normal">Upright</option>
                <option value="italic">Italic</option>
              </select>
            </div>
            <input className="input" maxLength={500} aria-label="License details" placeholder="License details, e.g. foundry and order number (optional)" value={draft.licenceNote} onChange={(e) => setDraft({ ...draft, licenceNote: e.target.value })} />
            <label className="check-label settings-licence">
              <input type="checkbox" checked={draft.licensed} onChange={(e) => setDraft({ ...draft, licensed: e.target.checked })} />
              <span>I confirm {session.team.name} holds a license for this font that covers use in RiggStudio and in the documents we export and share.</span>
            </label>
            <div className="row">
              <button className="btn primary" type="submit" disabled={busy || !draft.licensed || !draft.family.trim()}>
                {busy ? "Uploading…" : "Add font"}
              </button>
              <button className="btn ghost" type="button" onClick={() => setDraft(null)}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div>
            <button className="btn" onClick={() => input.current?.click()}>
              <Icon name="plus" /> Upload font
            </button>
          </div>
        )}
      {fonts && docFamily !== null && (families.length > 0 || docFamily) && (
        <label className="settings-doc-font">
          <span className="grow">
            <span className="w-semibold">Proposals and invoices</span>
            <span className="faint text-caption">The typeface on proposals and invoices, on screen, in client links and in PDFs.</span>
          </span>
          <select className="input auto" aria-label="Typeface for proposals and invoices" value={docFamily} onChange={(e) => void chooseDocFamily(e.target.value)}>
            <option value="">Merriweather Sans (default)</option>
            {families.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
            {docFamily && !families.includes(docFamily) && <option value={docFamily}>{docFamily} (removed)</option>}
          </select>
        </label>
      )}
      <input
        ref={input}
        type="file"
        accept=".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) pick(f);
        }}
      />
    </Section>
  );
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * Delete account: says what goes with it and what blocks it, asks for DELETE
 * typed out, then deletes it for good (the same as in Rigg Survey's Profile).
 */
export async function deleteAccount() {
  try {
    const plan = await api.deletionPlan();
    if (plan.blockers.length) {
      await noticeDialog({ title: "You can't delete your account yet", body: `${plan.blockers.join(" ")} Change roles in Team and invites.` });
      return;
    }
    const lines = [
      ...plan.teamsDeleted.map(
        (t) => `${t.name} is deleted too, with ${plural(t.projects, "project")}.${t.subscriptionId ? " Its subscription is canceled now, with no refund for the rest of the period." : ""}`,
      ),
      ...plan.teamsLeft.map((t) => `You leave ${t.name}.${t.projects ? ` Your ${plural(t.projects, "project")} there pass to its owner.` : ""}`),
      "You can't undo this. Type DELETE to confirm.",
    ];
    const typed = await promptDialog({ title: "Delete your account?", body: lines.join(" "), label: "Type DELETE", action: "Delete account" });
    if (typed === null) return;
    if (typed.trim() !== "DELETE") {
      await noticeDialog({ title: "Account not deleted", body: "Type DELETE exactly to delete your account." });
      return;
    }
    await api.deleteAccount();
    endSession();
    navigate("/", { replace: true });
  } catch (e) {
    await noticeDialog({ title: "Couldn't delete your account", body: e instanceof Error ? e.message : String(e) });
  }
}

// ------------------------------------------------------------ Notifications

const COMMENT_OPTIONS: { value: CommentLevel; label: string }[] = [
  { value: "all", label: "All comments, mentions and replies" },
  { value: "mentions", label: "Only mentions and replies" },
  { value: "none", label: "None" },
];
const REQUEST_OPTIONS: { value: RequestLevel; label: string }[] = [
  { value: "all", label: "Projects shared with me, and requests" },
  { value: "mine", label: "Only requests that need my answer (editor seat requests)" },
  { value: "none", label: "None" },
];

function Radios<T extends string>({ name, label, options, value, disabled, onChange }: { name: string; label: string; options: { value: T; label: string }[]; value: T; disabled: boolean; onChange: (v: T) => void }) {
  return (
    <fieldset className="settings-group" disabled={disabled}>
      <legend className="settings-subtitle">{label}</legend>
      {options.map((o) => (
        <label key={o.value} className="check-label settings-choice">
          <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span>{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

function NotificationsTab() {
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [error, setError] = useState("");
  const [permission, setPermission] = useState(desktopPermission());
  useEffect(() => void api.notificationPrefs().then(setPrefs, (e) => (setError(message(e)), setPrefs(DEFAULT_NOTIFICATION_PREFS))), []);
  const set = async (patch: Partial<NotificationPrefs>) => {
    if (!prefs) return;
    const before = prefs;
    setPrefs({ ...prefs, ...patch });
    setError("");
    try {
      setPrefs(await api.setNotificationPrefs(patch));
      forgetInboxPrefs();
    } catch (e) {
      setPrefs(before);
      setError(message(e));
    }
  };
  if (!prefs) return <div className="muted">{error || "Loading…"}</div>;
  return (
    <>
      {error && (
        <div className="auth-error" role="alert">
          <Icon name="alert" />
          <span>{error}</span>
        </div>
      )}
      <Section title="Desktop notifications">
        <label className="check-label settings-choice">
          <input
            type="checkbox"
            checked={prefs.desktop}
            onChange={async (e) => {
              const on = e.target.checked;
              void set({ desktop: on });
              if (on) setPermission(await askDesktopPermission());
            }}
          />
          <span>Send notifications to my computer</span>
        </label>
        {prefs.desktop && permission === "denied" && (
          <p className="faint text-caption settings-indent">Your browser is blocking notifications from RiggStudio. Allow them in the browser's site settings, then reload.</p>
        )}
        {prefs.desktop && permission === "default" && (
          <p className="faint text-caption settings-indent">
            <button className="link-btn" onClick={async () => setPermission(await askDesktopPermission())}>
              Allow notifications in this browser
            </button>
          </p>
        )}
        {permission === "unsupported" && <p className="faint text-caption settings-indent">This browser can't show desktop notifications. They still appear in the inbox.</p>}
        <div className="settings-indent">
          <label className="check-label settings-choice">
            <input
              type="checkbox"
              checked={prefs.desktopSound}
              disabled={!prefs.desktop}
              onChange={(e) => {
                void set({ desktopSound: e.target.checked });
                if (e.target.checked) void playSound("message");
              }}
            />
            <span>Play a sound</span>
          </label>
          <Radios name="desktop-comments" label="File comments" options={COMMENT_OPTIONS} value={prefs.desktopComments} disabled={!prefs.desktop} onChange={(v) => void set({ desktopComments: v })} />
        </div>
      </Section>
      <Section title="Phone notifications">
        <label className="check-label settings-choice">
          <input type="checkbox" checked={prefs.push} onChange={(e) => void set({ push: e.target.checked })} />
          <span>Send notifications to my phone</span>
        </label>
        <p className="faint text-caption settings-indent">On phones signed in to Rigg Survey that allow its notifications.</p>
        <div className="settings-indent">
          <label className="check-label settings-choice">
            <input type="checkbox" checked={prefs.pushSound} disabled={!prefs.push} onChange={(e) => void set({ pushSound: e.target.checked })} />
            <span>Play a sound</span>
          </label>
          <Radios name="push-comments" label="File comments" options={COMMENT_OPTIONS} value={prefs.pushComments} disabled={!prefs.push} onChange={(v) => void set({ pushComments: v })} />
        </div>
      </Section>
      <Section title="Email notifications">
        <label className="check-label settings-choice">
          <input type="checkbox" checked={prefs.email} onChange={(e) => void set({ email: e.target.checked })} />
          <span>Send notifications by email</span>
        </label>
        <p className="faint text-caption settings-indent">You'll still get emails about your account and billing, like sign-in links and receipts.</p>
        <div className="settings-indent">
          <Radios name="email-comments" label="File comments" options={COMMENT_OPTIONS} value={prefs.emailComments} disabled={!prefs.email} onChange={(v) => void set({ emailComments: v })} />
          <Radios name="email-requests" label="Invites and requests" options={REQUEST_OPTIONS} value={prefs.emailRequests} disabled={!prefs.email} onChange={(v) => void set({ emailRequests: v })} />
          <fieldset className="settings-group" disabled={!prefs.email}>
            <legend className="settings-subtitle">Activity digest</legend>
            <label className="check-label settings-choice">
              <input type="checkbox" checked={prefs.weeklyDigest} onChange={(e) => void set({ weeklyDigest: e.target.checked })} />
              <span>Activity on my team's projects · Weekly</span>
            </label>
          </fieldset>
        </div>
      </Section>
      <Section title="Product tips and news">
        <label className="check-label settings-choice">
          <input type="checkbox" checked={prefs.productNews} onChange={(e) => void set({ productNews: e.target.checked })} />
          <span>Send me occasional emails with tips, updates and offers from Rigg</span>
        </label>
      </Section>
      <p className="faint text-caption">
        You can unsubscribe from Rigg emails at any time. For more, read our{" "}
        <a className="link-btn" {...linkProps("/privacy")}>
          Privacy Policy
        </a>
        .
      </p>
    </>
  );
}

// ------------------------------------------------------------------ Security

/** "macOS · Chrome", "iPhone · Rigg Survey" from a user agent. */
export function describeAgent(ua: string): { os: string; app: string } {
  const os = /iPhone|iPad/.test(ua) ? (/iPad/.test(ua) ? "iPadOS" : "iOS") : /Android/.test(ua) ? "Android" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Unknown system";
  const app = /RiggStudio|Electron/.test(ua)
    ? "RiggStudio for Mac"
    : /Expo|okhttp|CFNetwork|Darwin/.test(ua)
      ? "Rigg Survey"
      : /Edg\//.test(ua)
        ? "Edge"
        : /OPR\//.test(ua)
          ? "Opera"
          : /Firefox\//.test(ua)
            ? "Firefox"
            : /Chrome\//.test(ua)
              ? "Chrome"
              : /Safari\//.test(ua)
                ? "Safari"
                : ua
                  ? "Browser"
                  : "Unknown app";
  return { os, app };
}

const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 120) return "Just now";
  if (s < 3600) return `${Math.floor(s / 60)} minutes ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hours ago`;
  if (s < 86400 * 60) return `${Math.floor(s / 86400)} days ago`;
  return `${Math.floor(s / 86400 / 30)} months ago`;
};

function SecurityTab({ onClose }: { onClose: () => void }) {
  const session = useSession()!;
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  const [error, setError] = useState("");
  const [pw, setPw] = useState<{ current: string; next: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.sessions().then(setSessions, (e) => setError(message(e))), []);
  useEffect(() => void load(), [load]);
  const hasPassword = session.user.hasPassword !== false;

  const savePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!pw) return;
    setBusy(true);
    setError("");
    try {
      setSession(await api.changePassword(pw.next, hasPassword ? pw.current : undefined));
      setPw(null);
      toast("Password changed. Other devices were signed out.");
      await load();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  const end = async (id: string) => {
    try {
      await api.endSession(id);
      await load();
    } catch (err) {
      setError(message(err));
    }
  };
  const others = (sessions ?? []).filter((s) => !s.current).length;

  return (
    <>
      {error && (
        <div className="auth-error" role="alert">
          <Icon name="alert" />
          <span>{error}</span>
        </div>
      )}
      <Section title="Password">
        {pw ? (
          <form className="settings-inline-form" onSubmit={savePassword}>
            {hasPassword && (
              <input className="input" type="password" required autoFocus autoComplete="current-password" placeholder="Current password" aria-label="Current password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
            )}
            <input className="input" type="password" required autoFocus={!hasPassword} autoComplete="new-password" placeholder="New password (at least 15 characters)" aria-label="New password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
            <div className="row">
              <button className="btn primary" type="submit" disabled={busy}>
                {busy ? "Saving…" : hasPassword ? "Change password" : "Set password"}
              </button>
              <button className="btn ghost" type="button" onClick={() => setPw(null)}>
                Cancel
              </button>
            </div>
            <span className="faint text-caption">Changing it signs you out everywhere else.</span>
          </form>
        ) : (
          <div className="settings-links">
            <button className="link-btn" onClick={() => setPw({ current: "", next: "" })}>
              {hasPassword ? "Change password" : "Set a password"}
            </button>
            {!hasPassword && <span className="faint text-caption">You sign in with Google or Apple. A password lets you sign in with your email too.</span>}
          </div>
        )}
      </Section>
      <Section title="Sessions" note="Everywhere you're signed in. Sign out of any you don't recognize.">
        {!sessions ? (
          <div className="muted">Loading…</div>
        ) : (
          <table className="settings-table">
            <thead>
              <tr>
                <th>Location and IP</th>
                <th>System and app</th>
                <th>Last used</th>
                <th className="settings-table-end">
                  {others > 1 && (
                    <button className="link-btn danger" onClick={() => void end("others")}>
                      Sign out all others
                    </button>
                  )}
                </th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => {
                const a = describeAgent(s.userAgent);
                return (
                  <tr key={s.id}>
                    <td>
                      <div className="settings-cell">
                        <Icon name={a.os === "iOS" || a.os === "Android" ? "phone" : "monitor"} />
                        <div>
                          <div>{s.location || "Unknown location"}</div>
                          <div className="faint text-caption">{s.ip || "No IP recorded"}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div>{a.os}</div>
                      <div className="faint text-caption">{a.app}</div>
                    </td>
                    <td>
                      <div>{s.current ? "Just now" : ago(s.lastSeenAt)}</div>
                      <div className="faint text-caption">Signed in {ago(s.createdAt).toLowerCase()}</div>
                    </td>
                    <td className="settings-table-end">
                      {s.current ? (
                        <span className="faint">This device</span>
                      ) : (
                        <button className="link-btn danger" onClick={() => void end(s.id)}>
                          Sign out
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Section>
      <Section title="API access">
        <p className="muted settings-note">
          Rigg's API uses team API keys rather than personal tokens, so a key keeps working when someone leaves the team.{" "}
          {session.role !== "member" ? (
            <a className="link-btn" {...linkProps("/team/integrations")} onClick={(e) => (onClose(), linkProps("/team/integrations").onClick(e))}>
              Manage API keys
            </a>
          ) : (
            "Team owners and admins manage them."
          )}
        </p>
      </Section>
    </>
  );
}
