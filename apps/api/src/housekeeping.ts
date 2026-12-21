import { MEDIA_PREFIXES, purgeTrash, referencedMediaKeys, type Db } from "@signal/db";
import type { MediaStore } from "./media";
import { reportError } from "./sentry";

/**
 * Daily clean-up, so deleted things are really gone (GDPR storage limitation
 * and erasure):
 *  1. the Trash: projects, sketches and flowmaps deleted over 30 days ago;
 *  2. the media sweep: uploaded files that no database row mentions any more
 *     (deleted teams, accounts, purged projects, replaced pictures).
 *
 * A file is only removed once it is older than MEDIA_GRACE_DAYS, so an upload
 * whose record hasn't been saved yet (a phone mid-sync) is never caught.
 */
export const MEDIA_GRACE_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

export interface SweepResult {
  checked: number;
  removed: number;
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
  const unused = all.filter((o) => !used.has(o.key) && o.modifiedAt.getTime() < cutoff);
  if (unused.length > 20 && unused.length > all.length / 2) {
    const refused = `media sweep would remove ${unused.length} of ${all.length} files; not removing any`;
    reportError(new Error(refused), { job: "media sweep" });
    return { checked: all.length, removed: 0, refused };
  }
  if (!opts.dryRun) for (const o of unused) await media.remove(o.key);
  return { checked: all.length, removed: opts.dryRun ? 0 : unused.length };
}

export async function runHousekeeping(db: Db, media: MediaStore | null, now = new Date()) {
  const trash = await purgeTrash(db, now);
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
