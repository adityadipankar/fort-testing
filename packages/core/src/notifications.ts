import { z } from "zod";
import type { Comment } from "./model";

/**
 * Settings > Notifications, like Figma's: desktop and email, each with a
 * choice for file comments; email also for invites and requests, a weekly
 * digest, and product news.
 */
export const CommentLevel = z.enum(["all", "mentions", "none"]);
export type CommentLevel = z.infer<typeof CommentLevel>;
export const RequestLevel = z.enum(["all", "mine", "none"]);
export type RequestLevel = z.infer<typeof RequestLevel>;

export const NotificationPrefs = z.object({
  desktop: z.boolean(),
  desktopComments: CommentLevel,
  email: z.boolean(),
  emailComments: CommentLevel,
  emailRequests: RequestLevel,
  weeklyDigest: z.boolean(),
  productNews: z.boolean(),
});
export type NotificationPrefs = z.infer<typeof NotificationPrefs>;

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  desktop: true,
  desktopComments: "all",
  email: true,
  emailComments: "mentions",
  emailRequests: "all",
  weeklyDigest: true,
  productNews: true,
};

export const notificationPrefs = (saved: Partial<NotificationPrefs> | null | undefined): NotificationPrefs => ({ ...DEFAULT_NOTIFICATION_PREFS, ...(saved ?? {}) });

/**
 * What a notification is about. Comments: a @mention, a reply in a thread
 * you're in, or any comment on a file you can open (strongest first).
 * Invites and requests: a project shared with you, or a seat request that
 * needs an admin's answer.
 */
export type NotificationReason = "mention" | "reply" | "comment" | "shared" | "seat_request";
export const COMMENT_REASONS: NotificationReason[] = ["mention", "reply", "comment"];
export const isRequest = (r: NotificationReason) => r === "shared" || r === "seat_request";
/** Whether it needs the person to do something (Figma's "need my response"). */
export const needsResponse = (r: NotificationReason) => r === "seat_request";

/** Whether a comment level lets this reason through. */
export const levelAllows = (level: CommentLevel, reason: NotificationReason) => level === "all" || (level === "mentions" && reason !== "comment");

/** Whether this person gets an email for it. */
export function wantsEmail(p: NotificationPrefs, reason: NotificationReason): boolean {
  if (!p.email) return false;
  if (isRequest(reason)) return p.emailRequests === "all" || (p.emailRequests === "mine" && needsResponse(reason));
  return levelAllows(p.emailComments, reason);
}

/** Whether the app pops up a desktop notification for it. Invites and requests follow the desktop switch alone. */
export function wantsDesktop(p: NotificationPrefs, reason: NotificationReason): boolean {
  if (!p.desktop) return false;
  return isRequest(reason) || levelAllows(p.desktopComments, reason);
}

/** Comments in `after` that weren't in `before` (by id). */
export function newComments(before: Comment[] | undefined, after: Comment[] | undefined): Comment[] {
  const had = new Set((before ?? []).map((c) => c.id));
  return (after ?? []).filter((c) => !had.has(c.id));
}

/**
 * Who hears about a new comment, and why: people it @mentions, then people
 * earlier in the thread (a reply), then everyone else who can open the file.
 * The author never hears about their own comment.
 */
export function commentAudience(comment: Comment, all: Comment[], everyone: string[]): Map<string, NotificationReason> {
  const out = new Map<string, NotificationReason>();
  const add = (id: string | undefined, r: NotificationReason) => {
    if (id && id !== comment.authorId && !out.has(id)) out.set(id, r);
  };
  for (const id of comment.mentions ?? []) add(id, "mention");
  if (comment.parentId) for (const c of all) if (c.id === comment.parentId || c.parentId === comment.parentId) add(c.authorId, "reply");
  for (const id of everyone) add(id, "comment");
  return out;
}

/** The people a comment's text still mentions: "@Name" must appear for each mention kept. */
export function keptMentions(text: string, picked: { id: string; name: string }[]): string[] {
  return [...new Set(picked.filter((p) => text.includes(`@${p.name}`)).map((p) => p.id))];
}
