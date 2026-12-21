import { DOMParser, XMLSerializer, type Element, type Node } from "@xmldom/xmldom";

/**
 * Clean an uploaded SVG (team logos) down to drawing only: shapes, text,
 * gradients, clip paths and simple styles. Removed: scripts, event handlers,
 * foreignObject, animation, links, anything that loads from elsewhere
 * (external href, url(http…), @import), DOCTYPEs and entities. Returns null
 * when nothing usable is left or the file isn't an SVG.
 */
const SVG_NS = "http://www.w3.org/2000/svg";
const XLINK_NS = "http://www.w3.org/1999/xlink";
const ELEMENTS = new Set([
  "svg", "g", "defs", "symbol", "use", "title", "desc", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
  "text", "tspan", "textPath", "linearGradient", "radialGradient", "stop", "clipPath", "mask", "pattern", "style", "filter",
  "feGaussianBlur", "feOffset", "feBlend", "feColorMatrix", "feComposite", "feFlood", "feMerge", "feMergeNode", "feMorphology",
]);
const ATTRS = new Set([
  "id", "class", "style", "viewBox", "preserveAspectRatio", "width", "height", "x", "y", "x1", "x2", "y1", "y2", "cx", "cy", "r", "rx", "ry",
  "d", "points", "transform", "fill", "fill-opacity", "fill-rule", "clip-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap",
  "stroke-linejoin", "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset", "opacity", "color", "display", "visibility",
  "clip-path", "clipPathUnits", "mask", "maskUnits", "maskContentUnits", "filter", "filterUnits", "primitiveUnits", "gradientUnits",
  "gradientTransform", "spreadMethod", "offset", "stop-color", "stop-opacity", "fx", "fy", "fr", "patternUnits", "patternContentUnits",
  "patternTransform", "font-family", "font-size", "font-weight", "font-style", "text-anchor", "dominant-baseline", "letter-spacing",
  "dx", "dy", "in", "in2", "result", "stdDeviation", "mode", "type", "values", "operator", "radius", "flood-color", "flood-opacity",
  "mix-blend-mode", "isolation", "version", "xml:space", "enable-background", "overflow", "vector-effect", "paint-order", "href", "xlink:href",
]);

/** A value that could reach outside the file or run something. */
const unsafeValue = (v: string) => {
  const s = v.replace(/[\s\u0000-\u001f]+/g, "").toLowerCase();
  return /javascript:|vbscript:|data:(?!image\/(png|jpeg|webp);)|expression\(|@import|behavior:|-moz-binding/.test(s) || /url\((?!['"]?#)/.test(s);
};

function clean(el: Element) {
  for (const a of Array.from(el.attributes ?? [])) {
    const name = a.name;
    const keep =
      ATTRS.has(name) || name === "xmlns" || name === "xmlns:xlink"
        ? !((name === "href" || name === "xlink:href") && !a.value.trim().startsWith("#")) && !unsafeValue(a.value)
        : false;
    if (!keep) el.removeAttributeNode(a);
  }
  for (const child of Array.from(el.childNodes ?? []) as Node[]) {
    if (child.nodeType === 1) {
      const c = child as Element;
      if (!ELEMENTS.has(c.localName ?? "") || (c.namespaceURI && c.namespaceURI !== SVG_NS)) el.removeChild(c);
      else if (c.localName === "style" && unsafeValue(c.textContent ?? "")) el.removeChild(c);
      else clean(c);
    } else if (child.nodeType !== 3) el.removeChild(child); // comments, CDATA, processing instructions
  }
}

export function sanitizeSvg(source: string): string | null {
  if (source.length > 1_000_000 || /<!DOCTYPE|<!ENTITY/i.test(source)) return null;
  let doc;
  try {
    doc = new DOMParser({ onError: () => { throw new Error("bad svg"); } }).parseFromString(source.replace(/^\uFEFF/, ""), "image/svg+xml");
  } catch {
    return null;
  }
  const root = doc.documentElement;
  if (!root || root.localName !== "svg" || (root.namespaceURI && root.namespaceURI !== SVG_NS)) return null;
  clean(root);
  if (!root.getAttribute("xmlns")) root.setAttribute("xmlns", SVG_NS);
  if (Array.from(root.attributes).some((a) => a.name === "xlink:href") || /xlink:href/.test(new XMLSerializer().serializeToString(root))) root.setAttribute("xmlns:xlink", XLINK_NS);
  const out = new XMLSerializer().serializeToString(root);
  return /<(path|rect|circle|ellipse|line|polyline|polygon|text|use)\b/.test(out) ? out : null;
}
