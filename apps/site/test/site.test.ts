import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderPages } from "../build";
import { MAC_DOWNLOAD_PATH, PAGES } from "../src/pages";

const dir = mkdtempSync(join(tmpdir(), "rigg-site-"));
renderPages(dir, { base: "", appUrl: "https://app.rigg.design", origin: "https://rigg.design", indexable: true });
const html = (file: string) => readFileSync(join(dir, `${file}.html`), "utf8");
const paths = new Set(PAGES.map((p) => p.path));

describe("website", () => {
  it("renders every page with a title, description and one h1", () => {
    for (const p of PAGES) {
      const h = html(p.file);
      expect(h.startsWith("<!doctype html>")).toBe(true);
      expect(h).toContain(`<title>${p.title.replace(/&/g, "&amp;")}</title>`);
      expect(h).toContain('name="description"');
      expect(h.match(/<h1[ >]/g)?.length, p.path).toBe(1);
    }
  });

  it("only links to pages that exist, the app, or email", () => {
    for (const p of PAGES) {
      for (const [, href] of html(p.file).matchAll(/<a[^>]* href="([^"]+)"/g)) {
        if (href!.startsWith("mailto:") || href!.startsWith("https://app.rigg.design")) continue;
        // The Mac app download redirects to the newest release (scripts/vercel-build.mjs).
        if (href === `https://rigg.design${MAC_DOWNLOAD_PATH}`) continue;
        // Paddle, our reseller: the legal pages link to its buyer terms and order help.
        if (/^https:\/\/(www\.paddle\.com|paddle\.net)(\/|$)/.test(href!)) continue;
        // The legal text is shared with the web app, so it links to the site by full address.
        const path = href!.replace(/^https:\/\/rigg\.design(?=\/)/, "").replace(/#.*$/, "") || p.path;
        expect(paths.has(path), `${p.path} links to ${href}`).toBe(true);
      }
    }
  });

  it("offers the Mac app on the download page", () => {
    expect(html("download")).toContain(`href="https://rigg.design${MAC_DOWNLOAD_PATH}"`);
    expect(html("index")).toContain('href="/download"');
  });

  it("keeps the pages Google and Google Play link to", () => {
    for (const f of ["privacy", "terms", "delete-account"]) expect(html(f)).toContain("hey@rigg.design");
    expect(html("delete-account")).toContain("Delete my account");
    expect(html("refunds")).toContain("14 days");
    expect(html("terms")).toContain("Merchant of Record");
    expect(html("pricing")).toContain('href="/refunds"');
  });

  it("writes robots.txt, sitemap.xml and llms.txt", () => {
    expect(readdirSync(dir)).toEqual(expect.arrayContaining(["robots.txt", "sitemap.xml", "llms.txt"]));
    expect(readFileSync(join(dir, "sitemap.xml"), "utf8")).toContain("<loc>https://rigg.design/features</loc>");
  });

  it("keeps previews out of search engines", () => {
    const preview = mkdtempSync(join(tmpdir(), "rigg-site-preview-"));
    renderPages(preview, { base: "/site", appUrl: "", origin: "https://rigg.design", indexable: false });
    const h = readFileSync(join(preview, "index.html"), "utf8");
    expect(h).toContain('name="robots" content="noindex"');
    expect(h).toContain('href="/site/features"');
  });
});
