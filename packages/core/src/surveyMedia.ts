import type { MediaRef, RoomDesign } from "./model";

/**
 * Photos, videos and voice notes taken in Rigg Survey. The phone keeps its own
 * copy and uploads each file once, straight to private storage with a signed
 * form; the survey then names the file by its storage key, and RiggStudio
 * reads it through a short-lived signed link.
 */

export type SurveyMediaKind = MediaRef["kind"];

/** File types each kind of survey media may be uploaded as (MIME type → file extension). */
export const SURVEY_MEDIA_TYPES: Record<SurveyMediaKind, Record<string, string>> = {
  photo: { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif" },
  video: { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/3gpp": "3gp" },
  audio: { "audio/mp4": "m4a", "audio/aac": "aac", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/webm": "webm", "audio/x-caf": "caf", "audio/3gpp": "3gp", "audio/ogg": "ogg" },
};

/** The largest file of each kind (bytes). A phone video of a few minutes fits. */
export const SURVEY_MEDIA_MAX_BYTES: Record<SurveyMediaKind, number> = {
  photo: 25 * 1024 * 1024,
  video: 500 * 1024 * 1024,
  audio: 50 * 1024 * 1024,
};

const EXT_ALIASES: Record<string, string> = { jpeg: "jpg", qt: "mov", m4v: "mp4" };

/** The MIME type to upload a file as, from its kind and file extension; null if that type isn't taken. */
export function surveyMediaContentType(kind: SurveyMediaKind, ext: string): string | null {
  const e = EXT_ALIASES[ext.toLowerCase()] ?? ext.toLowerCase();
  const hit = Object.entries(SURVEY_MEDIA_TYPES[kind]).find(([, x]) => x === e);
  return hit ? hit[0] : null;
}

export const isSurveyMediaType = (kind: SurveyMediaKind, contentType: string) => contentType in SURVEY_MEDIA_TYPES[kind];

/** Storage keys of survey media live under this folder. */
export const SURVEY_MEDIA_PREFIX = "survey-media/";

/** Every uploaded media file the design names. */
export const surveyMediaKeys = (d: RoomDesign): Set<string> =>
  new Set(d.objects.flatMap((o) => o.media.map((m) => m.key)).filter((k): k is string => !!k));

/** Media still waiting to upload from this phone, with the object it belongs to. */
export function pendingMedia(d: RoomDesign): { objectId: string; media: MediaRef }[] {
  return d.objects.flatMap((o) => o.media.filter((m) => !m.uploaded && !m.key).map((media) => ({ objectId: o.id, media })));
}

/** The design with one media file marked uploaded under `key` (unchanged if it has since been removed). */
export function markMediaUploaded(d: RoomDesign, objectId: string, mediaId: string, key: string, contentType: string): RoomDesign {
  return {
    ...d,
    objects: d.objects.map((o) =>
      o.id !== objectId ? o : { ...o, media: o.media.map((m) => (m.id === mediaId ? { ...m, uploaded: true, key, contentType } : m)) },
    ),
  };
}

/** Whether a media file can be shown from storage (uploaded and named by key). */
export const isStoredMedia = (m: MediaRef): m is MediaRef & { key: string } => m.uploaded && !!m.key;
