import { z } from "zod";
import type { Comment } from "./model";

/**
 * Comments on a drawing package's sheets, by the team and by the clients it is
 * shared with. A thread is pinned to a spot on a sheet and stays in the list
 * when that sheet goes.
 */
const share = z.number().min(0).max(1);

export const SheetSpot = z.object({
  /** The part whose sheet it is on; null for the cover and its index. */
  part: z.string().min(1).max(100).nullable(),
  /** Which of the part's sheets, from 0. */
  page: z.number().int().min(0).max(999),
  /** Where on the page, as shares of its width and height. */
  x: share,
  y: share,
  /** What the sheet was called then, for when it is gone. */
  number: z.string().max(20).default(""),
  title: z.string().max(300).default(""),
});
export type SheetSpot = z.infer<typeof SheetSpot>;

/** The same shape as a flowmap's comments, so both are shown the same way. `spot` is on a thread's first comment. */
export type PackageComment = Comment & { spot?: SheetSpot };

const text = z.string().trim().min(1).max(5000);
const mentions = z.array(z.string().min(1).max(100)).max(50).default([]);
export const PackageCommentInput = z.union([
  z.object({ id: z.string().regex(/^cm_[A-Za-z0-9]{8,40}$/), text, mentions, spot: SheetSpot }),
  z.object({ id: z.string().regex(/^cm_[A-Za-z0-9]{8,40}$/), text, mentions, parentId: z.string().min(1).max(100) }),
]);
export type PackageCommentInput = z.input<typeof PackageCommentInput>;
export const PackageCommentPatch = z.union([z.object({ text, mentions }), z.object({ resolved: z.boolean() })]);
export type PackageCommentPatch = z.input<typeof PackageCommentPatch>;

/** Someone who can be mentioned on a package. Clients are told names only. */
export interface PackagePerson {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
}

/** Which of the drawn sheets a thread is on; -1 when its sheet is no longer in the package. */
export function sheetOfSpot(pages: readonly { blockId: string | null; waiting?: boolean }[], spot: Pick<SheetSpot, "part" | "page">): number {
  let nth = 0;
  for (let i = 0; i < pages.length; i++) {
    if (pages[i]!.blockId !== spot.part || pages[i]!.waiting) continue;
    if (nth++ === spot.page) return i;
  }
  return -1;
}
