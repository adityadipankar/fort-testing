import { useContext, useState } from "react";
import { isPin, type Comment, type CommentThread, type RoomDesign } from "@signal/core";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { MentionPeople, ThreadView, timeAgo, useThreads, type CommentActions } from "./Comments";

/**
 * The comments pane, opened from the toolbar's comment tool in place of the
 * properties: every thread on the flowmap, newest activity first; a pin's
 * thread opens on the map.
 */
export function CommentsPanel({
  design,
  actions,
  showThread,
  showResolved,
  setShowResolved,
  onClose,
}: {
  design: RoomDesign;
  actions: CommentActions;
  /** Open a pinned thread on the map. */
  showThread: (id: string) => void;
  showResolved: boolean;
  setShowResolved: (v: boolean) => void;
  onClose: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const people = useContext(MentionPeople);
  const threads = useThreads(design.comments);
  const shown = threads.filter((t) => !t.root.resolved || showResolved || open === t.root.id);
  const resolvedCount = threads.filter((t) => t.root.resolved).length;
  const where = (c: Comment) => {
    if (!isPin(c)) return "flowmap";
    const { areaId } = c.target;
    return areaId ? `map · ${design.areas.find((a) => a.id === areaId)?.name ?? "area"}` : "map";
  };
  const show = (c: Comment) => {
    if (isPin(c)) showThread(c.id);
    else setOpen(open === c.id ? null : c.id);
  };
  const last = (t: CommentThread) => (t.replies.length ? t.replies[t.replies.length - 1]!.createdAt : t.root.createdAt);
  return (
    <aside className="panel right" aria-label="Comments">
      <div className="panel-head">
        <span className="grow">
          Comments {threads.length > 0 && <span className="muted">· {threads.length - resolvedCount} open</span>}
        </span>
        <button type="button" className="icon-btn" title="Close comments" aria-label="Close comments" onClick={onClose}>
          <Icon name="close" size="sm" />
        </button>
      </div>
      <div className="section">
        {resolvedCount > 0 && (
          <label className="check-label muted">
            <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} /> Resolved ({resolvedCount})
          </label>
        )}
        {[...shown]
          .sort((a, b) => last(b).localeCompare(last(a)))
          .map((t) =>
            open === t.root.id ? (
              <ThreadView key={t.root.id} thread={t} actions={actions} compact />
            ) : (
              <button key={t.root.id} className={`comment-item${t.root.resolved ? " resolved" : ""}`} onClick={() => show(t.root)}>
                <Avatar id={t.root.authorId} name={t.root.author} avatar={people.find((p) => p.id === t.root.authorId)?.avatar} size="small" />
                <span className="comment-item-main">
                  <span className="comment-msg-head">
                    <span className="comment-author ellipsis">{t.root.author}</span>
                    <span className="comment-time">{timeAgo(t.root.createdAt)}</span>
                  </span>
                  <span className="comment-item-text">{t.root.text}</span>
                  <span className="comment-item-meta">
                    on {where(t.root)}
                    {t.replies.length ? ` · ${t.replies.length} ${t.replies.length === 1 ? "reply" : "replies"}` : ""}
                    {t.root.resolved ? " · resolved" : ""}
                  </span>
                </span>
              </button>
            ),
          )}
        {threads.length === 0 && (
          <p className="muted comment-empty">
            Click anywhere on the map to leave a comment.
          </p>
        )}
        <NewGeneral placeholder="Comment on the whole flowmap…" onPost={(text) => actions.post({ kind: "canvas", position: { x: 0, y: 0 } }, text)} />
      </div>
    </aside>
  );
}

function NewGeneral({ placeholder, onPost }: { placeholder: string; onPost: (text: string) => void }) {
  const [text, setText] = useState("");
  const add = () => {
    if (!text.trim()) return;
    onPost(text);
    setText("");
  };
  return (
    <div className="row mt-sm">
      <input className="input" placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
      <button className="btn" onClick={add} disabled={!text.trim()}>
        Post
      </button>
    </div>
  );
}
