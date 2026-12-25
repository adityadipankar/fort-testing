import { DESK_CSS } from "@signal/report";
import { palette, print, size } from "@signal/tokens";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { HEAD_ROOM } from "./EditorHeader";
import { Icon } from "./Icon";

/*
 * The two halves of a page document's editor (proposals, drawing packages):
 * the list of thumbnails, where a part is dragged to move it, and the pages as
 * they print.
 */

/** One drawn page, whatever the document. */
export interface PageLike {
  /** The part it belongs to; null for the cover and pages added around the parts. */
  blockId: string | null;
  kind: string;
  /** Short name for the page list. */
  label: string;
  /** Its own number, when it isn't its place in the document. */
  number?: string;
  /** The page's element. */
  html: string;
}

/** What's picked in the page list: the cover, a part, or nothing (document settings). */
export type Selection = { kind: "cover" } | { kind: "block"; id: string } | null;

export const PX_PER_MM = 96 / 25.4;
const THUMB_W = 132;
/** Page thumbnails grow and shrink with the Pages pane. */
export const thumbWidth = (paneW: number) => THUMB_W + paneW - size["sidebar-w"];

// ── Page list ────────────────────────────────────────────────────────────

export interface PageGroup {
  blockId: string | null;
  kind: PageLike["kind"];
  /** 0-based index of its first page. */
  start: number;
  pages: PageLike[];
}

/** Consecutive pages of one part go together: dragging any of them moves the part. */
export function groupPages(pages: PageLike[]): PageGroup[] {
  const out: PageGroup[] = [];
  pages.forEach((p, i) => {
    const last = out[out.length - 1];
    if (last && p.blockId && last.blockId === p.blockId) last.pages.push(p);
    else out.push({ blockId: p.blockId, kind: p.kind, start: i, pages: [p] });
  });
  return out;
}

