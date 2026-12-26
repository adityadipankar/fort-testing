import type { InboxItem } from "@signal/client";
import { COMMENT_REASONS, isRequest, loudestSound, wantsDesktop, type NotificationPrefs, type NotificationSound } from "@signal/core";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "../api";
import { navigate } from "../router";
import { onAccountChange } from "../session";
import { Avatar } from "./Avatar";
import { Icon, type IconName } from "./Icon";
import { claimSound, playSound } from "./sounds";
import { openSettings } from "./SettingsDialog";
import { useExitAnimation } from "./useExitAnimation";

// ------------------------------------------------------------ desktop alerts

export type DesktopPermission = NotificationPermission | "unsupported";
export const desktopPermission = (): DesktopPermission => (typeof Notification === "undefined" ? "unsupported" : Notification.permission);
export async function askDesktopPermission(): Promise<DesktopPermission> {
  if (typeof Notification === "undefined") return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/*
 * The inbox store: newest notifications and counts, shared by the bell and the
 * desktop poller. One poll a minute (and when the tab comes back into view)
 * picks up new ones; those the person's settings allow pop up on the desktop
 * (when RiggStudio isn't in view) and play one of Rigg's sounds (in view or not).
 */
let items: InboxItem[] | null = null;
let prefs: NotificationPrefs | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let seen = new Set<string>();
let started = false;
onAccountChange(() => {
  items = null;
  prefs = null;
  seen = new Set();
  emit();
});

async function refresh(alert: boolean) {
  try {
    const [list, p] = await Promise.all([api.notifications(), prefs ? Promise.resolve(prefs) : api.notificationPrefs()]);
    prefs = p;
    const fresh = items === null ? [] : list.filter((n) => !seen.has(n.id) && !n.readAt);
    items = list;
    list.forEach((n) => seen.add(n.id));
    emit();
    const wanted = alert && desktopPermission() === "granted" ? fresh.filter((n) => wantsDesktop(p, n.reason)) : [];
    if (wanted.length) await announce(wanted, p.desktopSound);
  } catch {
    // Offline or signed out: try again next time.
  }
}

/** One sound for however many arrived, then up to three pop-ups. */
async function announce(wanted: InboxItem[], sound: boolean) {
  // Every open tab polls; only the first to claim these plays the sound.
  const mine = sound && (await claimSound(wanted.map((n) => n.id)));
  const played = mine && (await playSound(loudestSound(wanted.map((n) => n.reason))!));
  // The computer's own sound stays off, unless the browser wouldn't let ours play.
  const silent = !mine || played;
  if (document.visibilityState !== "visible") wanted.slice(0, 3).forEach((n) => popUp(n, silent));
}

function popUp(n: InboxItem, silent: boolean) {
  const d = describe(n);
  try {
    const note = new Notification(`${n.actorName || n.actorEmail} ${d.verb.toLowerCase()}${n.title ? ` · ${n.title}` : ""}`, { body: n.body || undefined, tag: n.id, silent });
    note.onclick = () => {
      window.focus();
      void open(n);
      note.close();
    };
  } catch {
    // Some browsers only allow notifications from a service worker.
  }
}

/** The person's notification settings, for what notifies them outside the inbox. */
const alertPrefs = async () => (prefs ??= await api.notificationPrefs());

/** Something on this page needs an answer, once per id: Rigg's sound, if they have sounds on. */
export async function sound(ids: string[], which: NotificationSound) {
  const p = await alertPrefs().catch(() => null);
  if (p?.desktop && p.desktopSound && (await claimSound(ids))) await playSound(which);
}

/** The same while this tab is out of view: a desktop notification that leads back to it. The sound waits until they're back. */
export async function popUpHere(title: string, body: string, tag: string) {
  const p = await alertPrefs().catch(() => null);
  if (!p?.desktop || desktopPermission() !== "granted" || document.visibilityState === "visible") return;
  try {
    const note = new Notification(title, { body, tag, silent: true });
    note.onclick = () => {
      window.focus();
      note.close();
    };
  } catch {
    // Some browsers only allow notifications from a service worker.
  }
}

/** Start polling once (App calls it after sign-in). */
export function startInbox() {
  if (started) return;
  started = true;
  void refresh(false);
  setInterval(() => void refresh(true), 60_000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && void refresh(false));
}
/** Settings changed: read them again on the next poll. */
export const forgetInboxPrefs = () => (prefs = null);

const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
const useInbox = () => useSyncExternalStore(subscribe, () => items);

// ---------------------------------------------------------------- rendering

function describe(n: InboxItem): { verb: string; icon: IconName } {
  switch (n.reason) {
    case "mention":
      return { verb: "Mentioned you", icon: "at" };
    case "reply":
      return { verb: "Replied", icon: "comment" };
    case "comment":
      return { verb: "Commented", icon: "comment" };
    case "shared":
      return { verb: n.body || "Shared with you", icon: "check" };
    case "seat_request":
      return { verb: "Asked for an editor seat", icon: "userPlus" };
    case "client_approved":
      return { verb: "Approved", icon: "check" };
    case "client_changes":
      return { verb: "Asked for changes", icon: "comment" };
    case "proposal_accepted":
      return { verb: "Accepted the proposal", icon: "check" };
    case "client_choice":
      return { verb: "Sent their choice of options", icon: "check" };
  }
}

async function open(n: InboxItem) {
  if (!n.readAt) void markRead([n.id]);
  if (n.optionId) navigate(`/options/${encodeURIComponent(n.optionId)}${n.commentId ? `?comment=${encodeURIComponent(n.commentId)}` : ""}`);
  else if (n.packageId) navigate(`/drawings/${encodeURIComponent(n.packageId)}${n.commentId ? `?comment=${encodeURIComponent(n.commentId)}` : ""}`);
  else if (n.projectId) navigate(`/projects/${encodeURIComponent(n.projectId)}`);
  else if (n.reason === "seat_request") navigate("/team");
}

async function markRead(ids?: string[]) {
  const at = new Date().toISOString();
  items = (items ?? []).map((n) => (!ids || ids.includes(n.id) ? { ...n, readAt: n.readAt ?? at } : n));
  emit();
  await api.markNotificationsRead(ids).catch(() => {});
}

/** Several comments in a row from one person on one file show as one row ("3 comments"). */
interface Row {
  key: string;
  first: InboxItem;
  all: InboxItem[];
}
function group(list: InboxItem[]): Row[] {
  const rows: Row[] = [];
  for (const n of list) {
    const last = rows[rows.length - 1];
    if (last && n.reason === "comment" && last.first.reason === "comment" && last.first.actorId === n.actorId && last.first.optionId === n.optionId && last.first.packageId === n.packageId) last.all.push(n);
    else rows.push({ key: n.id, first: n, all: [n] });
  }
  return rows;
}

const when = (iso: string) => {
  const d = new Date(iso);
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

type Filter = "all" | "requests" | "unread";
type Scope = "all" | "comments" | "access";

/** The bell in the dashboard's top bar, with the unread count, and its inbox. */
export function InboxButton() {
  const list = useInbox();
  const [open, setOpen] = useState(false);
  useEffect(() => startInbox(), []);
  const unread = (list ?? []).filter((n) => !n.readAt).length;
  return (
    <div className="inbox">
      <button className={`icon-btn inbox-btn${open ? " on" : ""}`} title="Notifications" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="bell" />
        {unread > 0 && <span className="inbox-dot" aria-hidden />}
      </button>
      {open && (
        <>
          <div className="popover-scrim" onMouseDown={() => setOpen(false)} />
          <InboxPanel list={list} onClose={() => setOpen(false)} />
        </>
      )}
    </div>
  );
}

function InboxPanel({ list, onClose }: { list: InboxItem[] | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [filter, setFilter] = useState<Filter>("all");
  const [scope, setScope] = useState<Scope>("all");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const go = useCallback(
    (n: InboxItem) => {
      onClose();
      void open(n);
    },
    [onClose],
  );
  const all = list ?? [];
  const inScope = all.filter((n) => scope === "all" || (scope === "comments" ? COMMENT_REASONS.includes(n.reason) : isRequest(n.reason)));
  const requests = inScope.filter((n) => n.reason === "seat_request");
  const unread = inScope.filter((n) => !n.readAt);
  const shown = filter === "requests" ? requests : filter === "unread" ? unread : inScope;
  return (
    <div ref={ref} className="inbox-panel" role="dialog" aria-label="Notifications">
      <div className="inbox-head">
        <select className="inbox-scope" aria-label="Show" value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
          <option value="all">All notifications</option>
          <option value="comments">Comments and mentions</option>
          <option value="access">Invites and requests</option>
        </select>
        <span className="grow" />
        <button
          className="icon-btn"
          title="Notification settings"
          onClick={() => {
            onClose();
            openSettings("notifications");
          }}
        >
          <Icon name="settings" />
        </button>
      </div>
      <div className="inbox-tabs">
        <div className="seg" role="tablist">
          {(
            [
              ["all", "All"],
              ["requests", `Requests${requests.length ? ` (${requests.length})` : ""}`],
              ["unread", `Unread${unread.length ? ` (${unread.length})` : ""}`],
            ] as [Filter, string][]
          ).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={filter === id} className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
        <span className="grow" />
        <button className="link-btn" disabled={!unread.length} onClick={() => void markRead(unread.map((n) => n.id))}>
          Mark all as read
        </button>
      </div>
      <div className="inbox-list">
        {list === null ? (
          <div className="inbox-empty muted">Loading…</div>
        ) : shown.length === 0 ? (
          <div className="inbox-empty muted">
            {filter === "unread" ? "You're all caught up." : filter === "requests" ? "No requests waiting on you." : "Comments, mentions, replies and invites will show up here."}
          </div>
        ) : (
          group(shown).map((r) => {
            const n = r.first;
            const d = describe(n);
            const isUnread = r.all.some((x) => !x.readAt);
            return (
              <button
                key={r.key}
                className={`inbox-row${isUnread ? " unread" : ""}`}
                onClick={() => {
                  if (r.all.length > 1) void markRead(r.all.map((x) => x.id));
                  go(n);
                }}
              >
                <span className="inbox-avatar">
                  <Avatar id={n.actorId} name={n.actorName || n.actorEmail || "?"} avatar={n.actorAvatar} />
                </span>
                <span className="inbox-main">
                  <span className="inbox-line">
                    <span className="grow ellipsis w-medium">{n.actorName || n.actorEmail || "Someone"}</span>
                    <span className="faint text-caption">{when(n.createdAt)}</span>
                  </span>
                  <span className="inbox-what">
                    <Icon name={d.icon} size="xs" />
                    <span className="ellipsis">
                      {r.all.length > 1 ? `${r.all.length} comments` : d.verb}
                      {n.title ? ` · ${n.title}` : ""}
                    </span>
                  </span>
                  {r.all.length === 1 && n.body && n.reason !== "shared" && <span className="inbox-body">{n.body}</span>}
                </span>
                {isUnread && <span className="inbox-unread" aria-label="Unread" />}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
