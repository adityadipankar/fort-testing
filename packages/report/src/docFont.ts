/**
 * A team's own typeface on proposals and invoices (Settings › Team fonts ›
 * "Proposals and invoices"). Each uploaded file of the family becomes an
 * @font-face under one fixed name, so the family's own name never has to be
 * quoted into CSS; Merriweather Sans ("Report Sans") stays the fallback for
 * any character the team's font lacks.
 */
export type DocFontFormat = "woff2" | "woff" | "ttf" | "otf";

export interface DocFontFace {
  /** Where the file is read from: a same-origin link or a data: URL. */
  url: string;
  weight: number;
  style: "normal" | "italic";
  format: DocFontFormat;
}

export interface DocFont {
  family: string;
  faces: DocFontFace[];
}

export const DOC_FONT_FAMILY = "Team Document Font";
const CSS_FORMAT: Record<DocFontFormat, string> = { woff2: "woff2", woff: "woff", ttf: "truetype", otf: "opentype" };
const SAFE_URL = /^(data:font\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+|https?:\/\/[^\s"'()\\<>]+|\/[^\s"'()\\<>]*)$/;

/** @font-face rules for the team's font and a body rule that puts it first. Empty when there's no usable face. */
export function docFontCss(font?: DocFont | null): string {
  const faces = (font?.faces ?? []).filter((f) => SAFE_URL.test(f.url) && CSS_FORMAT[f.format]);
  if (!faces.length) return "";
  const rules = faces.map(
    (f) =>
      `@font-face { font-family: "${DOC_FONT_FAMILY}"; src: url("${f.url}") format("${CSS_FORMAT[f.format]}"); font-weight: ${Math.round(f.weight)}; font-style: ${f.style === "italic" ? "italic" : "normal"}; font-display: block; }`,
  );
  return `${rules.join("\n")}\nbody { font-family: "${DOC_FONT_FAMILY}", "Report Sans", "Merriweather Sans", -apple-system, "Helvetica Neue", Arial, sans-serif; }`;
}
