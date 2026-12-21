import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mediaKeysIn, openDb, referencedMediaKeys, seed, schema, type DbHandle } from "@signal/db";
import type { MediaStore } from "../src/media";
import { MEDIA_GRACE_DAYS, ORPHAN_BACKUP_PREFIX, sweepMedia } from "../src/housekeeping";

let h: DbHandle;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
});
afterAll(() => h.close());

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2027-01-10T00:00:00Z");
const old = new Date(now.getTime() - (MEDIA_GRACE_DAYS + 1) * DAY);
const fresh = new Date(now.getTime() - DAY);

function fakeStore(files: Record<string, Date>) {
  const removed: string[] = [];
  const store: MediaStore = {
    uploadForm: async () => ({ url: "", fields: {} }),
    exists: async (k) => k in files,
    readUrl: async (k) => k,
    put: async (k) => void (files[k] = now),
    copy: async (from, to) => void (files[to] = files[from]!),
    remove: async (k) => void (removed.push(k), delete files[k]),
    list: async (prefix) => Object.entries(files).filter(([k]) => k.startsWith(prefix)).map(([key, modifiedAt]) => ({ key, modifiedAt })),
  };
  return { store, removed };
}

describe("finding media keys", () => {
  it("picks keys out of rows and JSON, under the upload folders only", () => {
    expect(mediaKeysIn('{"cover":{"imageKey":"covers/p1/a.jpg"},"m":["survey-media/p1/r1/b.m4a"]}')).toEqual(["covers/p1/a.jpg", "survey-media/p1/r1/b.m4a"]);
    expect(mediaKeysIn("backups/db.sql")).toEqual([]);
  });
  it("finds keys stored in any table", async () => {
    await h.db.insert(schema.teams).values({ id: "team_media_ref", name: "Media refs" });
    await h.db.insert(schema.auditEvents).values({ id: "evt_media_ref", teamId: "team_media_ref", action: "test", targetKind: "team", details: { picture: "plans/kept-by-settings/x.png" } });
    expect((await referencedMediaKeys(h.db)).has("plans/kept-by-settings/x.png")).toBe(true);
  });
});

describe("the media sweep", () => {
  it("removes old files nothing mentions, keeps referenced and recent ones", async () => {
    const { store, removed } = fakeStore({
      "plans/kept-by-settings/x.png": old,
      "covers/gone/a.jpg": old,
      "survey-media/gone/r/b.jpg": old,
      "images/just-uploaded/c.png": fresh,
      "backups/not-ours.sql": old,
    });
    const r = await sweepMedia(h.db, store, now);
    expect(r.refused).toBeUndefined();
    expect(removed.sort()).toEqual(["covers/gone/a.jpg", "survey-media/gone/r/b.jpg"]);
    // The first sweep keeps one backup copy of what it deleted, and only the first.
    // Recent unreferenced files are backed up too (they'd be deleted after the backup is done), but not deleted yet.
    expect(r.backedUp).toBe(3);
    expect(await store.exists(`${ORPHAN_BACKUP_PREFIX}images/just-uploaded/c.png`)).toBe(true);
    expect(removed).not.toContain("images/just-uploaded/c.png");
    expect(await store.exists(`${ORPHAN_BACKUP_PREFIX}covers/gone/a.jpg`)).toBe(true);
    expect(await store.exists(`${ORPHAN_BACKUP_PREFIX}survey-media/gone/r/b.jpg`)).toBe(true);
    await store.put("covers/gone-later/d.jpg", new Uint8Array(), "image/jpeg");
    const second = await sweepMedia(h.db, store, new Date(now.getTime() + 30 * DAY));
    expect(second.backedUp).toBeUndefined();
    expect(removed).toContain("covers/gone-later/d.jpg");
    expect(await store.exists(`${ORPHAN_BACKUP_PREFIX}covers/gone-later/d.jpg`)).toBe(false);
  });

  it("refuses to wipe most of a large store at once", async () => {
    const files: Record<string, Date> = {};
    for (let i = 0; i < 30; i++) files[`images/orphan/${i}.png`] = old;
    const { store, removed } = fakeStore(files);
    const r = await sweepMedia(h.db, store, now);
    expect(r.removed).toBe(0);
    expect(r.refused).toMatch(/not removing any/);
    expect(removed).toEqual([]);
  });
});
