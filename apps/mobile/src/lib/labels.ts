/** How a sketch or flowmap status reads in lists (the project screen and Recent). */
export const STATUS_LABEL: Record<string, string> = {
  surveying: "In progress",
  submitted: "In review",
  mapping: "Mapping",
  bom_review: "BOM review",
  approved: "Approved",
};

/** "just now", "5 min ago", "3 h ago", "2 days ago", then a date (as the web's ago()). */
export function ago(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} ${days === 1 ? "day" : "days"} ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/**
 * What "synced" means, in a few words: whether the surveyor's work is backed
 * up to RiggStudio or still only on this phone. `pill` is the short form for the sync pill; `title` and `detail` are
 * the Account card's. `action` is true when "Sync now" is worth offering.
 */
export function describeSync(s: { state: "idle" | "syncing" | "offline" | "error"; pending: number; lastSyncedAt: string | null }): {
  pill: string;
  /** What the top-right sync button says while work is not on RiggStudio. */
  short: string;
  title: string;
  detail: string;
  action: boolean;
} {
  const n = s.pending;
  const changes = `${n} change${n === 1 ? "" : "s"}`;
  const when = s.lastSyncedAt ? ago(s.lastSyncedAt) : "";
  if (s.state === "syncing")
    return { pill: n ? `Syncing ${n}…` : "Syncing…", short: "Syncing…", title: "Syncing…", detail: n ? changes : "", action: false };
  if (s.state === "error")
    return { pill: "Sync failed", short: "Sync failed", title: n ? `Couldn't sync ${changes}` : "Couldn't sync", detail: "Tap to try again", action: true };
  if (s.state === "offline")
    return n
      ? { pill: `Offline · ${n} on this phone`, short: "Not synced", title: `${changes} to sync`, detail: "Syncs when you're online", action: true }
      : { pill: "Offline", short: "Offline", title: "Offline", detail: when ? `Synced ${when}` : "", action: true };
  if (n) return { pill: `${n} to sync`, short: "Not synced", title: `${changes} to sync`, detail: "Syncs in a moment", action: true };
  if (!s.lastSyncedAt) return { pill: "Not synced yet", short: "Not synced", title: "Not synced yet", detail: "", action: true };
  return { pill: "Synced", short: "Synced", title: "Synced", detail: when, action: false };
}

/** Short, friendly lines shown while Rigg Survey checks RiggStudio for anything new. */
export const CHECKING_LINES = [
  "Looking for anything new…",
  "Could there be something new?",
  "Checking what's changed…",
  "Seeing what the team's been up to…",
  "Catching up with the office…",
  "Any fresh sketches? Let's see…",
  "Checking if you've been busy…",
  "Fetching the latest from RiggStudio…",
] as const;

/** A checking line, never the same as the one before. */
export function pickChecking(previous?: string, random: () => number = Math.random): string {
  const pool = CHECKING_LINES.filter((l) => l !== previous);
  return pool[Math.floor(random() * pool.length)] ?? CHECKING_LINES[0];
}

/** Said after a pull to refresh that found nothing new: a little fun. */
export const NOTHING_NEW_LINES = [
  "All caught up ✨",
  "Nothing new. Go grab a coffee ☕",
  "Quiet out there. You're up to date 😌",
  "No news is good news 👌",
  "Fresh as it gets 🍃",
  "Nothing new since last time 🙌",
] as const;

export function pickNothingNew(random: () => number = Math.random): string {
  return NOTHING_NEW_LINES[Math.floor(random() * NOTHING_NEW_LINES.length)] ?? NOTHING_NEW_LINES[0];
}
