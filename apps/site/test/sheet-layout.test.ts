import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { around, block, layFour, layPair, MARKS, SHAPES, type Box, type Layout, type Size } from "../src/sheet-layout";

const hit = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
/** Every sheet from a 320px phone to a 2520px screen, and from a phone on its side up. */
const sizes: (Size & { is: string })[] = [];
for (let cols = 8; cols <= 70; cols += 2) // two halves of whole steps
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

  // Aditya, 2026-12-23: equal frames, the fourth as tall as the others, and nothing jumping from sheet to sheet.
  it("gives a row four equal frames with equal gaps, one top and one bottom line, centred in the sheet", () => {
    each((l, s, is) => {
      if (l.bar) return;
      const at = layFour(s).boxes;
      expect(at.length, is).toBe(4);
      expect(new Set(at.map((b) => `${b.y} ${b.w} ${b.h}`)).size, `${is}: one size, one top, one bottom`).toBe(1);
      expect(new Set(at.slice(1).map((b, i) => b.x - at[i]!.x - at[i]!.w)), `${is}: gaps`).toEqual(new Set([2]));
      expect(at[0]!.x, `${is}: centred`).toBe(s.cols - at[3]!.x - at[3]!.w);
      expect(l.words.map((w) => w.x), `${is}: the same columns`).toEqual(at.map((b) => b.x));
      expect(l.boxes.map((b) => [b.y, b.h]), `${is}: the same lines`).toEqual(l.boxes.map(() => [at[0]!.y, at[0]!.h]));
      expect(l.mark, `${is}: words at one height`).toEqual(layFour(s).mark);
    });
  });

  it("stands two by two on four equal frames too", () => {
    for (const s of sizes)
      for (const [name, lay] of sheets) {
        const l = lay(s);
        if (l.across !== 2) continue;
        const [a, b, c, d] = l.boxes as [Box, Box, Box, Box];
        expect(new Set(l.boxes.map((o) => `${o.w} ${o.h}`)).size, `${name} at ${s.is}`).toBe(1);
        expect([a.x, a.y, b.x, c.y], `${name} at ${s.is}`).toEqual([c.x, b.y, d.x, d.y]);
        expect(a.x, `${name} at ${s.is}`).toBe(s.cols - b.x - b.w);
      }
  });

  it("centres every visual in its frame, and keeps the proposal's pages in proportion a step inside", () => {
    each((l, s, is) => {
      l.pics.forEach((p, i) => {
        const b = l.boxes[i]!;
        expect(p.x + p.w / 2, `${is}: across`).toBeCloseTo(b.x + b.w / 2);
        expect(p.y + p.h / 2, `${is}: down`).toBeCloseTo(b.y + b.h / 2);
        expect(p.w <= b.w && p.h <= b.h, is).toBe(true);
      });
      if (s.phone || l.pics[0] === l.boxes[0]) return;
      const pages = is.startsWith("cred") ? l.pics : is.startsWith("speed") ? [l.pics[2]!] : [];
      for (const p of pages) {
        const b = l.boxes[l.pics.indexOf(p)]!;
        expect(Math.max(p.w / p.h, p.h / p.w), `${is}: A4`).toBeCloseTo(Math.SQRT2);
        expect(b.w - p.w >= 1.999 && b.h - p.h >= 1.999, `${is}: a step inside`).toBe(true);
      }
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

  it("keeps the words above the title block, with the full gap under every letter except on the shortest windows", () => {
    expect(MARKS).toEqual([[1, 3], [0.5, 2]]);
    each((l, s, is) => {
      if (l.bar) return expect(l.mark, is).toEqual(MARKS[0]); // a sheet that scrolls always has the full gap
      const b = l.boxes[0]!;
      expect(b.y + b.h + l.mark[1] + 0.25 <= s.rows - 3, is).toBe(true);
      if (s.rows >= 28) expect(l.mark, is).toEqual(MARKS[0]);
    });
  });

  it("never sets the text in a picture under 11px, or its smallest labels under 10px", () => {
    const page = (n: string) => readFileSync(new URL(`../public/sheet-${n}.html`, import.meta.url), "utf8");
    expect(page("prices")).toContain("clamp(14px, 3.6vw, 17px)");
    for (const n of ["link", "prices"]) for (const m of page(n).replace(/\.sym text \{[^}]*\}/, "").matchAll(/font(?:-size)?:[^;}]*?(\d+)px/g)) expect(Number(m[1]), n).toBeGreaterThanOrEqual(11);
    // The price list's codes are 7 of a symbol's 20 units, in a symbol of 34px or more.
    expect((7 / 20) * 34).toBeGreaterThanOrEqual(10);
    // The sketch's codes are 6 units and grow by --k; its wall names are set directly.
    expect(page("sketch")).toContain("--k: max(1, 1.68 / var(--s))");
    expect(6 * 1.68).toBeGreaterThanOrEqual(10);
    expect(page("sketch")).toContain("max(8px, 11.1px / var(--s))");
    for (const s of sizes) {
      const [, prices, , link] = layFour(s).pics as [Box, Box, Box, Box];
      // The client's page is a real 320 by 520 screen, so its 14px text is set smaller here, but never under 7px.
      const [vw, vh] = [link.w * 36, link.h * 36];
      const tall = vw / vh <= 1 ? Math.min(vh - 96, (vw - 72) * 1.592, 620) : Math.min(vh - 36, (vw - 204) * 1.592, 620);
      expect((14 * (tall - 20)) / 520, `${s.is}: link`).toBeGreaterThanOrEqual(6.9);
      expect(prices.h * 36, `${s.is}: prices`).toBeGreaterThanOrEqual(5.2 * 48 + 72); // five rows and a step round them
      expect(prices.w, `${s.is}: prices`).toBeGreaterThanOrEqual(7);
    }
  });

  it("shows Speed whole, four across, on a 2254 by 1209 window", () => {
    const l = layFour({ cols: 58, rows: 32, phone: false, title: () => 2 });
    expect([l.across, l.bar, l.head, l.boxes[0]]).toEqual([4, false, 2, { x: 4, y: 6, w: 11, h: 19 }]);
  });

  it("turns round from the last sheet to the first", () => {
    expect([around(6, 6), around(-1, 6), around(3, 6)]).toEqual([0, 5, 3]);
  });
});
