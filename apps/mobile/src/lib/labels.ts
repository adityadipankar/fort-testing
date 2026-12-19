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
 * What "synced" means, in words a surveyor understands: whether their work is
 * backed up to RiggStudio (where the team sees it) or still only on this
 * phone. `pill` is the short form for the sync pill; `title` and `detail` are
 * the Account card's. `action` is true when "Sync now" is worth offering.
 */
export function describeSync(s: { state: "idle" | "syncing" | "offline" | "error"; pending: number; lastSyncedAt: string | null }): {
  pill: string;
  title: string;
  detail: string;
  action: boolean;
} {
  const n = s.pending;
  const changes = `${n} change${n === 1 ? "" : "s"}`;
  const when = s.lastSyncedAt ? ` · Backed up ${ago(s.lastSyncedAt)}` : "";
  if (s.state === "syncing")
    return { pill: n ? `Backing up ${n}…` : "Backing up…", title: n ? `Backing up ${changes}…` : "Checking for changes…", detail: "Uploading to RiggStudio now", action: false };
  if (s.state === "error")
    return {
      pill: "Backup failed",
      title: n ? `Couldn't back up ${changes}` : "Couldn't reach RiggStudio",
      detail: n ? "They're safe on this phone. Tap to try again." : `Your work is safe on this phone. Tap to try again.${when}`,
      action: true,
    };
  if (s.state === "offline")
    return n
      ? { pill: `Offline · ${n} on this phone`, title: `${changes} on this phone only`, detail: "They'll upload when you're back online", action: true }
      : { pill: "Offline", title: "You're offline", detail: `New changes will upload when you're back online${when}`, action: true };
  if (n) return { pill: `${n} not backed up`, title: `${changes} on this phone only`, detail: "They'll upload in a moment, or tap to back up now", action: true };
  if (!s.lastSyncedAt) return { pill: "Not backed up yet", title: "Nothing backed up yet", detail: "Your sketches upload to RiggStudio as you work", action: true };
  return { pill: "Backed up", title: "Everything's backed up", detail: `Your sketches are saved to RiggStudio, so your team can see them${when}`, action: false };
}
