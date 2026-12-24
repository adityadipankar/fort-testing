/**
 * The pictures new accounts start with, instead of bare initials: squares cut
 * from the four abstract watercolor covers (COVER_ABSTRACTS), 384px, never
 * enlarged. One is picked when the account is made and saved as its picture
 * (`preset:<id>` in users.avatar_key), so it stays theirs until they change it.
 *
 * Files: apps/web/public/default-avatars/<id>.webp, and the same in
 * apps/mobile/assets/avatars (bundled, so they show offline; list them in
 * apps/mobile/src/components/Avatar.tsx). Never remove an id people may have.
 */
export const DEFAULT_AVATARS = [
  "sage-terracotta-1",
  "sage-terracotta-2",
  "sage-terracotta-3",
  "sage-terracotta-4",
  "sage-terracotta-5",
  "sage-teal-1",
  "sage-teal-2",
  "sage-teal-3",
  "sage-teal-4",
  "misty-teal-1",
  "misty-teal-2",
  "misty-teal-3",
  "misty-teal-4",
  "misty-teal-5",
  "soft-ivory-1",
  "soft-ivory-2",
  "soft-ivory-3",
  "soft-ivory-4",
  "soft-ivory-5",
  "soft-ivory-6",
] as const;
export type DefaultAvatarId = (typeof DEFAULT_AVATARS)[number];

const PREFIX = "preset:";

/** What is saved as an account's picture when it starts with a built-in one. */
export const defaultAvatarKey = (id: DefaultAvatarId) => `${PREFIX}${id}`;

/** Whether a saved picture is a built-in one, so there is no uploaded file behind it. */
export const isDefaultAvatarKey = (key: string) => key.startsWith(PREFIX);

/** The built-in picture a saved key (or the `avatar` sent to the apps) names; null for uploads, none, or one this version doesn't have. */
export function defaultAvatarOf(key: string | null | undefined): DefaultAvatarId | null {
  if (!key || !isDefaultAvatarKey(key)) return null;
  const id = key.slice(PREFIX.length);
  return (DEFAULT_AVATARS as readonly string[]).includes(id) ? (id as DefaultAvatarId) : null;
}

/** Where RiggStudio serves a built-in picture. */
export const defaultAvatarPath = (id: DefaultAvatarId) => `/default-avatars/${id}.webp`;
