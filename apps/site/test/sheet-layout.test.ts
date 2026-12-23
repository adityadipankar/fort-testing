import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { around, block, layFour, layPair, MARKS, READ, SHAPES, type Box, type Layout, type Size } from "../src/sheet-layout";

const hit = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
/** Every sheet from a 320px phone to a 2520px screen, and from a phone on its side up. */
const sizes: (Size & { is: string })[] = [];
for (let cols = 8; cols <= 70; cols++)
  for (let rows = 9; rows <= 40; rows++)
    for (const lines of [2, 3, 5, 7]) {
      const phone = cols <= 20;
      if (!phone && lines > 3) continue; // only a phone's headline runs to more
      sizes.push({ cols, rows, phone, title: () => lines, is: `${cols} by ${rows}, headline ${lines}` });
    }
/** Every sheet's own layout, by name. */
const sheets: [string, (s: Size) => Layout][] = [["speed", (s) => layFour(s)], ["credibility", layPair], ...Object.entries(SHAPES).map(([n, shape]): [string, (s: Size) => Layout] => [n, (s) => layFour(s, shape)])];
const each = (check: (l: Layout, s: Size, is: string) => void) => {
  for (const s of sizes) for (const [name, lay] of sheets) check(lay(s), s, `${name} at ${s.is}`);
};

describe("drafting sheet layout", () => {
  it("keeps every picture whole, inside the sheet and clear of the headline and of the others", () => {
    each((l, s, is) => {
      const inner = s.phone ? 0 : 1;
      l.boxes.forEach((b, i) => {
        expect(Number.isInteger(b.x + b.y + b.w + b.h), is).toBe(true);
        expect(b.x >= inner && b.x + b.w <= s.cols - inner, `${is}: across`).toBe(true);
        expect(b.y >= l.head + (l.across === 4 ? 3 : s.title(l.side) + 1), `${is}: headline`).toBe(true);
        expect(b.y + b.h <= (l.bar ? l.rows : s.rows - inner), `${is}: down`).toBe(true);
        for (const o of l.boxes.slice(i + 1)) expect(hit(b, o), `${is}: overlap`).toBe(false);
      });
    });
  });

  it("keeps each line of text under its own picture, clear of everything", () => {
    each((l, s, is) => {
      const roomy = MARKS[MARKS.length - 1]![1];
      l.words.forEach((w, i) => {
        const over = l.boxes[Math.floor((i * l.boxes.length) / l.words.length)]!;
        expect(w.x >= over.x && w.x < over.x + over.w && w.y >= over.y + over.h, `${is}: under`).toBe(true);
        const text = { ...w, y: w.y + 0.5, h: roomy + 0.5 };
        for (const b of l.boxes) expect(hit(text, b), `${is}: on a picture`).toBe(false);
        for (const o of l.words.slice(i + 1)) expect(hit(text, { ...o, y: o.y + 0.5, h: roomy + 0.5 }), `${is}: on other text`).toBe(false);
        if (!l.bar) expect(hit({ ...text, h: 1 }, block(s.cols, s.rows)), `${is}: on the title block`).toBe(false);
      });
    });
  });

  it("puts the headline and the first pictures at the same height on every sheet", () => {
    const top = (l: Layout) => Math.min(...l.boxes.map((o) => o.y));
    each((l, s, is) => {
      const a = layFour(s);
      expect([l.side, l.head, top(l)], is).toEqual([a.side, a.head, top(a)]);
    });
  });

  // Aditya, 2026-12-23. The headline's row starts at `head`; its text is `title` rows, or two where all four pictures are in a row.
  it("keeps air above and below the headline: a full step on a tall window, never less than half", () => {
    each((l, s, is) => {
      const above = l.head - 1;
      const below = Math.min(...l.boxes.map((b) => b.y)) - l.head - (l.across === 4 ? 2 : s.title(l.side)) - 1; // past the crosshairs' own step
      const least = !s.phone && s.rows >= 28 ? 1 : 0.5;
      expect(above >= least && below >= least, `${is}: ${above} above, ${below} below`).toBe(true);
    });
  });

  it("keeps the full gap under every letter, or the shorter one on the few windows just tall enough for the whole sheet", () => {
    expect(MARKS).toEqual([[1, 3], [0.5, 2]]);
    each((l, s, is) => {
      if (l.bar) return; // a sheet that scrolls always has the full gap
      const foot = Math.max(...l.boxes.map((b) => b.y + b.h));
      const last = l.words[l.words.length - 1]!;
      const wide = is.startsWith("speed") ? 5 : is.startsWith("cred") ? 6.7 : 6.1; // "Accepted by link", "Priced from your BOM", "Every cable counted"
      const end = last.x + wide > block(s.cols, s.rows).x ? s.rows - 3 : s.rows - 1;
      const small = l.boxes.every((b) => b.h <= 10);
      expect(foot + (small ? 2 : 3) + 0.25 <= end, is).toBe(true);
    });
  });

  it("never sets the text in a picture under 11px, or its smallest labels under 10px", () => {
    const page = (n: string) => readFileSync(new URL(`../public/sheet-${n}.html`, import.meta.url), "utf8");
    expect(12 * READ).toBeGreaterThanOrEqual(11); // both windows' text
    expect(11 * READ).toBeGreaterThanOrEqual(10); // the price list's headings
    expect(page("link")).toContain(`--u: max(${String(READ).slice(1)}, tan(atan2(100vw, 361px)))`);
    expect(page("prices")).toContain("--u: var(--unit,");
    for (const n of ["link", "prices"]) for (const m of page(n).matchAll(/font(?:-size)?:\s*(\d+)px/g)) expect(Number(m[1]), n).toBeGreaterThanOrEqual(11);
    // The sketch's codes are 6 units and grow by --k; its wall names are set directly.
    expect(page("sketch")).toContain("--k: max(1, 1.68 / var(--s))");
    expect(6 * 1.68).toBeGreaterThanOrEqual(10);
    expect(page("sketch")).toContain("max(8px, 11.1px / var(--s))");
    for (const s of sizes) {
      const [, prices, , link] = layFour(s).boxes as [Box, Box, Box, Box];
      const unit = Math.max(READ, (link.w * 36) / 361);
      expect(link.h * 36, `${s.is}: link`).toBeGreaterThanOrEqual(link.w < 9 ? 288 : 249 * unit); // its words fit
      expect(prices.h * 36 - 72, `${s.is}: prices`).toBeGreaterThanOrEqual(340 * unit); // the list and a step round it
      expect(prices.w, `${s.is}: prices`).toBeGreaterThanOrEqual(7);
    }
  });

  it("shows Speed whole, four across, on a 2254 by 1209 window", () => {
    const l = layFour({ cols: 58, rows: 32, phone: false, title: () => 2 });
    expect([l.across, l.bar, l.head, l.boxes[0]!.y]).toEqual([4, false, 2, 6]);
  });

  it("turns round from the last sheet to the first", () => {
    expect([around(6, 6), around(-1, 6), around(3, 6)]).toEqual([0, 5, 3]);
  });
});
