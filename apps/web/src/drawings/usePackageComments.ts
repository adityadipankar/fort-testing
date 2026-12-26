import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PackageCommentState } from "@signal/client";
import { commentThreads, deleteComment, editComment, setThreadResolved, type CommentThread, type PackageComment, type PackageCommentInput, type PackageCommentPatch, type SheetSpot } from "@signal/core";
import { ApiError, newId } from "../api";
import type { Commenter, ThreadActions } from "../editor/Comments";
import { toast } from "../ui/Toast";

/** Where a package's comments are kept: the team's page and the client's each have their own way there. */
export interface CommentsBackend {
  list: () => Promise<PackageCommentState>;
  add: (input: PackageCommentInput) => Promise<PackageCommentState>;
  change: (id: string, patch: PackageCommentPatch) => Promise<PackageCommentState>;
  remove: (id: string) => Promise<PackageCommentState>;
}
export interface PackageThread extends CommentThread {
  root: PackageComment;
}

/** Other people's comments show within this long. */
const POLL_MS = 15_000;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * A package's comments. What someone writes shows at once and is saved behind
 * it, one change at a time; other people's are looked for while the page is in
 * view. `backend` must be stable. `onState` hears each answer, which also says
 * when the sheets have changed.
 */
export function usePackageComments(backend: CommentsBackend, me: Commenter, first?: PackageCommentState, onState?: (s: PackageCommentState) => void) {
  const [comments, setComments] = useState<PackageComment[] | null>(first?.comments ?? null);
  /** As the server last had them. */
  const known = useRef<PackageComment[]>(first?.comments ?? []);
  const running = useRef<Promise<void>>(Promise.resolve());
  const waiting = useRef(0);
  /** Goes up with every change here, so an answer from before it isn't shown over it. */
  const changes = useRef(0);
  const heard = useRef(onState);
  heard.current = onState;
  const live = useRef(true);
  useEffect(() => ((live.current = true), () => void (live.current = false)), []);

  const take = useCallback((s: PackageCommentState) => {
    known.current = s.comments;
    if (!live.current) return;
    if (!waiting.current) setComments((was) => (was && same(was, s.comments) ? was : s.comments));
    heard.current?.(s);
  }, []);
  const load = useCallback(async () => {
    const at = changes.current;
    const s = await backend.list();
    if (at === changes.current && !waiting.current) take(s);
  }, [backend, take]);
  useEffect(() => {
    const look = () => void (document.hidden || load().catch(() => undefined));
    if (!first) look();
    const timer = setInterval(look, POLL_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
    // `first` is only what the page came with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const send = useCallback(
    (show: (cs: PackageComment[]) => PackageComment[], save: () => Promise<PackageCommentState>) => {
      changes.current++;
      waiting.current++;
      setComments((cs) => show(cs ?? []));
      running.current = running.current.then(save).then(
        (s) => {
          waiting.current--;
          take(s);
        },
        (e) => {
          waiting.current--;
          if (!live.current) return;
          setComments(known.current);
          // What they wrote isn't lost: the same change can be sent again.
          if (e instanceof ApiError && e.status < 500) toast(e.message);
          else toast("That comment wasn't saved. Check the connection.", { label: "Try again", run: () => send(show, save) });
        },
      );
    },
    [take],
  );

  const { id: meId, name: meName } = me;
  const actions = useMemo(() => {
    const now = () => new Date().toISOString();
    const made = (text: string, mentions: string[] = []) => ({ id: newId("cm"), text: text.trim(), mentions });
    const shown = (c: ReturnType<typeof made>, more: Pick<PackageComment, "parentId" | "spot">): PackageComment => ({ ...c, ...more, target: { kind: "canvas", pinned: true, position: { x: 0, y: 0 } }, author: meName, authorId: meId, createdAt: now(), resolved: false });
    const thread: ThreadActions & { post: (spot: SheetSpot, text: string, mentions?: string[]) => string } = {
      me: { id: meId, name: meName },
      post: (spot, text, mentions) => {
        const c = made(text, mentions);
        send((cs) => [...cs, shown(c, { spot })], () => backend.add({ ...c, spot }));
        return c.id;
      },
      reply: (parentId, text, mentions) => {
        const c = made(text, mentions);
        send((cs) => [...cs, shown(c, { parentId })], () => backend.add({ ...c, parentId }));
      },
      edit: (id, text, mentions = []) => send((cs) => editComment(cs, id, text, now(), mentions), () => backend.change(id, { text: text.trim(), mentions })),
      remove: (id) => send((cs) => deleteComment(cs, id), () => backend.remove(id)),
      resolve: (id, resolved) => send((cs) => setThreadResolved(cs, id, resolved, meName, now()), () => backend.change(id, { resolved })),
    };
    return thread;
  }, [backend, send, meId, meName]);

  const threads = useMemo(() => (comments ? (commentThreads(comments) as PackageThread[]) : null), [comments]);
  return { threads, actions, load };
}
export type PackageComments = ReturnType<typeof usePackageComments>;
