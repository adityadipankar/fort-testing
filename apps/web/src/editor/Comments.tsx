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
import { keptMentions } from "@signal/core";
import type { Person } from "@signal/client";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent, type ReactNode } from "react";
import { newId, userName } from "../api";
import { getSession } from "../session";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";

/** People who can be @mentioned here (everyone who can open the file). Empty: no mentions. */
export const MentionPeople = createContext<Person[]>([]);
/** Who is writing, where that isn't the signed-in user: a client on a shared package. They aren't offered themselves. */
export const CommenterId = createContext<string | undefined>(undefined);
const nameOf = (p: Person) => p.name || p.email;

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
  post: (target: CommentTarget, text: string, mentions?: string[]) => string;
  reply: (threadId: string, text: string, mentions?: string[]) => void;
  edit: (id: string, text: string, mentions?: string[]) => void;
  remove: (id: string) => void;
  resolve: (rootId: string, resolved: boolean) => void;
}

/** What can be done in a thread that is there already. */
export type ThreadActions = Omit<CommentActions, "post">;

export function makeCommentActions(update: (change: (cs: Comment[]) => Comment[]) => void, me: Commenter): CommentActions {
  const now = () => new Date().toISOString();
  const by = () => ({ author: me.name, ...(me.id ? { authorId: me.id } : {}) });
  const tagged = (m?: string[]) => (m?.length ? { mentions: m } : {});
  return {
    me,
    post: (target, text, mentions) => {
      const id = newId("cm");
      update((cs) => addComment(cs, target, { id, ...by(), text: text.trim(), ...tagged(mentions), createdAt: now() }));
      return id;
    },
    reply: (threadId, text, mentions) => update((cs) => replyToThread(cs, threadId, { id: newId("cm"), ...by(), text: text.trim(), ...tagged(mentions), createdAt: now() })),
    edit: (id, text, mentions) => update((cs) => editComment(cs, id, text, now(), mentions ?? [])),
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

/** The "@query" being typed just before the caret, if any. */
function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const m = /(^|\s)@([^\s@]{0,30})$/.exec(text.slice(0, caret));
  return m ? { start: caret - m[2]!.length - 1, query: m[2]!.toLowerCase() } : null;
}

/** Text box that posts on Enter (Shift+Enter for a new line). Typing @ offers people to mention. */
function Composer({ placeholder, initial = "", initialMentions, submitLabel, autoFocus, onSubmit, onCancel }: { placeholder: string; initial?: string; initialMentions?: string[]; submitLabel: string; autoFocus?: boolean; onSubmit: (text: string, mentions: string[]) => void; onCancel?: () => void }) {
  const people = useContext(MentionPeople);
  const [text, setText] = useState(initial);
  const [picked, setPicked] = useState<Person[]>(() => people.filter((p) => initialMentions?.includes(p.id)));
  const [caret, setCaret] = useState(initial.length);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!autoFocus) return;
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [autoFocus]);
  const q = people.length ? mentionQuery(text, caret) : null;
  const meId = useContext(CommenterId) ?? getSession()?.user.id;
  const matches = q && dismissed !== q.start ? people.filter((p) => p.id !== meId && (nameOf(p).toLowerCase().includes(q.query) || p.email.toLowerCase().startsWith(q.query))).slice(0, 6) : [];
  const choose = (p: Person) => {
    if (!q) return;
    const insert = `@${nameOf(p)} `;
    const next = text.slice(0, q.start) + insert + text.slice(caret);
    setText(next);
    setPicked((list) => (list.some((x) => x.id === p.id) ? list : [...list, p]));
    const at = q.start + insert.length;
    setCaret(at);
    setActive(0);
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(at, at);
    });
  };
  const send = () => {
    if (!text.trim()) return;
    onSubmit(text, keptMentions(text, picked.map((p) => ({ id: p.id, name: nameOf(p) }))));
    setText("");
    setPicked([]);
  };
  const onKey = (e: RKeyboardEvent<HTMLTextAreaElement>) => {
    if (matches.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setActive((a) => (a + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
        return;
      }
      if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey && !e.nativeEvent.isComposing) {
        e.preventDefault();
        choose(matches[Math.min(active, matches.length - 1)]!);
        return;
      }
      if (e.key === "Escape") {
        e.stopPropagation();
        setDismissed(q!.start);
        return;
      }
    }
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
      {matches.length > 0 && (
        <div className="mention-list" role="listbox" aria-label="People to mention">
          {matches.map((p, i) => (
            <button
              key={p.id}
              role="option"
              aria-selected={i === active}
              className={`mention-option${i === active ? " on" : ""}`}
              onMouseDown={(e) => (e.preventDefault(), choose(p))}
              onMouseEnter={() => setActive(i)}
            >
              <Avatar id={p.id} name={nameOf(p)} avatar={p.avatar} size="small" />
              <span className="grow ellipsis">{nameOf(p)}</span>
              {p.name && p.email && <span className="faint text-caption ellipsis">{p.email}</span>}
            </button>
          ))}
        </div>
      )}
      <textarea
        ref={ref}
        className="textarea"
        rows={2}
        placeholder={people.length ? `${placeholder}. Type @ to mention someone` : placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setCaret(e.target.selectionStart);
          setActive(0);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onKeyDown={onKey}
      />
      <div className="comment-composer-actions">
        {onCancel && (
          <button className="btn small" onClick={onCancel}>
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

/** A comment's text with its @mentions picked out. */
function CommentText({ c }: { c: Comment }) {
  const people = useContext(MentionPeople);
  const names = (c.mentions ?? []).map((id) => people.find((p) => p.id === id)).filter((p): p is Person => !!p).map((p) => `@${nameOf(p)}`);
  if (!names.length) return <div className="comment-text">{c.text}</div>;
  const re = new RegExp(`(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  const parts: ReactNode[] = c.text.split(re).map((part, i) => (names.includes(part) ? <span key={i} className="mention">{part}</span> : part));
  return <div className="comment-text">{parts}</div>;
}

function Message({ c, actions, first, onRemoved }: { c: Comment; actions: ThreadActions; first: boolean; onRemoved?: () => void }) {
  const [editing, setEditing] = useState(false);
  const mine = isMine(c, actions.me);
  const author = useContext(MentionPeople).find((p) => p.id === c.authorId);
  return (
    <div className="comment-msg">
      <Avatar id={c.authorId} name={c.author} avatar={author?.avatar} size="small" />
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
            initialMentions={c.mentions}
            submitLabel="Save"
            autoFocus
            onCancel={() => setEditing(false)}
            onSubmit={(t, m) => {
              actions.edit(c.id, t, m);
              setEditing(false);
            }}
          />
        ) : (
          <CommentText c={c} />
        )}
      </div>
    </div>
  );
}

/** One thread: its messages, resolve, and a reply box. Used on map pins and in the side panel. */
export function ThreadView({ thread, actions, onClose, compact, autoFocus }: { thread: CommentThread; actions: ThreadActions; onClose?: () => void; compact?: boolean; autoFocus?: boolean }) {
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
      <Composer placeholder="Reply" submitLabel="Reply" autoFocus={autoFocus} onSubmit={(t, m) => actions.reply(root.id, t, m)} />
      {compact && (
        <div className="comment-thread-foot">
          <button className="btn small" onClick={() => actions.resolve(root.id, !root.resolved)}>
            {root.resolved ? "Reopen" : "Resolve"}
          </button>
        </div>
      )}
    </div>
  );
}

/** The box for a new pin's first comment. */
export function NewThread({ onPost, onCancel, me }: { onPost: (text: string, mentions: string[]) => void; onCancel: () => void; me: Commenter }) {
  const mine = useContext(MentionPeople).find((p) => p.id === me.id);
  return (
    <div className="comment-thread">
      <div className="comment-msg">
        <Avatar id={me.id} name={me.name} avatar={mine?.avatar} size="small" />
        <div className="comment-msg-main">
          <Composer placeholder="Add a comment" submitLabel="Post" autoFocus onSubmit={onPost} onCancel={onCancel} />
        </div>
      </div>
    </div>
  );
}
