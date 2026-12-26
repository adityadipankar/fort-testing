import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { sheetOfSpot, type SheetSpot } from "@signal/core";
import { colors, fontWeight, gap, inset, radius, size, textStyle } from "@signal/tokens";
import { initials, MentionPeople, NewThread, ThreadView, timeAgo } from "../editor/Comments";
import { Avatar } from "../ui/Avatar";
import { COMMENT_CURSOR } from "../ui/commentCursor";
import { Icon } from "../ui/Icon";
import type { PageLike } from "../ui/PageView";
import { Popover, type Anchor } from "../ui/Popover";
import type { PackageComments, PackageThread } from "./usePackageComments";

/*
 * Comments on a package's sheets, as on a flowmap: a pin where someone clicked,
 * its thread beside it, and every thread in the list. The pins are put in the
 * preview's own window, so they move with the sheets, and marked `data-keep` so
 * that drawing the sheets again leaves them. The team's page and the client's
 * are both made of this.
 */

/** A sheet as the comments know it. */
export type CommentSheet = Pick<PageLike, "blockId" | "label"> & { number: string; title: string; waiting?: boolean };

// The sheets are paper, light in either theme, so what lies on them is too.
const C = colors("light");
const PIN = size["control-md"];
/** Keeps its size on the screen, however large the sheets are shown. */
const px = (n: number) => `calc(${n}px * var(--ui-zoom,1))`;
export const COMMENTS_CSS =
  `.cm-pin{position:absolute;z-index:3;display:grid;place-items:center;box-sizing:border-box;width:${px(PIN)};height:${px(PIN)};margin:0;padding:0;transform:translateY(-100%);transform-origin:0 100%;border:${px(2)} solid ${C["bg-surface-raised"]};border-radius:${px(radius.full)} ${px(radius.full)} ${px(radius.full)} 0;background:${C["bg-action-primary"]};color:${C["text-on-primary"]};font-family:inherit;font-size:${px(textStyle.label.size)};line-height:1;font-weight:${fontWeight.semibold};box-shadow:0 0 0 ${px(1)} ${C["border-default"]};cursor:default;}` +
  `.cm-pin.on,.cm-pin:focus-visible{outline:${px(2)} solid ${C["border-focus"]};}.cm-pin.done{background:${C["bg-surface-subtle"]};color:${C["icon-success"]};}` +
  `.cm-pin b{position:absolute;left:calc(100% + ${px(gap.xs)});top:50%;transform:translateY(-50%);padding:${px(inset.xs / 2)} ${px(inset.xs)};border-radius:${px(radius.full)};background:${C["bg-surface-raised"]};color:${C["text-secondary"]};font-weight:${fontWeight.medium};box-shadow:0 0 0 ${px(1)} ${C["border-default"]};}` +
  // The pins step aside for the other tools.
  `body:is(.noting,.dimming,.drawing) .cm-pin{pointer-events:none;}.commenting,.commenting *{cursor:${COMMENT_CURSOR} !important;}.commenting .cm-pin{cursor:default !important;}`;

type Open = { kind: "new"; spot: SheetSpot; at: Anchor } | { kind: "thread"; id: string; at: Anchor };

