import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BRANDS, brandLogoCoverage, findBrand, nameTile, productBrand, suggestBrands } from "../src";

const LOGOS = join(__dirname, "../../../apps/web/public/brand-logos");
const p = (brand: string, name = "") => ({ brand, name });

describe("brand logo library", () => {
  it("has a logo file for every brand and a brand for every file", () => {
    const files = readdirSync(LOGOS).filter((f) => f.endsWith(".svg"));
    expect(files.sort()).toEqual(BRANDS.map((b) => `${b.id}.svg`).sort());
    expect(existsSync(join(LOGOS, "SOURCES.md"))).toBe(true);
  });

  it("says where every logo came from", () => {
    const sources = readFileSync(join(LOGOS, "SOURCES.md"), "utf8");
    expect(BRANDS.filter((b) => !sources.includes(`| ${b.id}.svg |`)).map((b) => b.id)).toEqual([]);
  });

  it("holds plain drawings only: no scripts, links out or embedded pages", () => {
    for (const b of BRANDS) {
      const svg = readFileSync(join(LOGOS, `${b.id}.svg`), "utf8");
      expect(svg, b.id).toMatch(/<svg[^>]*viewBox=/);
      expect(svg, b.id).not.toMatch(/<script|<foreignObject|<image|<!ENTITY|\son\w+=|href="(?!#)|url\((?!["']?#)/i);
      expect(svg.length, b.id).toBeLessThan(40_000);
    }
  });

  it("gives each name to one brand only", () => {
    const names = BRANDS.flatMap((b) => [b.name, ...(b.aka ?? [])].map((n) => n.toLowerCase().replace(/[^a-z0-9]/g, "")));
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });
});

describe("matching a product to its brand", () => {
  it("ignores case, punctuation, accents and company forms", () => {
    for (const s of ["Shure", "SHURE", " shure® ", "Shure Inc.", "Shure Incorporated"]) expect(findBrand(s)?.id, s).toBe("shure");
    expect(findBrand("Samsung Electronics America, Inc.")?.id).toBe("samsung");
    expect(findBrand("Audio Technica")?.id).toBe("audio-technica");
  });

  it("knows the other names a company sells under", () => {
    expect(findBrand("Middle Atlantic Products")?.id).toBe("middle-atlantic");
    expect(findBrand("UniFi")?.id).toBe("ubiquiti");
    expect(findBrand("Dell Technologies")?.id).toBe("dell");
  });

  it("shows nothing rather than another company's logo", () => {
    expect(findBrand("")).toBeUndefined();
    expect(findBrand("Acme")).toBeUndefined();
    expect(findBrand("Inc")).toBeUndefined();
    expect(findBrand("Samsungs")).toBeUndefined();
    expect(findBrand("HPE")?.id).not.toBe("hp");
    expect(findBrand("Bose Professional")).toBeUndefined();
  });

  it("reads the brand from the start of the name only when the brand is blank", () => {
    expect(productBrand(p("", "Shure MXA920 ceiling mic"))?.id).toBe("shure");
    expect(productBrand(p("", "Audio-Technica ES945"))?.id).toBe("audio-technica");
    expect(productBrand(p("Acme", "Shure adapter"))).toBeUndefined();
    expect(productBrand(p("", "Wall plate for Shure"))).toBeUndefined();
    // Everyday words need the brand field.
    expect(productBrand(p("", "Zoom room controller"))).toBeUndefined();
    expect(productBrand(p("Zoom"))?.id).toBe("zoom");
  });

  it("counts the brands of an imported list", () => {
    expect(brandLogoCoverage([p("Shure"), p("SHURE Inc"), p("Samsung"), p("Acme"), p("ACME"), p("", "Cable")])).toEqual({ matched: 2, missing: ["Acme"] });
  });
});

describe("name tiles", () => {
  it("shows two letters of a brand we have no logo for", () => {
    expect(nameTile(" acme AV")).toBe("AC");
  });
});

describe("brand suggestions", () => {
  it("offers names starting with the text first, then the rest that contain it", () => {
    const s = suggestBrands("s", [], 200);
    expect(s).toContain("Shure");
    expect(s.indexOf("Shure")).toBeLessThan(s.indexOf("Bose"));
    expect(suggestBrands("shur")).toEqual(["Shure"]);
    expect(suggestBrands("zzz")).toEqual([]);
  });

  it("puts the team's own brands first, once each and spelled their way", () => {
    const s = suggestBrands("", ["Zeta AV", "SHURE", "Shure", ""], 200);
    expect(s.slice(0, 2)).toEqual(["SHURE", "Zeta AV"]);
    expect(s).not.toContain("Shure");
    expect(suggestBrands("", [], 3)).toHaveLength(3);
  });
});
