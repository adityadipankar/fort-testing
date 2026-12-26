import { DESK_CSS } from "@signal/report";
import { inset, palette, print, size } from "@signal/tokens";
import { Fragment, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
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
  /** What it is listed under, and its name there. */
  heading?: { id: string; name: string };
  short?: string;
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
  onMoveHeading,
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
  /** Everything under the heading one part is under goes ahead of the heading another is under, or to the end. */
  onMoveHeading?: (id: string, beforeId: string | null) => void;
  onMenu: (id: string, at: { x: number; y: number }) => void;
  /** Double-click: open what the page is drawn from. */
  onOpen?: (id: string) => void;
}) {
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string | null; after: boolean } | null>(null);
  const blockGroups = groups.filter((g) => g.blockId);
  const headingOf = (g: PageGroup | undefined) => g?.pages[0]?.heading;
  /** The headings, each with its parts. */
  const under = groups.reduce<{ id: string; name: string; parts: PageGroup[] }[]>((out, g) => {
    const h = headingOf(g);
    if (h && out.at(-1)?.id === h.id) out.at(-1)!.parts.push(g);
    else if (h) out.push({ ...h, parts: [g] });
    return out;
  }, []);
  const [lifted, setLifted] = useState<string | null>(null);
  const [onto, setOnto] = useState<{ id: string; after: boolean } | null>(null);
  const movable = canEdit && !!onMoveHeading && under.length > 1;
  const at = (id: string | undefined) => under.findIndex((h) => h.id === id);
  /** A heading dragged onto another takes its place. */
  const overHeading = (e: DragEvent, id: string | undefined) => {
    if (!lifted || !id) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setOnto(id === lifted ? null : { id, after: at(id) > at(lifted) });
  };
  const done = () => (setDrag(null), setDrop(null), setLifted(null), setOnto(null));
  const over = (e: DragEvent, g: PageGroup) => {
    if (lifted) return overHeading(e, headingOf(g)?.id);
    if (!drag || !g.blockId) return;
    // A part stays under its heading.
    if (headingOf(g)?.id !== headingOf(groups.find((x) => x.blockId === drag))?.id) return setDrop(null);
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
    if (lifted && onto) {
      const to = under[at(onto.id) + (onto.after ? 1 : 0)];
      onMoveHeading?.(under[at(lifted)]!.parts[0]!.blockId!, to?.parts[0]!.blockId ?? null);
    }
    done();
  };
  return (
    <div className="pp-list" onDragOver={(e) => (drag || lifted) && e.preventDefault()} onDrop={dropped}>
      {groups.map((g, gi) => {
        const on = g.kind === "cover" ? sel?.kind === "cover" : !!g.blockId && sel?.kind === "block" && sel.id === g.blockId;
        const heading = under.find((h) => h.parts[0] === g);
        const lastOf = onto?.after && under[at(onto.id)]?.parts.at(-1) === g;
        const target = lastOf ? " drop-after" : drop && drop.id === g.blockId && drag !== g.blockId ? (drop.after ? " drop-after" : " drop-before") : "";
        return (
          <Fragment key={`${g.blockId ?? g.kind}-${gi}`}>
            {heading && (
              <div
                className={`pp-heading${lifted === heading.id ? " dragging" : ""}${onto && !onto.after && onto.id === heading.id ? " drop-before" : ""}`}
                role="heading"
                aria-level={3}
                title={movable ? `${heading.name}. Drag to move all its sheets.` : heading.name}
                draggable={movable}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", heading.name);
                  setLifted(heading.id);
                }}
                onDragEnd={done}
                onDragOver={(e) => overHeading(e, heading.id)}
              >
                <span className="ellipsis">{heading.name}</span>
              </div>
            )}
            <div
              className={`pp-group${on ? " on" : ""}${(drag && drag === g.blockId) || (lifted && headingOf(g)?.id === lifted) ? " dragging" : ""}${target}${g.kind === "blank" ? " blank" : ""}`}
              draggable={canEdit && !!g.blockId}
              onDragStart={(e) => {
                if (!g.blockId) return;
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", g.blockId);
                setDrag(g.blockId);
              }}
              onDragEnd={done}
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
                    <span className="ellipsis">{g.kind === "blank" ? "Blank" : (p.short ?? p.label)}</span>
                    {g.blockId && warn?.has(g.blockId) && (
                      <span className="pp-thumb-warn" title={warning}>
                        <Icon name="alert" size="sm" />
                      </span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </Fragment>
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

/** Clear space around the pages, in screen pixels. */
const DESK_MARGIN = 32;
/** Above and below a page that is worked on: a toolbar floats there, as far from the page as from the window. */
const WHOLE_MARGIN = size["dock-btn"] + 2 * inset.xs + 2 * inset.lg;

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
  fills,
  whole,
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
  /** Pages fill the width on a wide screen too, larger than life. */
  fills?: boolean;
  /** The part whose page is worked on: all of it stays in view, in the middle, whatever the window's size (Aditya, 2026-12-26). */
  whole?: { partId: string; pxH: number };
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  /** The window's height the pages were last placed for, and what was kept in its middle: `at` is how far down that page. It counts until they scroll. */
  const placedFor = useRef(0);
  const kept = useRef<{ page: string; at: number; scroll: number } | null>(null);
  const picked = useRef(onPick);
  picked.current = onPick;
  const opened = useRef(onOpen);
  opened.current = onOpen;
  const desk = `${DESK_CSS}.page{cursor:default;}.page.sel{outline:${print.rule * 2}pt solid ${palette.print.ink};}${css}`;

  useEffect(() => {
    const el = frame.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ width: el.clientWidth, height: el.clientHeight }));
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
    const root = d.documentElement;
    /** Where a page is on the screen. Browsers differ on whether the zoom is counted in, so go by its width. */
    const placeOf = (page: Element) => {
      const r = page.getBoundingClientRect();
      const k = r.width ? (pxW * (Number(root.style.zoom) || 1)) / r.width : 1;
      return { top: r.top * k, height: r.height * k };
    };
    // What is in the middle stays there when the pages change size.
    const middle = (placedFor.current || height) / 2;
    const all = [...d.querySelectorAll<HTMLElement>(".page")];
    const off = (page: Element) => {
      const { top, height: h } = placeOf(page);
      return Math.max(0, top - middle, middle - top - h);
    };
    const scrolled = () => d.defaultView?.scrollY ?? 0;
    const still = kept.current && Math.abs(kept.current.scroll - scrolled()) < 2 ? kept.current : null;
    const held = (whole && all.find((p) => p.dataset.block === whole.partId)) || (still && all.find((p) => (p.dataset.block ?? "") === still.page)) || (placedFor.current ? [...all].sort((a, b) => off(a) - off(b))[0] : undefined);
    const was = held && placeOf(held);
    const at = !was ? 0 : still && (held.dataset.block ?? "") === still.page ? still.at : (middle - was.top) / was.height;
    // Fit the page to the width, leaving a margin either side.
    const wide = Math.min(fills ? Infinity : 1, (width - 2 * DESK_MARGIN) / pxW);
    const zoom = Math.max(0.05, whole ? Math.min(wide, (height - 2 * WHOLE_MARGIN) / whole.pxH) : wide);
    const same = root.style.zoom === String(zoom);
    root.style.zoom = String(zoom);
    // What the app says on a page keeps its size on the screen, however small the page is shown.
    root.style.setProperty("--ui-zoom", String(1 / zoom));
    d.body.style.paddingTop = headRoom ? `${HEAD_ROOM / zoom}px` : "";
    // So that the last page can be brought to the middle too.
    d.body.style.paddingBottom = whole ? `${height / 2 / zoom}px` : "";
    placedFor.current = height;
    if (!held || !was || (same && !whole)) return;
    // Twice, as a scrolled pixel isn't one on the screen in every browser.
    for (let i = 0; i < 2; i++) {
      const now = placeOf(held);
      const top = whole ? (height - now.height) / 2 : height / 2 - at * now.height;
      if (Math.abs(now.top - top) > 1) d.defaultView?.scrollBy({ top: now.top - top, behavior: "instant" });
    }
    kept.current = { page: held.dataset.block ?? "", at: whole ? 0.5 : at, scroll: scrolled() };
    // What lies over the pages goes along.
    d.defaultView?.dispatchEvent(new Event("resize"));
  }, [width, height, pxW, ready, headRoom, fills, whole?.partId, whole?.pxH]);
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
          // A row of the sheet index leads to its sheet (Aditya, 2026-12-26), unless a tool is being used on it.
          const row = (e.target as HTMLElement).closest<HTMLElement>("[data-to]");
          if (row) e.preventDefault();
          const to = row && !d.body.matches(".drawing, .dimming") ? d.getElementById(row.dataset.to!) : null;
          to?.scrollIntoView({ block: "start", behavior: "smooth" });
          const page = to ?? ((e.target as HTMLElement).closest(".page") as HTMLElement | null);
          if (!page) return;
          const i = [...d.querySelectorAll(".page")].indexOf(page);
          picked.current(page.dataset.block ?? null, i === 0 ? "cover" : page.dataset.block ? "text" : "blank");
          // The list beside the pages shows it too, once it is marked there.
          if (to) requestAnimationFrame(() => document.querySelector(".pp-group.on")?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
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
