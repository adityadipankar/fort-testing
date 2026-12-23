import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { colors } from "@signal/tokens";
import { describe, expect, it } from "vitest";
import { renderPages } from "../build";
import { HERO_LEAD, HERO_LINES } from "../src/content";
import { outline, rounded } from "../src/headline";

/** The homepage headline: "Project infrastructure for AV teams," and the endings that take turns after it. */
const css = readFileSync(new URL("../src/site.css", import.meta.url), "utf8");
const script = readFileSync(new URL("../src/headline.ts", import.meta.url), "utf8");
const home = readFileSync(new URL("../src/home-client.ts", import.meta.url), "utf8");
const out = mkdtempSync(join(tmpdir(), "rigg-headline-"));
renderPages(out, { base: "", appUrl: "https://app.rigg.design", origin: "https://rigg.design", indexable: true });
const h1 = readFileSync(join(out, "index.html"), "utf8").match(/<h1[\s\S]*?<\/h1>/)![0];
const rule = (selector: string) => css.split("\n").find((l) => l.startsWith(`${selector} {`)) ?? "";

describe("the switching headline", () => {
  it("is one full sentence with the first ending in the page itself", () => {
    expect(h1.replace(/<[^>]+>/g, "")).toBe(`${HERO_LEAD} ${HERO_LINES[0]}`);
  });

  it("has endings that all read from X to Y, with a full stop", () => {
    for (const line of HERO_LINES) expect(line).toMatch(/^from (?:(?! to ).)+ to (?:(?! to ).)+\.$/);
  });

  it("never moves what is below it: a hidden copy of every other ending holds its space", () => {
    const held = Array.from(h1.matchAll(/class="hero-line-space" aria-hidden="true" data-from="([^"]+)" data-to="([^"]+)"/g), (m) => `${m[1]} ${m[2]}`);
    expect(held).toEqual(HERO_LINES.slice(1));
    // The copies share one cell with the ending on show, take up room, and are not seen.
    expect(rule(".hero-title-rest")).toBeTruthy();
    expect(css).toContain(".hero-title-rest { display: grid; }");
    expect(rule(".hero-line, .hero-line-space")).toContain("grid-area: 1 / 1");
    expect(rule(".hero-line-space")).toContain("visibility: hidden");
    expect(rule(".hero-line-space::before")).toContain("content: attr(data-from)");
    expect(rule(".hero-line-space::after")).toContain("content: attr(data-to)");
    // The drawing lies over the ending and takes no room; what moves is only how much of it shows.
    expect(rule(".hero-draft")).toContain("position: absolute");
    const moved = Array.from(script.matchAll(/\{ ((?:\w+: [^,}]+(?:, )?)+) \}/g), (m) => m[1]!).filter((k) => /opacity:|strokeDash/.test(k));
    expect(moved.length).toBeGreaterThan(3);
    for (const k of moved) for (const p of k.split(", ")) expect(p).toMatch(/^(opacity|strokeDashoffset): /);
  });

  it("runs its cable in right angles with rounded corners", () => {
    expect(rounded([[0, 0], [0, 18], [72, 18], [72, 0]], 8)).toBe("M0 0 L0 10 Q0 18 8 18 L64 18 Q72 18 72 10 L72 0");
    expect(rounded([[0, 0], [36, 0]], 8)).toBe("M0 0 L36 0");
  });

  it("outlines a word on one row as a box, and on two as one stepped shape", () => {
    expect(outline([{ l: 0, r: 72, t: 0, b: 72 }])).toBe("M0 0 L72 0 L72 72 L0 72 L0 0 Z");
    expect(outline([{ l: 36, r: 72, t: 0, b: 72 }, { l: 0, r: 72, t: 72, b: 144 }])).toBe("M36 0 L72 0 L72 72 L72 72 L72 144 L0 144 L0 72 L36 72 L36 0 Z");
  });

  it("keeps the teal words easy to read on their highlight", () => {
    const [ink, fill] = [colors("light")["site-teal"], colors("light")["site-teal-faint"]].map((hex) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex!.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    });
    expect((fill! + 0.05) / (ink! + 0.05)).toBeGreaterThanOrEqual(4.5);
    expect(rule(".hero-draft .draft-fill")).toContain("var(--site-teal-faint)");
  });

  it("is drawn once and stays still under reduced motion, and otherwise starts only after the splash", () => {
    expect(script).toMatch(/if \(still\) finished\(\);/);
    expect(script).toMatch(/held = \(\) => [^;]*reduce\.matches;/);
    expect(home).toContain('beginHeadline = startHeadline(matchMedia("(prefers-reduced-motion: reduce)").matches);');
    expect(home.match(/beginHeadline\?\.\(\)/g)).toHaveLength(1);
    expect(home).toMatch(/stage\.replaceChildren\(\);\s+beginHeadline\?\.\(\);/);
  });

  it("has its cable without JavaScript too", () => {
    expect(css).toContain("@media (scripting: none)");
    expect(h1).toContain('<span class="hero-end">');
  });

  it("can be paused, and is not announced as it changes", () => {
    expect(readFileSync(join(out, "index.html"), "utf8")).toContain('aria-label="Pause the changing headline"');
    expect(script).toContain('rest.setAttribute("aria-hidden", "true")');
    expect(h1 + script).not.toContain("aria-live");
  });

  it("leaves room for the next section below the hero, a whole number of steps tall", () => {
    expect(css).toContain("round(down, 100svh - var(--grid-1) * 13, var(--grid-1))");
    expect(rule(".products-band")).toContain("padding-top: var(--grid-1);");
  });
});
