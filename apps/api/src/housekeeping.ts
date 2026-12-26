import { MEDIA_PREFIXES, pruneCatalog, pruneGuests, pruneOAuth, purgeTrash, referencedMediaKeys, type Db } from "@signal/db";
import type { MediaStore } from "./media";
import { reportError } from "./sentry";

/**
 * Daily clean-up, so deleted things are really gone (GDPR storage limitation
 * and erasure):
 *  1. the Trash: projects, sketches and flowmaps deleted over 30 days ago;
 *  2. the media sweep: uploaded files that no database row mentions any more
 *     (deleted teams, accounts, purged projects, replaced pictures);
 *  3. expired Sign in with Rigg tokens and the connections they leave empty;
 *  4. sign-in emails and sessions of people a drawing package was shared with, once expired;
 *  5. Rigg catalog products that no team shares any more.
 *
 * A file is only removed once it is older than MEDIA_GRACE_DAYS, so an upload
 * whose record hasn't been saved yet (a phone mid-sync) is never caught.
 */
export const MEDIA_GRACE_DAYS = 7;
/**
 * Before the first sweep deletes anything, every file it would delete is
 * copied once under this folder (Aditya, 2026-12-21: one backup of the files
 * left behind before deletion was complete). The marker file stops it
 * happening again; the folder is never swept. An S3 lifecycle rule
 * (expire-orphan-backup-30d) deletes the backup 30 days after it is made.
 */
export const ORPHAN_BACKUP_PREFIX = "backup/orphans-before-first-sweep/";
// Outside the backup folder: its 30-day expiry rule must not delete the marker, or the backup would run again.
// v2: the first version only backed up files already past the grace period (none on 21 Dec), so files
// orphaned shortly before the sweep went live would have been deleted later without a copy.
const ORPHAN_BACKUP_DONE = "backup/first-sweep-backup-v2-done.txt";
const DAY = 24 * 60 * 60 * 1000;

export interface SweepResult {
  checked: number;
  removed: number;
  /** Files copied to the one-off backup on this run. */
  backedUp?: number;
  /** Set when the sweep stopped itself instead of deleting. */
  refused?: string;
}

/**
 * Removes files nothing refers to. Refuses (and reports) when it would delete
 * more than half of a large store at once: that smells like a bug in the
 * reference scan, not a real clean-up.
 */
export async function sweepMedia(db: Db, media: MediaStore, now = new Date(), opts: { dryRun?: boolean } = {}): Promise<SweepResult> {
  const used = await referencedMediaKeys(db);
  const cutoff = now.getTime() - MEDIA_GRACE_DAYS * DAY;
  const all = (await Promise.all(MEDIA_PREFIXES.map((p) => media.list(p)))).flat();
  const unreferenced = all.filter((o) => !used.has(o.key));
  const unused = unreferenced.filter((o) => o.modifiedAt.getTime() < cutoff);
  if (unused.length > 20 && unused.length > all.length / 2) {
    const refused = `media sweep would remove ${unused.length} of ${all.length} files; not removing any`;
    reportError(new Error(refused), { job: "media sweep" });
    return { checked: all.length, removed: 0, refused };
  }
  if (opts.dryRun) return { checked: all.length, removed: 0 };
  let backedUp: number | undefined;
  if (!(await media.exists(ORPHAN_BACKUP_DONE))) {
    // Everything nothing refers to, still in its grace period or not: those files would otherwise be
    // deleted on a later run, after the one-off backup is done.
    for (const o of unreferenced) await media.copy(o.key, `${ORPHAN_BACKUP_PREFIX}${o.key}`);
    await media.put(ORPHAN_BACKUP_DONE, new TextEncoder().encode(`${now.toISOString()} ${unreferenced.length} files\n`), "text/plain");
    backedUp = unreferenced.length;
  }
  for (const o of unused) await media.remove(o.key);
  return { checked: all.length, removed: unused.length, ...(backedUp === undefined ? {} : { backedUp }) };
}

export async function runHousekeeping(db: Db, media: MediaStore | null, now = new Date()) {
  const trash = await purgeTrash(db, now);
  await pruneOAuth(db, now);
  await pruneCatalog(db);
  await pruneGuests(db);
  const sweep = media ? await sweepMedia(db, media, now, { dryRun: process.env.MEDIA_SWEEP === "dry" }) : null;
  console.info("housekeeping", { trash, sweep });
  return { trash, sweep };
}

/** Runs housekeeping a minute after start-up, then every `everyMs` (daily by default). MEDIA_SWEEP=off skips it. */
export function startHousekeeping(db: Db, media: MediaStore | null, everyMs = DAY): () => void {
  if (process.env.MEDIA_SWEEP === "off") media = null;
  const run = () =>
    void runHousekeeping(db, media).catch((e) => {
      console.error("housekeeping", e);
      reportError(e, { job: "housekeeping" });
    });
  const first = setTimeout(run, 60_000);
  const timer = setInterval(run, everyMs);
  for (const t of [first, timer]) (t as { unref?: () => void }).unref?.();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
