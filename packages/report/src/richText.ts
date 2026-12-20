import type { RichNode } from "@signal/core";
import { esc } from "./svg";

/**
 * Rich text (the editor's ProseMirror JSON) to HTML for the PDF, and its
 * splitting into page-sized pieces. Only known node and mark types are drawn,
 * every string is escaped and links must be http(s) or mailto, so stored text
 * can't inject markup.
 */

export interface RichOptions {
  /** Signed links for uploaded images, by storage key. */
  images?: Record<string, string>;
}

const safeHref = (v: unknown) => (typeof v === "string" && /^(https?:|mailto:)/i.test(v.trim()) ? v.trim() : null);
const ALIGN = new Set(["left", "center", "right", "justify"]);
const alignStyle = (n: RichNode) => {
  const a = n.attrs?.textAlign;
  return typeof a === "string" && ALIGN.has(a) && a !== "left" ? ` style="text-align:${a}"` : "";
};

function marks(text: string, n: RichNode): string {
  let out = esc(text).replace(/\n/g, "<br>");
  for (const m of n.marks ?? []) {
    if (m.type === "bold") out = `<strong>${out}</strong>`;
    else if (m.type === "italic") out = `<em>${out}</em>`;
    else if (m.type === "underline") out = `<u>${out}</u>`;
    else if (m.type === "strike") out = `<s>${out}</s>`;
    else if (m.type === "code") out = `<code>${out}</code>`;
    else if (m.type === "link") {
      const href = safeHref(m.attrs?.href);
      if (href) out = `<a href="${esc(href)}">${out}</a>`;
    }
  }
  return out;
}

/** One node (and its children) as HTML. */
export function richHtml(n: RichNode, opts: RichOptions = {}): string {
  const inner = () => (n.content ?? []).map((c) => richHtml(c, opts)).join("");
  switch (n.type) {
    case "doc":
      return inner();
    case "text":
      return marks(n.text ?? "", n);
    case "hardBreak":
      return "<br>";
    case "paragraph":
      return `<p${alignStyle(n)}>${inner() || "&nbsp;"}</p>`;
    case "heading": {
      const level = Math.min(3, Math.max(1, Number(n.attrs?.level) || 2));
      return `<h${level + 1}${alignStyle(n)}>${inner()}</h${level + 1}>`;
    }
    case "bulletList":
      return `<ul>${inner()}</ul>`;
    case "orderedList":
      return `<ol>${inner()}</ol>`;
    case "listItem":
      return `<li>${inner()}</li>`;
    case "blockquote":
      return `<blockquote>${inner()}</blockquote>`;
    case "horizontalRule":
      return `<hr>`;
    case "image": {
      const key = typeof n.attrs?.key === "string" ? n.attrs.key : "";
      const src = (key && opts.images?.[key]) || safeHref(n.attrs?.src);
      if (!src) return "";
      const alt = typeof n.attrs?.alt === "string" ? n.attrs.alt : "";
      return `<figure><img src="${esc(src)}" alt="${esc(alt)}"></figure>`;
    }
    default:
      return "";
  }
}

/**
 * Rough height in mm of a top-level node, for splitting text across pages.
 * `width` is the column width in mm; type is the body size (about 2.2mm per
 * character, 4.4mm per line).
 */
export function richHeight(n: RichNode, width: number): number {
  const CHAR = 1.75;
  const LINE = 4.4;
  const chars = Math.max(10, Math.floor(width / CHAR));
  const textOf = (x: RichNode): string => (x.type === "text" ? (x.text ?? "") : (x.content ?? []).map(textOf).join(""));
  const lines = (s: string, perLine = chars) => Math.max(1, Math.ceil(s.length / perLine));
  switch (n.type) {
    case "heading": {
      const level = Number(n.attrs?.level) || 2;
      const per = level === 1 ? chars / 2.4 : level === 2 ? chars / 1.6 : chars;
      return lines(textOf(n), per) * (level === 1 ? 10 : 6.5) + 5;
    }
    case "bulletList":
    case "orderedList":
      return (n.content ?? []).reduce((h, li) => h + lines(textOf(li), chars - 4) * LINE + 1, 2);
    case "blockquote":
      return lines(textOf(n), chars - 6) * LINE + 6;
    case "horizontalRule":
      return 8;
    case "image":
      return Math.min(90, width * 0.6) + 4;
    default:
      return lines(textOf(n)) * LINE + 2.5;
  }
}

/** Split a list node into single-item lists, so a long list can run onto the next page. */
function splittable(n: RichNode): RichNode[] {
  if ((n.type === "bulletList" || n.type === "orderedList") && (n.content?.length ?? 0) > 1) {
    const start = Number(n.attrs?.start) || 1;
    return (n.content ?? []).map((li, i) => ({ type: n.type, attrs: n.type === "orderedList" ? { start: start + i } : undefined, content: [li], joined: i > 0 }) as RichNode);
  }
  return [n];
}

/** The top-level nodes of a rich text doc, in pages of at most `first` then `rest` mm. */
export function paginateRich(doc: RichNode, width: number, first: number, rest: number): RichNode[][] {
  const nodes = (doc.content ?? []).flatMap(splittable);
  const pages: RichNode[][] = [];
  let cur: RichNode[] = [];
  let used = 0;
  for (const n of nodes) {
    const h = richHeight(n, width);
    const room = pages.length === 0 ? first : rest;
    if (cur.length && used + h > room) {
      pages.push(cur);
      cur = [];
      used = 0;
    }
    cur.push(n);
    used += h;
  }
  if (cur.length || !pages.length) pages.push(cur);
  return pages;
}

/** HTML of a page's worth of nodes; single-item lists split by paginateRich are joined back up. */
export function richPageHtml(nodes: RichNode[], opts: RichOptions = {}): string {
  const out: string[] = [];
  for (const n of nodes) {
    const joined = (n as RichNode & { joined?: boolean }).joined;
    const html = richHtml(n, opts);
    const prev = out[out.length - 1];
    const tag = n.type === "bulletList" ? "ul" : n.type === "orderedList" ? "ol" : "";
    if (joined && tag && prev?.endsWith(`</${tag}>`)) out[out.length - 1] = prev.slice(0, -`</${tag}>`.length) + html.replace(/^<(ul|ol)[^>]*>/, "");
    else out.push(html);
  }
  return out.join("");
}
