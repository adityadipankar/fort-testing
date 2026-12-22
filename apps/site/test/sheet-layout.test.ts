import { describe, expect, it } from "vitest";
import { around, block, layFour, layPair, MARKS, type Box, type Layout, type Size } from "../src/sheet-layout";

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
const each = (check: (l: Layout, s: Size, is: string) => void) => {
  for (const s of sizes) for (const [name, lay] of [["Speed", layFour], ["Credibility", layPair]] as const) check(lay(s), s, `${name} at ${s.is}`);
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

  it("puts the headline and the first pictures at the same height on both sheets", () => {
    for (const s of sizes) {
      const [a, b] = [layFour(s), layPair(s)];
      const top = (l: Layout) => Math.min(...l.boxes.map((o) => o.y));
      expect([b.side, b.head, top(b)], s.is).toEqual([a.side, a.head, top(a)]);
    }
  });

  it("turns round from the last sheet to the first", () => {
    expect([around(6, 6), around(-1, 6), around(3, 6)]).toEqual([0, 5, 3]);
  });
});
