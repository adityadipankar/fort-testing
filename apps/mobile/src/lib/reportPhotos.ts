import type { MediaRef, RoomDesign } from "@signal/core";

/**
 * Sizes for the survey PDF, in pixels. The print renderer stores pictures uncompressed (3 bytes a
 * pixel), so a full camera photo adds over 30 MB however small it is printed. The cover is printed
 * 283 mm wide; an equipment photo is 36 mm wide, so 360 px is about 250 dpi.
 */
export const COVER_PX = 1400;
export const THUMB_PX = 360;
/** Up to this many photos keep THUMB_PX; more are made smaller, so the file stays about the same size. */
const FULL_SIZE_PHOTOS = 40;
/** Photos fetched and shrunk at the same time. */
const AT_ONCE = 3;

/**
 * Gives a photo at most `widths[i]` pixels wide for each width, as image sources for the report.
 * Throws if it can't be read or downloaded: `Unreachable` when the server doesn't answer, after which
 * it is asked only for photos kept on this device (`online` false). `null` when the photo was taken on
 * another device that has not uploaded it.
 */
export type LoadPhoto = (m: MediaRef, widths: number[], online: boolean) => Promise<string[] | null>;

export class Unreachable extends Error {}

export interface ReportPhotos {
  /** Image sources by media id. */
  photos: Record<string, string>;
  /** The first photo again, large enough for the cover. */
  cover?: string;
  /** Objects left without their photo: not uploaded yet by the device that took it, or not readable just now. */
  notUploaded: number;
  failed: number;
}

/** One photo per object of these designs: its first, or the next one that can be had. */
export async function reportPhotos(designs: RoomDesign[], load: LoadPhoto, online = true): Promise<ReportPhotos> {
  const objects = new Map<string, MediaRef[]>();
  for (const d of designs)
    for (const o of d.objects) {
      const photos = o.media.filter((m) => m.kind === "photo");
      // A flowmap's objects carry the sketch's photos: the same first photo is only fetched once.
      if (photos.length && !objects.has(photos[0]!.id)) objects.set(photos[0]!.id, photos);
    }
  const todo = [...objects.values()];
  const width = Math.round(THUMB_PX * Math.min(1, Math.sqrt(FULL_SIZE_PHOTOS / Math.max(todo.length, 1))));
  const out: ReportPhotos = { photos: {}, notUploaded: 0, failed: 0 };

  const add = async (candidates: MediaRef[], cover: boolean): Promise<boolean> => {
    let failed = false;
    for (const m of candidates) {
      try {
        const got = await load(m, cover ? [width, COVER_PX] : [width], online);
        if (!got) continue;
        out.photos[m.id] = got[0]!;
        if (cover) out.cover = got[1];
        return true;
      } catch (e) {
        // One long wait for a dead connection is enough; don't repeat it for every photo.
        if (e instanceof Unreachable) online = false;
        failed = true;
      }
    }
    if (failed) out.failed++;
    else out.notUploaded++;
    return false;
  };

  // The first photo that can be had is the cover too; the rest follow a few at a time.
  let next = 0;
  while (next < todo.length && !(await add(todo[next++]!, true)));
  const worker = async () => {
    while (next < todo.length) await add(todo[next++]!, false);
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return out;
}

/** What to tell someone before sharing a PDF that some photos are missing from; null when none are. */
export function missingPhotos({ notUploaded, failed }: Pick<ReportPhotos, "notUploaded" | "failed">): { title: string; message: string } | null {
  const n = notUploaded + failed;
  if (!n) return null;
  const why = [
    notUploaded && `${count(notUploaded)} taken on another device that hasn't synced ${notUploaded === 1 ? "it" : "them"} yet. Open Rigg Survey there to sync.`,
    failed && `${count(failed)} not available right now. Check your internet connection and try again.`,
  ].filter(Boolean);
  return { title: n === 1 ? "A photo is missing from this PDF" : `${n} photos are missing from this PDF`, message: why.join("\n\n") };
}

const count = (n: number) => (n === 1 ? "1 photo was" : `${n} photos were`);
