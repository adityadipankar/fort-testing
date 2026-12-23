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
  /** Desktop notifications make a sound. */
  desktopSound: z.boolean(),
  /** Rigg Survey on the phone: push notifications, like desktop's. */
  push: z.boolean(),
  pushComments: CommentLevel,
  /** Phone notifications make a sound. */
  pushSound: z.boolean(),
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
  desktopSound: true,
  push: true,
  pushComments: "mentions",
  pushSound: true,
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
export type NotificationReason = "mention" | "reply" | "comment" | "shared" | "seat_request" | "client_approved" | "client_changes" | "proposal_accepted" | "client_choice";
export const COMMENT_REASONS: NotificationReason[] = ["mention", "reply", "comment"];
/** A client answered a link this person sent: approved a flowmap, asked for changes, accepted a proposal, or chose between its budget tiers. */
export const isClientAnswer = (r: NotificationReason) => r === "client_approved" || r === "client_changes" || r === "proposal_accepted" || r === "client_choice";
export const isRequest = (r: NotificationReason) => r === "shared" || r === "seat_request" || isClientAnswer(r);
/** Whether it needs the person to do something (Figma's "need my response"). */
export const needsResponse = (r: NotificationReason) => r === "seat_request" || r === "client_choice";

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

/** Whether Rigg Survey pushes it to the person's phones. Same rules as desktop pop-ups, with their own switch and comment level. */
export function wantsPush(p: NotificationPrefs, reason: NotificationReason): boolean {
  if (!p.push) return false;
  return isRequest(reason) || levelAllows(p.pushComments, reason);
}

/**
 * Rigg's notification sounds: someone wrote something, someone wants
 * something from you, or a client said yes. The files are made by
 * scripts/notification-sounds.mjs, one copy each for the web app and Rigg Survey.
 */
export type NotificationSound = "message" | "request" | "approved";
export const NOTIFICATION_SOUNDS: NotificationSound[] = ["message", "request", "approved"];
export function soundFor(reason: NotificationReason): NotificationSound {
  if (reason === "client_approved" || reason === "proposal_accepted") return "approved";
  return COMMENT_REASONS.includes(reason) ? "message" : "request";
}
/** Several arrive at once: one sound, for the one that matters most. */
export function loudestSound(reasons: NotificationReason[]): NotificationSound | null {
  const sounds = reasons.map(soundFor);
  return (["approved", "request", "message"] as const).find((s) => sounds.includes(s)) ?? null;
}
export const soundFile = (s: NotificationSound) => `rigg_${s}.wav`;
/** An Android channel keeps the sound it was first made with: bump this when the files change, so phones make new channels. */
export const PUSH_SOUND_VERSION = 1;
/** The Android channel a push goes to. Each sound has its own, and "silent" has none. */
export const pushChannel = (s: NotificationSound | null) => `${s ?? "silent"}-${PUSH_SOUND_VERSION}`;

/** A push notification's words: who did what, and to which file. */
export function pushText(n: { reason: NotificationReason; actorName: string; title: string; body: string }): { title: string; body: string } {
  const who = n.actorName || "Someone";
  switch (n.reason) {
    case "mention":
      return { title: `${who} mentioned you in ${n.title}`, body: n.body };
    case "reply":
      return { title: `${who} replied in ${n.title}`, body: n.body };
    case "comment":
      return { title: `${who} commented on ${n.title}`, body: n.body };
    case "shared":
      return { title: `${who} shared ${n.title} with you`, body: n.body };
    case "seat_request":
      return { title: `${who} asked for an editor seat`, body: n.title ? `In ${n.title}. Review it in RiggStudio.` : "Review it in RiggStudio." };
    case "client_approved":
      return { title: `${who} approved ${n.title}`, body: n.body };
    case "client_changes":
      return { title: `${who} asked for changes to ${n.title}`, body: n.body };
    case "proposal_accepted":
      return { title: `${who} accepted ${n.title}`, body: n.body };
    case "client_choice":
      return { title: `${who} sent their choice for ${n.title}`, body: n.body };
  }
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