export function PageList({
  groups,
  head,
  pxW,
  pxH,
  thumbW,
  sel,
  canEdit,
  onPick,
  warn,
  warning,
  onMove,
  onMenu,
  onOpen,
}: {
  groups: PageGroup[];
  head: string;
  pxW: number;
  pxH: number;
  thumbW: number;
  sel: Selection;
  canEdit: boolean;
  onPick: (s: Selection, page?: number) => void;
  /** Parts to flag in the list, and what is wrong with them. */
  warn?: Set<string>;
  warning?: string;
  onMove: (id: string, beforeId: string | null) => void;
  onMenu: (id: string, at: { x: number; y: number }) => void;
  /** Double-click: open what the page is drawn from. */
  onOpen?: (id: string) => void;
}) {
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string | null; after: boolean } | null>(null);
  const blockGroups = groups.filter((g) => g.blockId);
  const over = (e: DragEvent, g: PageGroup) => {
    if (!drag || !g.blockId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const r = e.currentTarget.getBoundingClientRect();
    setDrop({ id: g.blockId, after: e.clientY > r.top + r.height / 2 });
  };
  const dropped = (e: DragEvent) => {
    e.preventDefault();
    if (drag && drop?.id) {
      // "After" a part means before the next part.
      const i = blockGroups.findIndex((g) => g.blockId === drop.id);
      const before = drop.after ? (blockGroups.slice(i + 1).find((g) => g.blockId !== drop.id)?.blockId ?? null) : drop.id;
      if (before !== drag) onMove(drag, before);
    }
    setDrag(null);
    setDrop(null);
  };
  return (
    <div className="pp-list" onDragOver={(e) => drag && e.preventDefault()} onDrop={dropped}>
      {groups.map((g, gi) => {
        const on = g.kind === "cover" ? sel?.kind === "cover" : !!g.blockId && sel?.kind === "block" && sel.id === g.blockId;
        const target = drop && drop.id === g.blockId && drag !== g.blockId ? (drop.after ? " drop-after" : " drop-before") : "";
        return (
          <div
            key={`${g.blockId ?? g.kind}-${gi}`}
            className={`pp-group${on ? " on" : ""}${drag && drag === g.blockId ? " dragging" : ""}${target}${g.kind === "blank" ? " blank" : ""}`}
            draggable={canEdit && !!g.blockId}
            onDragStart={(e) => {
              if (!g.blockId) return;
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", g.blockId);
              setDrag(g.blockId);
            }}
            onDragEnd={() => (setDrag(null), setDrop(null))}
            onDragOver={(e) => over(e, g)}
            onDoubleClick={() => g.blockId && onOpen?.(g.blockId)}
            onContextMenu={(e) => {
              if (!g.blockId) return;
              e.preventDefault();
              onPick({ kind: "block", id: g.blockId });
              onMenu(g.blockId, { x: e.clientX, y: e.clientY });
            }}
          >
            {g.pages.map((p, pi) => (
              <button
                key={pi}
                type="button"
                className="pp-thumb-btn"
                title={g.blockId && canEdit ? `${p.label}. Drag to move, right-click for more.` : p.label}
                onClick={() => onPick(g.kind === "cover" ? { kind: "cover" } : g.blockId ? { kind: "block", id: g.blockId } : null, g.start + pi)}
              >
                <Thumb head={head} html={p.html} pxW={pxW} pxH={pxH} width={thumbW} />
                <span className="pp-thumb-label">
                  <span className="mono">{p.number ?? g.start + pi + 1}</span>
                  <span className="ellipsis">{g.kind === "blank" ? "Blank" : p.label}</span>
                  {g.blockId && warn?.has(g.blockId) && (
                    <span className="pp-thumb-warn" title={warning}>
                      <Icon name="alert" size="sm" />
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** One page, drawn small. Unchanged pages keep their frame, so only edited pages redraw. */
export function Thumb({ head, html, pxW, pxH, width }: { head: string; html: string; pxW: number; pxH: number; width: number }) {
  const scale = width / pxW;
  const src = useMemo(() => `<!DOCTYPE html><html><head>${head}</head><body>${html}</body></html>`, [head, html]);
  return (
    <span className="pp-thumb" style={{ width, height: Math.round(pxH * scale) }}>
      <iframe srcDoc={src} title="" tabIndex={-1} aria-hidden="true" loading="lazy" style={{ width: pxW, height: pxH, transform: `scale(${scale})` }} />
    </span>
  );
}

// ── Preview ──────────────────────────────────────────────────────────────

export interface PreviewHandle {
  scrollTo(page: number): void;
  /** The window the pages are drawn in, to put something right on one of them. */
  frame(): HTMLIFrameElement | null;
}

/** Make `was` the same as `now`, touching only what differs: a picture that stays is not loaded again. What is marked `data-keep` isn't of the pages, and is left alone: a note being typed. */
function redraw(was: Element, now: Element) {
  if (was.isEqualNode(now)) return;
  for (const { name } of [...was.attributes]) if (!now.hasAttribute(name)) was.removeAttribute(name);
  for (const { name, value } of [...now.attributes]) if (was.getAttribute(name) !== value) was.setAttribute(name, value);
  const [old, next] = [[...was.childNodes].filter((n) => !(n as HTMLElement).dataset?.keep), [...now.childNodes]];
  next.forEach((n, i) => {
    const o = old[i];
    if (!o) was.append(n);
    else if (o instanceof (was.ownerDocument.defaultView ?? window).Element && n.nodeType === Node.ELEMENT_NODE && o.nodeName === n.nodeName) redraw(o, n as Element);
    else if (!o.isEqualNode(n)) o.replaceWith(n);
  });
  for (const o of old.slice(next.length)) o.remove();
}

/** The pages as they print, on a desk, fitted to the width. Edits redraw in place, keeping the scroll. */
export const Preview = function Preview({
  ref,
  head,
  pages,
  pxW,
  sel,
  onPick,
  onOpen,
  headRoom,
  css = "",
  onDraw,
}: {
  ref: React.Ref<PreviewHandle>;
  head: string;
  pages: PageLike[];
  pxW: number;
  sel: Selection;
  onPick: (blockId: string | null, kind: PageLike["kind"]) => void;
  /** Double-click: open what the page is drawn from. */
  onOpen?: (blockId: string) => void;
  /** Start the pages below the header's controls, which float over them when there is no settings pane. */
  headRoom: boolean;
  /** Styles for the screen only. */
  css?: string;
  /** After the pages have been drawn, with their window. Must be stable (useCallback). */
  onDraw?: (frame: HTMLIFrameElement) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [width, setWidth] = useState(0);
  const picked = useRef(onPick);
  picked.current = onPick;
  const opened = useRef(onOpen);
  opened.current = onOpen;
  const desk = `${DESK_CSS}.page{cursor:default;}.page.sel{outline:${print.rule * 2}pt solid ${palette.print.ink};}${css}`;

  useEffect(() => {
    const el = frame.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const d = frame.current?.contentDocument;
    if (!ready || !d) return;
    d.head.innerHTML = `${head}<style>${desk}</style>`;
  }, [head, ready, desk]);
  useEffect(() => {
    const d = frame.current?.contentDocument;
    if (!ready || !d) return;
    const next = d.body.cloneNode() as HTMLElement;
    next.innerHTML = pages.map((p) => p.html).join("");
    redraw(d.body, next);
  }, [pages, ready]);
  useEffect(() => {
    const d = frame.current?.contentDocument;
    if (!ready || !d) return;
    const id = sel?.kind === "block" ? sel.id : null;
    d.querySelectorAll(".page").forEach((el, i) => el.classList.toggle("sel", sel?.kind === "cover" ? i === 0 : !!id && (el as HTMLElement).dataset.block === id));
  }, [sel, pages, ready]);
  useEffect(() => {
    if (ready && frame.current) onDraw?.(frame.current);
  }, [pages, ready, onDraw]);
  useEffect(() => {
    const d = frame.current?.contentDocument;
    if (!ready || !d || !width) return;
    // Fit the page to the width, leaving a margin either side; never bigger than life size.
    const zoom = Math.min(1, (width - 64) / pxW);
    d.documentElement.style.zoom = String(zoom);
    // What the app says on a page keeps its size on the screen, however small the page is shown.
    d.documentElement.style.setProperty("--ui-zoom", String(1 / zoom));
    d.body.style.paddingTop = headRoom ? `${HEAD_ROOM / zoom}px` : "";
  }, [width, pxW, ready, headRoom]);
  useEffect(() => {
    const h: PreviewHandle = {
      scrollTo(page) {
        const d = frame.current?.contentDocument;
        d?.querySelectorAll(".page")[page]?.scrollIntoView({ block: "start", behavior: "smooth" });
      },
      frame: () => frame.current,
    };
    if (typeof ref === "function") ref(h);
    else if (ref) (ref as React.RefObject<PreviewHandle | null>).current = h;
  }, [ref]);

  return (
    <iframe
      ref={frame}
      className="pp-preview"
      title="Preview"
      srcDoc="<!DOCTYPE html><html><head></head><body></body></html>"
      onLoad={() => {
        const d = frame.current?.contentDocument;
        d?.addEventListener("click", (e) => {
          const page = (e.target as HTMLElement).closest(".page") as HTMLElement | null;
          if (!page) return;
          const i = [...d.querySelectorAll(".page")].indexOf(page);
          picked.current(page.dataset.block ?? null, i === 0 ? "cover" : page.dataset.block ? "text" : "blank");
        });
        d?.addEventListener("dblclick", (e) => {
          const id = ((e.target as HTMLElement).closest(".page") as HTMLElement | null)?.dataset.block;
          if (!id || !opened.current) return;
          d.getSelection()?.removeAllRanges();
          opened.current(id);
        });
        setReady(true);
      }}
    />
  );
};
