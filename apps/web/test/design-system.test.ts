import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { tokensCss } from "@signal/tokens";
import { describe, expect, it } from "vitest";

/**
 * Guards the design system: every colour, font size, weight, radius, spacing
 * value and shadow in the web app must come from @signal/tokens. Brand logo
 * tiles (ui/Logo.tsx) are the one exception: those colours are each
 * manufacturer's own.
 */
const SRC = join(__dirname, "../src");
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : [join(dir, d.name)]));
const rel = (f: string) => relative(SRC, f);

const RAW_COLOUR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;

describe("styles.css uses tokens only", () => {
  const css = readFileSync(join(SRC, "styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const decls = [...css.matchAll(/([a-z-]+)\s*:\s*([^;{}]+);/g)].map((m) => ({ prop: m[1]!, value: m[2]!.trim() }));

  it("has no raw colours", () => {
    expect(decls.filter((d) => RAW_COLOUR.test(d.value)).map((d) => `${d.prop}: ${d.value}`)).toEqual([]);
  });

  it("takes type, radius, spacing and shadows from tokens", () => {
    const scaled = /^(font-size|font-weight|line-height|font-family|letter-spacing|border-radius|border-[a-z-]*radius|gap|row-gap|column-gap|padding(-[a-z]+)?|margin(-[a-z]+)?|box-shadow)$/;
    // Allowed bare values: 0, auto, 1 (line-height), and the 1-3px hairlines and outline offsets.
    const bad = decls.filter((d) => {
      if (!scaled.test(d.prop)) return false;
      const rest = d.value.replace(/var\(--[\w-]+\)/g, "");
      if (d.prop === "font-weight") return !/^var\(--weight-/.test(d.value) && d.value !== "inherit";
      if (d.prop === "box-shadow") return !/var\(--/.test(d.value) && d.value !== "none";
      return /\b(?![0-3]px\b)\d+(\.\d+)?px\b/.test(rest) || /\d+(\.\d+)?(em|rem)\b/.test(rest);
    });
    expect(bad.map((d) => `${d.prop}: ${d.value}`)).toEqual([]);
  });

  it("spaces components with the spacing roles only (inset, gap, indent)", () => {
    // Padding, margin and gap may use the role tokens, the size tokens (for
    // aligning with an icon or row) and 0/auto. Raw --space-N steps are for
    // sizes only, so every component pads and gaps by the same rules.
    const spacing = /^(gap|row-gap|column-gap|padding(-[a-z]+)?|margin(-[a-z]+)?)$/;
    const bad = decls.filter((d) => spacing.test(d.prop) && /var\(--space-/.test(d.value));
    expect(bad.map((d) => `${d.prop}: ${d.value}`)).toEqual([]);
  });

  it("gives every text button a fill (Aditya, 2026-12-26)", () => {
    const plain = [...css.matchAll(/([^{}]*\.btn(?![\w-])[^{}]*)\{([^}]*)\}/g)].filter((m) => /background(-color)?\s*:\s*(transparent|none)/.test(m[2]!));
    expect(plain.map((m) => m[1]!.trim())).toEqual([]);
    expect(files(SRC).filter((f) => f.endsWith(".tsx") && /["'`]btn[^"'`]*\bghost\b/.test(readFileSync(f, "utf8"))).map(rel)).toEqual([]);
  });

  it("only uses custom properties that the tokens define", () => {
    // Tokens, plus layout variables this stylesheet declares itself (as the repo-wide on-ramp guard allows).
    const defined = new Set([...tokensCss().matchAll(/--([\w-]+):/g), ...css.matchAll(/(?:^|[;{\s])--([\w-]+)\s*:/g)].map((m) => m[1]));
    const used = new Set([...css.matchAll(/var\(--([\w-]+)\)/g)].map((m) => m[1]));
    expect([...used].filter((v) => !defined.has(v))).toEqual([]);
  });
});

describe("components use tokens only", () => {
  const tsx = files(SRC).filter((f) => f.endsWith(".tsx"));

  it("have no raw colours (brand logos excepted)", () => {
    const bad = tsx
      .filter((f) => rel(f) !== join("ui", "Logo.tsx"))
      .flatMap((f) => readFileSync(f, "utf8").split("\n").map((line, i) => ({ f, line, i })))
      .filter(({ line }) => RAW_COLOUR.test(line))
      .map(({ f, i, line }) => `${rel(f)}:${i + 1} ${line.trim()}`);
    expect(bad).toEqual([]);
  });

  it("don't set type, colour, spacing or radius in inline styles", () => {
    const keys = /\b(fontSize|fontWeight|fontFamily|lineHeight|letterSpacing|color|background|backgroundColor|border|borderColor|borderRadius|boxShadow|gap|padding|margin|marginTop|marginBottom|marginLeft|marginRight|paddingTop|paddingBottom|opacity)\s*:/;
    const bad = tsx
      .filter((f) => rel(f) !== join("ui", "Logo.tsx"))
      .flatMap((f) => [...readFileSync(f, "utf8").matchAll(/style=\{\{([^}]*)\}\}/g)].map((m) => ({ f, style: m[1]! })))
      .filter(({ style }) => keys.test(style))
      .map(({ f, style }) => `${rel(f)}: ${style.trim()}`);
    expect(bad).toEqual([]);
  });
});
