import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderPages } from "../build";
import { awgArea, displaySize, speakerLayout, voltageDrop } from "../src/tools/calc";
import { DISPLAY, DROP, fromRecord, SPEAKERS } from "../src/tools/views";

describe("display size", () => {
  it("follows the 200x rule (the 4-6-8 rule at 2/3/4%)", () => {
    const r = displaySize({ farthest: 6, task: "presentation", aspect: "16:9" })!;
    expect(r.height).toBeCloseTo(1, 6); // 6 / (200 * 3%)
    expect(r.diagonalIn).toBeCloseTo(80.3, 1);
    expect(r.panel).toBe(85);
    expect(displaySize({ farthest: 8, task: "detail", aspect: "16:9" })!.height).toBeCloseTo(2, 6);
    expect(displaySize({ farthest: 8, task: "passive", aspect: "16:9" })!.height).toBeCloseTo(1, 6);
  });
  it("says when no flat panel is big enough, and rejects bad input", () => {
    expect(displaySize({ farthest: 30, task: "detail", aspect: "16:9" })!.panel).toBeNull();
    expect(displaySize({ farthest: 0, task: "detail", aspect: "16:9" })).toBeNull();
  });
});

describe("speaker spacing", () => {
  const base = { length: 10, width: 8, ceiling: 3, ear: 1.2, angle: 90, layout: "minimum" as const, sensitivity: 88, tap: 7.5 };
  it("spaces a square grid by coverage pattern", () => {
    const r = speakerLayout(base)!;
    expect(r.radius).toBeCloseTo(1.8, 6);
    expect(r.spacing).toBeCloseTo(1.8 * Math.SQRT2, 6);
    expect([r.cols, r.rows, r.count]).toEqual([4, 4, 16]);
    expect(speakerLayout({ ...base, layout: "edge" })!.count).toBe(9);
    expect(speakerLayout({ ...base, layout: "centre" })!.count).toBe(30);
    expect(r.spl).toBeCloseTo(88 + 10 * Math.log10(7.5) - 20 * Math.log10(1.8), 6);
  });
  it("rejects ears above the ceiling", () => {
    expect(speakerLayout({ ...base, ear: 3.5 })).toBeNull();
  });
});

describe("voltage drop", () => {
  it("matches the worked DC example", () => {
    const r = voltageDrop({ circuit: "dc", volts: 24, watts: 60, ohms: 8, length: 30, gauge: "mm2:1.5", maxPct: 5 })!;
    expect(r.resistance).toBeCloseTo(0.6896, 3);
    expect(r.dropPct).toBeCloseTo(6.7, 1);
    expect(r.pass).toBe(false);
    expect(r.thinnest).toBe("mm2:2.5");
    // The longest run on 1.5 mm² lands exactly on the limit.
    const edge = voltageDrop({ circuit: "dc", volts: 24, watts: 60, ohms: 8, length: r.maxLength, gauge: "mm2:1.5", maxPct: 5 })!;
    expect(edge.dropPct).toBeCloseTo(5, 6);
  });
  it("gives a dB loss for speaker runs", () => {
    const r = voltageDrop({ circuit: "lowz", volts: 0, watts: 0, ohms: 8, length: 20, gauge: "awg:14", maxPct: 5 })!;
    expect(awgArea(14)).toBeCloseTo(2.08, 2);
    expect(r.lossDb!).toBeCloseTo(20 * Math.log10(8 / (8 + r.resistance)), 6);
    expect(r.thinnest?.startsWith("awg:")).toBe(true);
  });
});

describe("calculator pages", () => {
  const dir = mkdtempSync(join(tmpdir(), "rigg-tools-"));
  renderPages(dir, { base: "", appUrl: "https://app.rigg.design", origin: "https://rigg.design", indexable: true });
  const html = (f: string) => readFileSync(join(dir, `${f}.html`), "utf8");

  it("ship a worked example, the script, structured data and the sign-up button", () => {
    for (const [file, view] of [["tools-display-size", DISPLAY], ["tools-speaker-spacing", SPEAKERS], ["tools-voltage-drop", DROP]] as const) {
      const h = html(file);
      const first = Object.entries(view.outputs(fromRecord(view.defaults), "metric")!).find(([k]) => !k.endsWith("Html"))!;
      expect(h).toContain(`data-out="${first[0]}">${first[1]}<`);
      expect(h).toContain(`data-calc="${view.id}"`);
      expect(h).toContain('"@type":"FAQPage"');
      expect(h).toContain("Design this in Rigg");
      expect(h).toContain('href="https://app.rigg.design/?signup"');
      expect(h.match(/<script>/g)?.length).toBe(1); // calculator (the site is always light, no theme script)
      expect(h).toContain('<script data-grid="">'); // plus the shared dot-grid script every page has
    }
  });
  it("leave the script off pages that don't need it", () => {
    // The homepage has its own: the hero's "is playing" flag and the splash animation, but not the calculators.
    expect(html("index").match(/<script>/g)?.length).toBe(2);
    expect(html("tools").match(/<script>/g)).toBeNull();
    // Every page but the homepage (whose script includes it) carries the shared dot-grid script.
    expect(html("tools")).toContain('<script data-grid="">');
    expect(html("index")).not.toContain("data-grid");
  });
});