export function useSheetComments({ store, sheets, pxW, shown, commenting }: { store: PackageComments; sheets: readonly CommentSheet[]; /** A sheet's width at full size, in pixels. */ pxW: number; /** Off while the sheets are worked on otherwise, or an older version is shown. */ shown: boolean; /** The Comment tool is in hand: a click leaves a comment. */ commenting: boolean }) {
  const { threads, actions } = store;
  const [open, setOpen] = useState<Open | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const heard = useRef<Document | null>(null);
  const close = useCallback(() => setOpen(null), []);
  useEffect(() => {
    if (!shown) setOpen(null);
  }, [shown]);

  const pages = () => [...(frame.current?.contentDocument?.querySelectorAll<HTMLElement>(".page") ?? [])];
  /** A page on the screen, in the preview's own window. Browsers differ on whether its zoom is counted in, so go by the page's width. */
  const boxOf = (page: HTMLElement) => {
    const r = page.getBoundingClientRect();
    const k = r.width ? (pxW * (Number(page.ownerDocument.documentElement.style.zoom) || 1)) / r.width : 1;
    return { left: r.left * k, top: r.top * k, width: r.width * k, height: r.height * k };
  };
  /** Beside a pin, so that it stays in sight. */
  const beside = (spot: Pick<SheetSpot, "x" | "y">, page: HTMLElement): Anchor => {
    const [f, b] = [frame.current!.getBoundingClientRect(), boxOf(page)];
    return { x: f.left + b.left + spot.x * b.width + PIN + gap.sm, y: f.top + b.top + spot.y * b.height - PIN };
  };
  const visible = (t: PackageThread) => !t.root.resolved || showResolved || (open?.kind === "thread" && open.id === t.root.id);

  const act = useRef({ place: (_: MouseEvent, _page: HTMLElement) => {}, pick: (_: string) => {}, commenting });
  act.current = {
    commenting: commenting && shown,
    place: (e, page) => {
      const i = pages().indexOf(page);
      const s = sheets[i];
      if (!s || s.waiting) return;
      const b = boxOf(page);
      const share = (v: number) => +Math.min(1, Math.max(0, v)).toFixed(5);
      const spot: SheetSpot = { part: s.blockId, page: sheets.slice(0, i).filter((x) => x.blockId === s.blockId && !x.waiting).length, x: share((e.clientX - b.left) / b.width), y: share((e.clientY - b.top) / b.height), number: s.number, title: s.title };
      setOpen({ kind: "new", spot, at: beside(spot, page) });
    },
    pick: (id) => {
      const spot = threads?.find((t) => t.root.id === id)?.root.spot;
      const page = spot && pages()[sheetOfSpot(sheets, spot)];
      if (page) setOpen({ kind: "thread", id, at: beside(spot, page) });
    },
  };
  /** From the list or an email: bring its sheet and pin into view and open it. False when its sheet is gone. */
  const showThread = (id: string): boolean => {
    const spot = threads?.find((t) => t.root.id === id)?.root.spot;
    const page = spot && pages()[sheetOfSpot(sheets, spot)];
    const win = frame.current?.contentWindow;
    if (!page || !win) return false;
    const b = boxOf(page);
    const y = b.top + spot.y * b.height;
    if (y < PIN * 2 || y > frame.current!.clientHeight * 0.7) win.scrollBy({ top: y - frame.current!.clientHeight / 3, behavior: "instant" });
    act.current.pick(id);
    return true;
  };

  const mark = useRef(() => {});
  mark.current = () => {
    const d = frame.current?.contentDocument;
    if (!d) return;
    d.body.classList.toggle("commenting", commenting && shown);
    const all = pages();
    const pins = !shown
      ? []
      : [
          ...(threads ?? []).filter(visible).flatMap((t) => (t.root.spot ? [{ id: t.root.id, spot: t.root.spot, text: t.root.resolved ? "✓" : initials(t.root.author), replies: t.replies.length, done: t.root.resolved, on: open?.kind === "thread" && open.id === t.root.id, label: `Comment by ${t.root.author}` }] : [])),
          ...(open?.kind === "new" ? [{ id: "new", spot: open.spot, text: "+", replies: 0, done: false, on: true, label: "New comment" }] : []),
        ];
    const had = new Map([...d.querySelectorAll<HTMLElement>(".cm-pin")].map((el) => [el.dataset.pin!, el]));
    for (const p of pins) {
      const page = all[sheetOfSpot(sheets, p.spot)];
      if (!page) continue;
      let el = had.get(p.id);
      had.delete(p.id);
      if (!el) {
        el = Object.assign(d.createElement("button"), { type: "button" });
        el.dataset.keep = "1";
        el.dataset.pin = p.id;
      }
      const cls = `cm-pin${p.done ? " done" : ""}${p.on ? " on" : ""}`;
      if (el.className !== cls) el.className = cls;
      // At the paper's edges the pin stays on it.
      el.style.left = `min(${p.spot.x * 100}%, 100% - ${px(PIN)})`;
      el.style.top = `max(${p.spot.y * 100}%, ${px(PIN)})`;
      el.setAttribute("aria-label", p.label);
      const inner = `${p.text}|${p.replies}`;
      if (el.dataset.says !== inner) {
        el.dataset.says = inner;
        el.replaceChildren(p.text);
        if (p.replies) el.append(Object.assign(d.createElement("b"), { textContent: String(p.replies) }));
      }
      if (el.parentElement !== page) page.append(el);
    }
    for (const el of had.values()) el.remove();
  };
  useEffect(() => mark.current());

  const onDraw = useCallback((el: HTMLIFrameElement) => {
    const d = el.contentDocument;
    if (d && heard.current !== d) {
      frame.current = el;
      heard.current = d;
      const pinOf = (e: Event) => (e.target as Element | null)?.closest?.<HTMLElement>(".cm-pin");
      const pageOf = (e: Event) => (e.target as Element | null)?.closest?.<HTMLElement>(".page");
      // Ahead of the other tools: with this one in hand, or on a pin, nothing else hears the pointer.
      for (const kind of ["pointerdown", "pointermove", "pointerup", "mousedown", "dblclick"] as const)
        d.addEventListener(kind, (e) => (act.current.commenting || pinOf(e)) && e.stopImmediatePropagation(), true);
      d.addEventListener(
        "click",
        (e) => {
          const [pin, page] = [pinOf(e), pageOf(e)];
          if (!pin && !act.current.commenting) return;
          e.stopImmediatePropagation();
          e.preventDefault();
          if (pin) act.current.pick(pin.dataset.pin!);
          else if (page) act.current.place(e, page);
        },
        true,
      );
      // Enter on a pin opens it, and is not a key for the sheet.
      d.addEventListener("keydown", (e) => pinOf(e) && (e.key === "Enter" || e.key === " ") && e.stopImmediatePropagation(), true);
    }
    mark.current();
  }, []);

  const thread = open?.kind === "thread" ? threads?.find((t) => t.root.id === open.id) : undefined;
  const popup: ReactNode = !open ? null : open.kind === "new" ? (
    <Popover anchor={open.at} onClose={close} width="md">
      <NewThread
        me={actions.me}
        onCancel={close}
        onPost={(text, mentions) => setOpen({ kind: "thread", id: actions.post(open.spot, text, mentions), at: open.at })}
      />
    </Popover>
  ) : thread ? (
    <Popover anchor={open.at} onClose={close} width="md">
      <ThreadView thread={thread} actions={actions} onClose={close} autoFocus />
    </Popover>
  ) : null;
  return { onDraw, popup, showThread, showResolved, setShowResolved, openId: open?.kind === "thread" ? open.id : null };
}

