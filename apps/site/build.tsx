/**
 * Builds the public website (rigg.design) as plain static HTML: every page is
 * rendered from React once, at build time, so visitors and crawlers get the
 * full text with no JavaScript.
 *
 *   tsx apps/site/build.tsx                 → apps/site/dist (local preview)
 *   tsx apps/site/build.tsx --vercel <dir>  → used by scripts/vercel-build.mjs:
 *       <dir>/_site/*.html      the site for the marketing host (rigg.design)
 *       <dir>/site/*.html       a preview copy at /site on every other host (noindex)
 *       <dir>/site-assets/      CSS fonts, screenshots and images, shared by both
 *     and <dir>/../site-pages.json, the page paths vercel-build.mjs routes.
 */
import { tokensCss } from "@signal/tokens";
import { buildSync } from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { DESCRIPTION, FAQ, FEATURE_GROUPS, SITE_NAME, SITE_UPDATED, STEPS } from "./src/content";
import { SOLUTIONS } from "./src/solutions-content";
import { CONTACT } from "./src/legal";
import { ASSETS, Document, PAGES, type SiteConfig } from "./src/pages";

const here = dirname(fileURLToPath(import.meta.url));
export const SITE_ORIGIN = "https://rigg.design";
export const APP_URL = "https://app.rigg.design";

/** The site's CSS: design tokens first, then the site's own rules. */
export function siteCss(): string {
  return tokensCss() + readFileSync(join(here, "src/site.css"), "utf8");
}

/** Page scripts (calculators, download page) and analytics, bundled and minified to inline in their pages. */
export function siteScripts(): Record<string, string> {
  const bundle = (entry: string) =>
    buildSync({ entryPoints: [join(here, entry)], bundle: true, minify: true, format: "iife", target: "es2019", write: false, logLevel: "silent" })
      // Safe to inline: nothing in the bundle may close the <script> element early.
      .outputFiles[0]!.text.replace(/<\/(script)/gi, "<\\/$1");
  return { tools: bundle("src/tools/client.ts"), download: bundle("src/download-client.ts"), home: bundle("src/home-client.ts"), help: bundle("src/help-client.ts"), grid: bundle("src/grid-client.ts"), analytics: bundle("src/analytics-client.ts") };
}

/** GA / Clarity ids for the production site, from the build's environment (see scripts/vercel-build.mjs). */
function analyticsIds(): SiteConfig["analytics"] {
  const gaId = process.env.SITE_GA_ID?.trim() || undefined;
  const clarityId = process.env.SITE_CLARITY_ID?.trim() || undefined;
  return gaId || clarityId ? { gaId, clarityId } : undefined;
}

/** Renders every page into `dir` as <file>.html, plus robots.txt, sitemap.xml and llms.txt. */
export function renderPages(dir: string, c: SiteConfig): void {
  mkdirSync(dir, { recursive: true });
  const css = siteCss();
  const scripts = siteScripts();
  for (const page of PAGES) {
    const html = "<!doctype html>" + renderToStaticMarkup(<Document page={page} c={c} css={css} scripts={scripts} />);
    writeFileSync(join(dir, `${page.file}.html`), html);
  }
  writeFileSync(join(dir, "robots.txt"), robotsTxt(c));
  writeFileSync(join(dir, "sitemap.xml"), sitemapXml(c));
  writeFileSync(join(dir, "llms.txt"), llmsTxt(c));
  writeFileSync(join(dir, "security.txt"), securityTxt(c));
}

/** RFC 9116: where to report a security problem. Expires a year after the build, so a stale file never lingers. */
export function securityTxt(c: SiteConfig, now = new Date()): string {
  const expires = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
  return [`Contact: mailto:${CONTACT}`, `Expires: ${expires.toISOString()}`, "Preferred-Languages: en", `Policy: ${c.origin}/privacy#security`, `Canonical: ${c.origin}/.well-known/security.txt`, ""].join("\n");
}

/**
 * Crawlers welcome, AI assistants included: being quoted in ChatGPT, Claude,
 * Perplexity and Google's AI answers is how many buyers will find RiggStudio.
 * Named here so a later blanket rule can't shut them out by accident.
 */
export const AI_CRAWLERS = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Google-Extended", "Applebot-Extended", "CCBot"];

function robotsTxt(c: SiteConfig): string {
  if (!c.indexable) return "User-agent: *\nDisallow: /\n";
  return [
    "User-agent: *",
    "Allow: /",
    "",
    ...AI_CRAWLERS.map((b) => `User-agent: ${b}`),
    "Allow: /",
    "",
    `Sitemap: ${c.origin}/sitemap.xml`,
    "",
  ].join("\n");
}

/** Every public page, with the date its content last changed (not the build date, which would say every page changed on every deploy). */
function sitemapXml(c: SiteConfig): string {
  const urls = PAGES.map((p) => `  <url><loc>${c.origin}${p.path}</loc><lastmod>${p.updated ?? SITE_UPDATED}</lastmod></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

/** A plain-text summary for AI assistants and answer engines (llmstxt.org). */
function llmsTxt(c: SiteConfig): string {
  const lines = [
    `# ${SITE_NAME}`,
    "",
    `> ${DESCRIPTION}`,
    "",
    "## How it works",
    ...STEPS.map((s) => `${Number(s.n)}. ${s.title}: ${s.text}`),
    "",
    ...FEATURE_GROUPS.flatMap((g) => [`## ${g.title}`, ...g.features.map((f) => (f.guide ? `- [${f.name}](${c.origin}/help/${f.guide})` : `- ${f.name}`)), ""]),
    "## FAQ",
    ...FAQ.flatMap((f) => [`### ${f.q}`, f.a, ""]),
    "## Quick answers",
    ...SOLUTIONS.flatMap((x) => [`### ${x.name}`, x.quick, `More: ${c.origin}${x.path}`, ""]),
    "## Pages",
    ...PAGES.map((p) => `- [${p.title}](${c.origin}${p.path}): ${p.description}`),
    "",
    `Contact: ${CONTACT}`,
    "",
  ];
  return lines.join("\n");
}

/** Fonts and pictures into the shared assets folder. */
export function copyAssets(dir: string): void {
  mkdirSync(dir, { recursive: true });
  cpSync(join(here, "public"), dir, { recursive: true });
  const geist = dirname(createRequire(join(here, "package.json")).resolve("@fontsource-variable/geist/package.json"));
  for (const f of ["geist-latin-wght-normal.woff2", "geist-latin-ext-wght-normal.woff2"]) cpSync(join(geist, "files", f), join(dir, f));
}

const args = process.argv.slice(2);
if (args[0] === "--vercel") {
  const staticDir = args[1]!;
  renderPages(join(staticDir, "_site"), { base: "", appUrl: APP_URL, origin: SITE_ORIGIN, indexable: true, analytics: analyticsIds() });
  renderPages(join(staticDir, "site"), { base: "/site", appUrl: "", origin: SITE_ORIGIN, indexable: false });
  copyAssets(join(staticDir, ASSETS.slice(1)));
  writeFileSync(join(staticDir, "..", "site-pages.json"), JSON.stringify(PAGES.map((p) => ({ path: p.path, file: p.file }))));
  console.log(`Built the website: ${PAGES.length} pages`);
} else if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = args[0] ?? join(here, "dist");
  rmSync(out, { recursive: true, force: true });
  renderPages(out, { base: "", appUrl: APP_URL, origin: SITE_ORIGIN, indexable: true });
  copyAssets(join(out, ASSETS.slice(1)));
  console.log(`Built the website into ${out}`);
}
