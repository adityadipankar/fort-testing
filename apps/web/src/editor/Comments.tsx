import {
  addComment,
  commentThreads,
  deleteComment,
  editComment,
  replyToThread,
  setThreadResolved,
  type Comment,
  type CommentTarget,
  type CommentThread,
} from "@signal/core";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent } from "react";
import { newId, userName } from "../api";
import { getSession } from "../session";
import { Icon } from "../ui/Icon";

/** Who is commenting: the signed-in user (comments from before accounts have only a name). */
export interface Commenter {
  name: string;
  id?: string;
}

export function currentCommenter(): Commenter {
  const s = getSession();
  return { name: userName(), id: s?.user.id };
}

/** Everything the comment UI can do. Each change touches one comment record, so teammates' edits merge by id. */
export interface CommentActions {
  me: Commenter;
  /** Start a thread; returns its id. */
  post: (target: CommentTarget, text: string) => string;
  reply: (threadId: string, text: string) => void;
  edit: (id: string, text: string) => void;
  remove: (id: string) => void;
  resolve: (rootId: string, resolved: boolean) => void;
}

export function makeCommentActions(update: (change: (cs: Comment[]) => Comment[]) => void, me: Commenter): CommentActions {
  const now = () => new Date().toISOString();
  const by = () => ({ author: me.name, ...(me.id ? { authorId: me.id } : {}) });
  return {
    me,
    post: (target, text) => {
      const id = newId("cm");
      update((cs) => addComment(cs, target, { id, ...by(), text: text.trim(), createdAt: now() }));
      return id;
    },
    reply: (threadId, text) => update((cs) => replyToThread(cs, threadId, { id: newId("cm"), ...by(), text: text.trim(), createdAt: now() })),
    edit: (id, text) => update((cs) => editComment(cs, id, text, now())),
    remove: (id) => update((cs) => deleteComment(cs, id)),
    resolve: (rootId, resolved) => update((cs) => setThreadResolved(cs, rootId, resolved, me.name, now())),
  };
}

export const isMine = (c: Comment, me: Commenter) => (c.authorId && me.id ? c.authorId === me.id : !c.authorId && c.author === me.name);

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1]![0] : "")).toUpperCase();
}

/** "now", "5m", "3h", "2d", then a date. */
export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function useThreads(comments: Comment[]) {
  return useMemo(() => commentThreads(comments), [comments]);
}

/** A pin on the map: the thread starter's initials in a speech-bubble, its point on the spot. */
export function PinBubble({ name, resolved, active, count }: { name: string; resolved?: boolean; active?: boolean; count?: number }) {
  return (
    <span className={`pin-bubble${resolved ? " resolved" : ""}${active ? " active" : ""}`}>
      {resolved ? <Icon name="check" size="xs" weight="bold" /> : initials(name)}
      {count ? <span className="pin-count">{count}</span> : null}
    </span>
  );
}

/** Text box that posts on Enter (Shift+Enter for a new line). */
function Composer({ placeholder, initial = "", submitLabel, autoFocus, onSubmit, onCancel }: { placeholder: string; initial?: string; submitLabel: string; autoFocus?: boolean; onSubmit: (text: string) => void; onCancel?: () => void }) {
  const [text, setText] = useState(initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!autoFocus) return;
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [autoFocus]);
  const send = () => {
    if (!text.trim()) return;
    onSubmit(text);
    setText("");
  };
  const onKey = (e: RKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    } else if (e.key === "Escape" && onCancel) {
      e.stopPropagation();
      onCancel();
    }
  };
  return (
    <div className="comment-composer">
      <textarea ref={ref} className="textarea" rows={1} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} />
      <div className="comment-composer-actions">
        {onCancel && (
          <button className="btn small ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button className="btn small primary" onClick={send} disabled={!text.trim()}>
          {submitLabel}
        </button>
      </div>
    </div>
  );
}

function Message({ c, actions, first, onRemoved }: { c: Comment; actions: CommentActions; first: boolean; onRemoved?: () => void }) {
  const [editing, setEditing] = useState(false);
  const mine = isMine(c, actions.me);
  return (
    <div className="comment-msg">
      <span className="avatar small">{initials(c.author)}</span>
      <div className="comment-msg-main">
        <div className="comment-msg-head">
          <span className="comment-author ellipsis">{c.author}</span>
          <span className="comment-time" title={new Date(c.createdAt).toLocaleString()}>
            {timeAgo(c.createdAt)}
            {c.editedAt ? " · edited" : ""}
          </span>
          {mine && !editing && (
            <span className="comment-msg-tools">
              <button className="icon-btn small" title="Edit" onClick={() => setEditing(true)}>
                <Icon name="pencil" size="xs" />
              </button>
              <button
                className="icon-btn small"
                title={first ? "Delete thread" : "Delete"}
                onClick={() => {
                  actions.remove(c.id);
                  if (first) onRemoved?.();
                }}
              >
                <Icon name="trash" size="xs" />
              </button>
            </span>
          )}
        </div>
        {editing ? (
          <Composer
            placeholder="Edit comment"
            initial={c.text}
            submitLabel="Save"
            autoFocus
            onCancel={() => setEditing(false)}
            onSubmit={(t) => {
              actions.edit(c.id, t);
              setEditing(false);
            }}
          />
        ) : (
          <div className="comment-text">{c.text}</div>
        )}
      </div>
    </div>
  );
}

/** One thread: its messages, resolve, and a reply box. Used on map pins and in the side panel. */
export function ThreadView({ thread, actions, onClose, compact, autoFocus }: { thread: CommentThread; actions: CommentActions; onClose?: () => void; compact?: boolean; autoFocus?: boolean }) {
  const { root, replies } = thread;
  return (
    <div className={`comment-thread${compact ? " compact" : ""}${root.resolved ? " resolved" : ""}`}>
      {!compact && (
        <div className="comment-thread-head">
          <span className="eyebrow">{root.resolved ? `Resolved${root.resolvedBy ? ` by ${root.resolvedBy}` : ""}` : "Comment"}</span>
          <span className="grow" />
          <button className={`icon-btn small${root.resolved ? " on" : ""}`} title={root.resolved ? "Reopen" : "Resolve"} onClick={() => actions.resolve(root.id, !root.resolved)}>
            <Icon name="check" size="sm" />
          </button>
          {onClose && (
            <button className="icon-btn small" title="Close (Esc)" onClick={onClose}>
              <Icon name="close" size="sm" />
            </button>
          )}
        </div>
      )}
      <div className="comment-msgs">
        {[root, ...replies].map((c, i) => (
          <Message key={c.id} c={c} actions={actions} first={i === 0} onRemoved={onClose} />
        ))}
      </div>
      <Composer placeholder="Reply" submitLabel="Reply" autoFocus={autoFocus} onSubmit={(t) => actions.reply(root.id, t)} />
      {compact && (
        <div className="comment-thread-foot">
          <button className="btn small ghost" onClick={() => actions.resolve(root.id, !root.resolved)}>
            {root.resolved ? "Reopen" : "Resolve"}
          </button>
        </div>
      )}
    </div>
  );
}

/** The box for a new pin's first comment. */
export function NewThread({ onPost, onCancel, me }: { onPost: (text: string) => void; onCancel: () => void; me: Commenter }) {
  return (
    <div className="comment-thread">
      <div className="comment-msg">
        <span className="avatar small">{initials(me.name)}</span>
        <div className="comment-msg-main">
          <Composer placeholder="Add a comment" submitLabel="Post" autoFocus onSubmit={onPost} onCancel={onCancel} />
        </div>
      </div>
    </div>
  );
}
