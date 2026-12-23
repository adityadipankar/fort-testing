import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { TOUR_IDS } from "@signal/core";
import { describe, expect, it } from "vitest";
import { placeBeside } from "../src/tour/place";
import { TOURS } from "../src/tour/steps";

const SRC = join(__dirname, "../src");
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : [join(dir, d.name)]));
const source = files(SRC)
  .filter((f) => f.endsWith(".tsx"))
  .map((f) => readFileSync(f, "utf8"))
  .join("\n");

describe("guided tours", () => {
  it("has a tour for every screen, opened from that screen's ? menu", () => {
    for (const id of TOUR_IDS) {
      expect(TOURS[id].length, id).toBeGreaterThan(1);
      expect(source, id).toContain(`tour="${id}"`);
    }
  });

  it("points every step at something that is still on a page", () => {
    // Names made up from data: the dashboard's nav and the BOM's sections.
    const computed = new Set(["nav-projects", "nav-templates", "nav-library", "bom-extras", "bom-sheet", "bom-linked"]);
    expect(source).toContain("data-tour={`nav-${v.view}`}");
    expect(source).toContain("data-tour={`bom-${row.g.id}`}");
    expect(source).toContain('headTour="bom-sheet"');
    expect(source).toContain('headTour="bom-linked"');
    const missing = Object.values(TOURS)
      .flat()
      .flatMap((s) => s.target)
      .filter((t) => !computed.has(t) && !source.includes(`data-tour="${t}"`));
    expect(missing).toEqual([]);
  });

  it("keeps each step to a glance", () => {
    for (const s of Object.values(TOURS).flat()) {
      expect(s.title.length, s.title).toBeLessThanOrEqual(40);
      expect(s.body.length, s.title).toBeLessThanOrEqual(130);
    }
  });
});

describe("placing a tour popup", () => {
  const view = { width: 1440, height: 900 };
  const pop = { width: 360, height: 360 };

  it("goes on the side asked for, with its arrow at the control", () => {
    const p = placeBeside({ left: 700, top: 800, width: 100, height: 60 }, pop, view, "top");
    expect(p.side).toBe("top");
    expect(p.top + pop.height).toBeLessThan(800);
    expect(p.left + p.arrow).toBe(750);
  });

  it("goes elsewhere when there's no room there, and stays on screen", () => {
    const p = placeBeside({ left: 1300, top: 20, width: 100, height: 30 }, pop, view, "right");
    expect(p.side).toBe("left");
    const q = placeBeside({ left: 1380, top: 10, width: 50, height: 28 }, pop, view, "bottom");
    expect(q.left + pop.width).toBeLessThanOrEqual(view.width);
    expect(q.left + q.arrow).toBeGreaterThan(1380);
    expect(q.left + q.arrow).toBeLessThan(1430);
  });

  it("sits inside a canvas that fills the screen", () => {
    const p = placeBeside({ left: 300, top: 48, width: 840, height: 852 }, pop, view, "left");
    expect(p.side).toBe("inside");
    expect(p.left).toBeGreaterThan(300);
  });
});
