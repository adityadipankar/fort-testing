import type { Comment, CommentTarget } from "./model";

/**
 * Comment threads. A thread is its first comment (the root) plus replies that
 * point at it with `parentId`. Every reply is its own record, so two people
 * replying at once (or one offline on the mobile app) merge cleanly by id.
 * These helpers work on the `comments` list of a design.
 */
export interface CommentThread {
  root: Comment;
  replies: Comment[];
}

const byTime = (a: Comment, b: Comment) => a.createdAt.localeCompare(b.createdAt);

/** Threads in the order they were started; replies oldest first. Replies whose root is gone are left out. */
export function commentThreads(comments: Comment[]): CommentThread[] {
  const replies = new Map<string, Comment[]>();
  for (const c of comments) if (c.parentId) replies.set(c.parentId, [...(replies.get(c.parentId) ?? []), c]);
  return comments
    .filter((c) => !c.parentId)
    .sort(byTime)
    .map((root) => ({ root, replies: (replies.get(root.id) ?? []).sort(byTime) }));
}

/** A comment pinned somewhere on the map (rather than about the flowmap as a whole). */
export function isPin(c: Comment): c is Comment & { target: Extract<CommentTarget, { kind: "canvas" }> } {
  return c.target.kind === "canvas" && c.target.pinned === true;
}

export interface NewComment {
  id: string;
  author: string;
  authorId?: string;
  text: string;
  /** Teammates @mentioned (user ids). */
  mentions?: string[];
  createdAt: string;
}

/** Start a thread. */
export function addComment(comments: Comment[], target: CommentTarget, c: NewComment): Comment[] {
  return [...comments, { ...c, target, resolved: false }];
}

/** Reply to a thread (by its root, or any comment in it). Reopens nothing: a resolved thread stays resolved. */
export function replyToThread(comments: Comment[], threadId: string, c: NewComment): Comment[] {
  const hit = comments.find((x) => x.id === threadId);
  const root = hit?.parentId ? comments.find((x) => x.id === hit.parentId) : hit;
  if (!root) return comments;
  return [...comments, { ...c, target: root.target, parentId: root.id, resolved: false }];
}

export function editComment(comments: Comment[], id: string, text: string, at: string, mentions?: string[]): Comment[] {
  const t = text.trim();
  if (!t) return comments;
  return comments.map((c) => {
    if (c.id !== id || c.text === t) return c;
    const { mentions: _m, ...rest } = c;
    const m = mentions ?? c.mentions;
    return { ...rest, text: t, editedAt: at, ...(m?.length ? { mentions: m } : {}) };
  });
}

/** Delete a comment; deleting a thread's first comment deletes its replies too. */
export function deleteComment(comments: Comment[], id: string): Comment[] {
  return comments.filter((c) => c.id !== id && c.parentId !== id);
}

export function setThreadResolved(comments: Comment[], rootId: string, resolved: boolean, by?: string, at?: string): Comment[] {
  return comments.map((c) => {
    if (c.id !== rootId) return c;
    const { resolvedBy: _b, resolvedAt: _a, ...rest } = c;
    return resolved ? { ...rest, resolved: true, ...(by ? { resolvedBy: by } : {}), ...(at ? { resolvedAt: at } : {}) } : { ...rest, resolved: false };
  });
}

/** Move a pinned thread: its root and replies get the new spot (relative to `areaId` when given). */
export function moveCommentPin(comments: Comment[], rootId: string, position: { x: number; y: number }, areaId?: string): Comment[] {
  const target: CommentTarget = { kind: "canvas", pinned: true, position, ...(areaId ? { areaId } : {}) };
  return comments.map((c) => (c.id === rootId || c.parentId === rootId) && isPin(c) ? { ...c, target } : c);
}

/**
 * Comments live on the map, not on the things drawn on it. Older ones (and ones
 * from older phone apps) can still be attached to an object, cable or area.
 */
export function isAttached(c: Comment): boolean {
  return c.target.kind !== "canvas";
}

/**
 * Turn attached threads into pins on the map: `spots` says where, by the id of
 * each thread's first comment. Text, replies and resolved state stay as they are.
 */
export function pinAttached(comments: Comment[], spots: ReadonlyMap<string, CommentTarget>): Comment[] {
  let changed = false;
  const next = comments.map((c) => {
    const target = isAttached(c) ? spots.get(c.parentId ?? c.id) : undefined;
    if (!target) return c;
    changed = true;
    return { ...c, target };
  });
  return changed ? next : comments;
}

/**
 * Something is being deleted: comments still attached to it stay, as comments
 * on the whole flowmap (attached ones normally became pins when the map opened).
 */
export function detachComments(comments: Comment[], on: (target: CommentTarget) => boolean): Comment[] {
  if (!comments.some((c) => isAttached(c) && on(c.target))) return comments;
  return comments.map((c) => (isAttached(c) && on(c.target) ? { ...c, target: { kind: "canvas" as const, position: { x: 0, y: 0 } } } : c));
}

/**
 * An area is going away: pins on it stay where they are on the map. `box` is
 * the area's saved position; without one (auto-placed) they keep their offset.
 */
export function unpinFromArea(comments: Comment[], areaId: string, box?: { x: number; y: number }): Comment[] {
  return comments.map((c) => {
    if (!isPin(c) || c.target.areaId !== areaId) return c;
    const { areaId: _a, ...t } = c.target;
    return { ...c, target: { ...t, position: box ? { x: box.x + t.position.x, y: box.y + t.position.y } : t.position } };
  });
}
