import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderPages } from "../build";
import { CLAUDE_LISTING, PRODUCTS } from "../src/content";
import { LONG_CABLES, MADE_CABLES, QUESTION, REQUEST } from "../src/claude";
import { MAC_DOWNLOAD_PATH, MAC_DOWNLOAD_START, PAGES } from "../src/pages";

const dir = mkdtempSync(join(tmpdir(), "rigg-site-"));
renderPages(dir, { base: "", appUrl: "https://app.rigg.design", origin: "https://rigg.design", indexable: true });
const html = (file: string) => readFileSync(join(dir, `${file}.html`), "utf8");
const paths = new Set(PAGES.map((p) => p.path));

describe("website", () => {
  it("renders every page with a title, description and one h1", () => {
    for (const p of PAGES) {
      const h = html(p.file);
      expect(h.startsWith("<!doctype html>")).toBe(true);
      expect(h).toContain(`<title>${p.title.replace(/&/g, "&amp;").replace(/'/g, "&#x27;")}</title>`);
      expect(h).toContain('name="description"');
      expect(h.match(/<h1[ >]/g)?.length, p.path).toBe(1);
    }
  });

  it("keeps the sheets' addresses free of the homepage's own places", () => {
    const h = html("index");
    const sheets = Array.from(h.matchAll(/class="sheet-body" data-sheet="([^"]+)"/g), (m) => m[1]);
    expect(sheets.length).toBeGreaterThan(3);
    for (const s of sheets) expect(h, `#${s}`).not.toContain(` id="${s}"`);
  });

  it("only links to pages that exist, the app, or email", () => {
    for (const p of PAGES) {
      for (const [, href] of html(p.file).matchAll(/<a[^>]* href="([^"]+)"/g)) {
        if (href!.startsWith("/site-assets/help-shots/")) continue; // a shot at full size; checked in help.test.ts
        if (href!.startsWith("mailto:") || href!.startsWith("https://app.rigg.design")) continue;
        if (href!.startsWith("https://play.google.com/store/apps/details?id=design.rigg.survey")) continue;
        if (href === "https://apps.apple.com/app/id6848754571" || href === CLAUDE_LISTING) continue;
        // The Mac app download redirects to the newest release (scripts/vercel-build.mjs).
        if (href === `https://rigg.design${MAC_DOWNLOAD_PATH}`) continue;
        // Paddle, our reseller: the legal pages link to its buyer terms and order help.
        if (/^https:\/\/(www\.paddle\.com|paddle\.net)(\/|$)/.test(href!)) continue;
        // The legal text is shared with the web app, so it links to the site by full address.
        const path = href!.replace(/^https:\/\/rigg\.design(?=\/)/, "").replace(/[?#].*$/, "") || p.path;
        expect(paths.has(path), `${p.path} links to ${href}`).toBe(true);
      }
    }
  });

  it("has every picture, video and visual its pages show", () => {
    const missing = new Set<string>();
    for (const p of PAGES)
      for (const [, file] of html(p.file).matchAll(/\/site-assets\/([\w./-]+\.(?:webp|png|jpg|svg|mp4|html))/g))
        if (!existsSync(join(__dirname, "../public", file!))) missing.add(`${p.path}: ${file}`);
    expect([...missing]).toEqual([]);
  });

  it("has the big button in the homepage's hero and nowhere else (Aditya, 2026-12-23)", () => {
    const row = html("index").match(/<section class="[^"]*\bhome-hero\b[^"]*">.*?<div class="ctas">(.*?)<\/div>/s)?.[1];
    expect(row?.match(/class="btn /g)?.length).toBe(1);
    for (const p of PAGES) expect(html(p.file).match(/class="[^"]*\bhome-hero\b/g)?.length ?? 0, p.path).toBe(p.path === "/" ? 1 : 0);
    // Any rule that makes a button two steps tall, or as large in type, has to say it is the homepage's.
    const css = readFileSync(join(__dirname, "../src/site.css"), "utf8").replace(/\/\*.*?\*\//gs, "");
    const big = Array.from(css.matchAll(/([^{}]*\.btn\b[^{}]*)\{([^{}]*)\}/g)).filter(([, , body]) => /(?:^|[;\s])(?:min-)?height:\s*var\(--grid-[2-9]\)|--text-h\d-size/.test(body!));
    expect(big.length).toBeGreaterThan(0);
    for (const [, selectors] of big) for (const s of selectors!.split(",").filter((x) => x.includes(".btn"))) expect(s.trim()).toMatch(/^\.home-hero /);
  });

  it("titles each homepage card with the headline of the sheet it opens, without its keyword (Aditya, 2026-12-23)", () => {
    const h = html("index");
    const text = (x: string) => x.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
    const cards = Array.from(h.matchAll(/<a href="[^"]*" data-opens-sheet="([^"]+)"[^>]*>([^<]+)</g), (m) => [m[1]!, text(m[2]!)]);
    expect(cards.length).toBe(6);
    expect(Array.from(h.matchAll(/class="sheet-body" data-sheet="([^"]+)"/g), (m) => m[1]), "the sheets turn in the cards' order").toEqual(cards.map((c) => c[0]));
    for (const [slug, title] of cards) {
      const head = text(h.match(new RegExp(`<h2 id="sheet-${slug}"[^>]*>(.*?)</h2>`, "s"))![1]!);
      const [keyword, headline] = head.split(" / ");
      expect(title, slug).toBe(headline);
      expect(title!.toLowerCase(), slug).not.toContain(keyword!.replace(/ ?:$/, "").toLowerCase());
    }
  });

  it("draws every highlighted row's outline the same way, above the rows beside it (Aditya, 2026-12-23)", () => {
    const dir = join(__dirname, "../public");
    const rows = readdirSync(dir).filter((f) => f.endsWith(".html")).map((f) => [f, readFileSync(join(dir, f), "utf8")] as const).filter(([, h]) => /class="r"[^]*?class="lit"/.test(h));
    expect(rows.map(([f]) => f)).toEqual(["bento-swap.html", "sheet-follows.html", "sheet-line.html", "sheet-options.html", "sheet-priced.html"]);
    const styles = new Set(rows.map(([, h]) => h.match(/^\.lit \{[^}]*\}/m)?.[0]));
    expect(styles.size).toBe(1);
    // On both of the row's dividers, and in front: the next row would cover its foot.
    expect([...styles][0]).toMatch(/z-index: 1; inset: -1px -6px; border: /);
    // A row with a z-index of its own would keep its outline from rising above the next one.
    for (const [f, h] of rows) expect(h.match(/^\.r \{[^}]*\}/m)?.[0], f).not.toMatch(/z-index|overflow|opacity|transform|isolation/);
  });

  it("names products without an icon (Aditya, 2026-12-23)", () => {
    const names = PRODUCTS.map((p) => p.name).join("|");
    // A mark drawn just before the name: a product icon. Ticks in lists, arrows after it, platform logos and app pictures are fine.
    const marked = new RegExp(`(?:</svg>|<img[^>]*\\.svg[^>]*>)(?:\\s|</?(?:span|b|strong|small|i|em|h[1-6]|p|div)\\b[^>]*>)*(?:${names})\\s*<`);
    expect(`<span><svg></svg></span><span><b>${PRODUCTS[0]!.name}</b></span>`).toMatch(marked);
    for (const p of PAGES) {
      const h = html(p.file).replace(/<span class="platforms".*?<\/span>/gs, "");
      expect(h.match(marked)?.[0], p.path).toBeUndefined();
      for (const [, menu] of h.matchAll(/<div class="nav-panel">(.*?)<\/div>/gs)) expect(menu, p.path).not.toMatch(/<svg|<img/);
    }
  });

  it("shows a real answer on the Claude page, without claiming a partnership", () => {
    const h = html("claude").replace(/&#x27;/g, "'");
    expect(LONG_CABLES.every((x) => x.meters > QUESTION.limit)).toBe(true);
    expect(LONG_CABLES.map((x) => x.meters)).toEqual(LONG_CABLES.map((x) => x.meters).sort((a, b) => b - a));
    expect(h.replace(/<!-- -->/g, "")).toContain(`Six of the flowmap's ${QUESTION.cables} cables`);
    expect(LONG_CABLES).toHaveLength(6);
    for (const x of LONG_CABLES) expect(h).toContain(`<td>${x.id}</td>`);
    expect(h).toContain(REQUEST);
    expect(MADE_CABLES).toHaveLength(5);
    for (const x of MADE_CABLES) expect(h).toContain(`<td>${x.id}</td><td>${x.from}</td>`);
    expect(h).toContain("isn't affiliated with Rigg");
    expect(h).not.toMatch(/read-only|only reads|partner(ed|ship)? with (Anthropic|Claude)|official/i);
    expect(html("index")).toMatch(/class="hero-news" href="\/claude"/);
    for (const path of ["/claude", "/help/connect-claude", "/developers"]) expect(html(PAGES.find((p) => p.path === path)!.file), path).toContain(`href="${CLAUDE_LISTING}"`);
  });

  it("ends the planning story with the drawing package (Aditya, 2026-12-25)", () => {
    for (const f of ["features", "products/rigg-flowmap"].map((path) => PAGES.find((p) => p.path === `/${path}`)!.file)) {
      const h = html(f);
      expect(h, f).toContain("Click a room, get its floor plan");
      expect(h, f).toContain("floor-plan-room.mp4");
      expect(h, f).toContain("shot-package-light.webp");
    }
    expect(html("av-design-software")).toContain("The drawing package:");
    expect(readFileSync(join(dir, "llms.txt"), "utf8")).toContain("5. Issue the drawing package");
  });

  it("offers the Mac app on the download page", () => {
    expect(html("download")).toContain(`href="https://rigg.design${MAC_DOWNLOAD_PATH}"`);
    expect(html("index")).toContain('href="/download"');
    expect(html("index")).toContain(`href="${MAC_DOWNLOAD_START}"`);
    expect(html("download")).toContain('id="next-steps"');
  });

  it("keeps the pages Google and Google Play link to", () => {
    for (const f of ["privacy", "terms", "delete-account"]) expect(html(f)).toContain("hey@rigg.design");
    expect(html("delete-account")).toContain("Delete my account");
    expect(html("refunds")).toContain("14 days");
    expect(html("refunds")).toContain("first payment");
    expect(html("refunds")).toContain("prorate");
    expect(html("terms")).toContain("Merchant of Record");
    expect(html("pricing")).toContain('href="/refunds"');
  });

  it("writes robots.txt, sitemap.xml and llms.txt", () => {
    expect(readdirSync(dir)).toEqual(expect.arrayContaining(["robots.txt", "sitemap.xml", "llms.txt"]));
    expect(readFileSync(join(dir, "sitemap.xml"), "utf8")).toContain("<loc>https://rigg.design/features</loc>");
  });

  it("gives every page a unique title, a canonical address and valid structured data", () => {
    const titles = new Set<string>();
    for (const p of PAGES) {
      expect(titles.has(p.title), `duplicate title ${p.title}`).toBe(false);
      titles.add(p.title);
      expect(p.title.length, p.path).toBeLessThanOrEqual(90);
      expect(p.description.length, p.path).toBeGreaterThanOrEqual(50);
      const h = html(p.file);
      expect(h).toContain(`<link rel="canonical" href="https://rigg.design${p.path}"/>`);
      expect(h).toContain('content="index, follow');
      const ld = [...h.matchAll(/<script type="application\/ld\+json">([^<]*)<\/script>/g)];
      expect(ld.length, p.path).toBe(1);
      const data = JSON.parse(ld[0]![1]!) as { "@type": string }[];
      expect(data.map((d) => d["@type"])).toEqual(expect.arrayContaining(["Organization", "WebSite"]));
    }
    const home = JSON.parse(html("index").match(/application\/ld\+json">([^<]*)</)![1]!) as { "@type": string }[];
    expect(home.map((d) => d["@type"])).toEqual(expect.arrayContaining(["SoftwareApplication", "FAQPage"]));
  });

  it("has a landing page for each search we want to rank for, linked from the footer", () => {
    for (const path of ["/av-design-software", "/av-site-survey-app", "/signal-flow-diagram-software", "/av-bill-of-materials-software"]) {
      expect(paths.has(path), path).toBe(true);
      expect(html("index")).toContain(`href="${path}"`);
      expect(html(path.slice(1))).toContain("Quick answer:");
    }
    expect(readFileSync(join(dir, "llms.txt"), "utf8")).toContain("## Quick answers");
  });

  it("points the footer's GDPR mark at our summary, and never claims to be compliant", () => {
    expect(html("privacy")).toContain('id="gdpr"');
    for (const p of PAGES) {
      expect(html(p.file), p.path).toContain('<a class="trust-mark" href="/privacy#gdpr">');
      expect(html(p.file), p.path).not.toMatch(/(?:GDPR|SOC ?2|ISO ?27001)[- ](?:compliant|certified)/i);
      expect(html(p.file), p.path).toMatch(/Payments secured by <img class="paddle-logo" [^>]*alt="Paddle"/);
    }
  });

  it("shows the stores' own badges, both on every page, with the credit lines they ask for", () => {
    for (const p of PAGES) {
      const h = html(p.file);
      for (const alt of ["Download on the App Store", "Get it on Google Play"]) expect(h, p.path).toContain(`alt="${alt}"`);
      expect(h, p.path).toContain("trademarks of Apple Inc.");
      expect(h, p.path).toContain("trademarks of Google LLC");
    }
  });

  it("welcomes AI crawlers and dates the sitemap by content, not by build", () => {
    const robots = readFileSync(join(dir, "robots.txt"), "utf8");
    for (const bot of ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended"]) expect(robots).toContain(`User-agent: ${bot}`);
    expect(robots).not.toContain("Disallow");
    const sitemap = readFileSync(join(dir, "sitemap.xml"), "utf8");
    expect(sitemap.match(/<url>/g)?.length).toBe(PAGES.length);
    expect(sitemap).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
  });

  it("keeps previews out of search engines", () => {
    const preview = mkdtempSync(join(tmpdir(), "rigg-site-preview-"));
    renderPages(preview, { base: "/site", appUrl: "", origin: "https://rigg.design", indexable: false });
    const h = readFileSync(join(preview, "index.html"), "utf8");
    expect(h).toContain('name="robots" content="noindex"');
    expect(h).toContain('href="/site/features"');
  });
});