/** Opens the thread an address points at (?comment=), once the sheets are drawn. `otherwise` hears of one whose sheet is gone. */
export function useLinkedComment(id: string | null, ready: boolean, store: PackageComments, showThread: (id: string) => boolean, otherwise: (id: string) => void) {
  const done = useRef<string | null>(null);
  const run = useRef({ showThread, otherwise });
  run.current = { showThread, otherwise };
  const root = useMemo(() => {
    const t = id ? store.threads?.find((x) => x.root.id === id || x.replies.some((r) => r.id === id)) : undefined;
    return t?.root.id ?? null;
  }, [id, store.threads]);
  useEffect(() => {
    if (!ready || !root || done.current === id) return;
    // Marked done only once it opens: drawing again before then clears this timer and starts another.
    const t = setTimeout(() => {
      done.current = id;
      if (!run.current.showThread(root)) run.current.otherwise(root);
    }, 300);
    return () => clearTimeout(t);
  }, [id, ready, root]);
}

/** Every thread on the package, newest activity first. One whose sheet is gone opens in the list. */
export function SheetCommentsPanel({ store, sheets, comments, unfolded, onUnfold, onClose }: { store: PackageComments; sheets: readonly CommentSheet[]; comments: ReturnType<typeof useSheetComments>; /** The thread open in the list itself. */ unfolded: string | null; onUnfold: (id: string | null) => void; onClose?: () => void }) {
  const people = useContext(MentionPeople);
  const { threads, actions } = store;
  const { showResolved, setShowResolved, showThread } = comments;
  const resolved = threads?.filter((t) => t.root.resolved).length ?? 0;
  const last = (t: PackageThread) => t.replies[t.replies.length - 1]?.createdAt ?? t.root.createdAt;
  const list = (threads ?? []).filter((t) => !t.root.resolved || showResolved || unfolded === t.root.id).sort((a, b) => last(b).localeCompare(last(a)));
  const where = ({ spot }: PackageThread["root"]) => {
    if (!spot) return "";
    const s = sheets[sheetOfSpot(sheets, spot)];
    return s ? `${s.number} · ${s.title}` : `${[spot.number, spot.title].filter(Boolean).join(" · ")} (sheet removed)`;
  };
  return (
    <>
      <div className="panel-head">
        <span className="grow">
          Comments {!!threads?.length && <span className="muted">· {threads.length - resolved} open</span>}
        </span>
        {onClose && (
          <button type="button" className="icon-btn" title="Close comments" aria-label="Close comments" onClick={onClose}>
            <Icon name="close" size="sm" />
          </button>
        )}
      </div>
      <div className="section">
        {resolved > 0 && (
          <label className="check-label muted">
            <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} /> Resolved ({resolved})
          </label>
        )}
        <div className="sheet-threads">
          {list.map((t) =>
            unfolded === t.root.id ? (
              <div key={t.root.id}>
                <p className="comment-item-meta">{where(t.root)}</p>
                <ThreadView thread={t} actions={actions} compact />
              </div>
            ) : (
              <button key={t.root.id} type="button" className={`comment-item${t.root.resolved ? " resolved" : ""}${comments.openId === t.root.id ? " on" : ""}`} onClick={() => onUnfold(showThread(t.root.id) ? null : t.root.id)}>
                <Avatar id={t.root.authorId} name={t.root.author} avatar={people.find((p) => p.id === t.root.authorId)?.avatar} size="small" />
                <span className="comment-item-main">
                  <span className="comment-msg-head">
                    <span className="comment-author ellipsis">{t.root.author}</span>
                    <span className="comment-time">{timeAgo(t.root.createdAt)}</span>
                  </span>
                  <span className="comment-item-text">{t.root.text}</span>
                  <span className="comment-item-meta">
                    {where(t.root)}
                    {t.replies.length ? ` · ${t.replies.length} ${t.replies.length === 1 ? "reply" : "replies"}` : ""}
                    {t.root.resolved ? " · resolved" : ""}
                  </span>
                </span>
              </button>
            ),
          )}
        </div>
        {!threads ? <p className="muted comment-empty">Loading…</p> : !threads.length && <p className="muted comment-empty">Pick the comment tool, then click anywhere on a sheet.</p>}
      </div>
    </>
  );
}
