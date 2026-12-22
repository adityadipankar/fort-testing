/**
 * Where everything goes on a drafting sheet, in whole steps of the dot grid from the sheet's own corner. No page
 * needed, so test/sheet-layout.test.ts can try every size; sheet-client.ts applies the result.
 */
export type Box = { x: number; y: number; w: number; h: number };
export type Layout = {
  /** Pictures side by side: 4 for the whole row, 2 for two by two, 1 for a column. */
  across: number;
  /** The sheet scrolls, with the title block as a bar along the bottom. */
  bar: boolean;
  /** Where the headline starts, from the left and from the top. */
  side: number;
  head: number;
  boxes: Box[];
  /** One per line of text, from the foot of its picture. */
  words: Box[];
  rows: number;
};
export type Size = {
  cols: number;
  rows: number;
  phone: boolean;
  /** The rows the headline takes when it starts `side` steps in. */
  title: (side: number) => number;
};

/** The most rows a line of text under a picture may take. */
const LINES = 2;
/** From the foot of a picture to the end of its text: the letter, a row of air, the words. */
const TEXT = 2 + LINES;
/** Headline, a step for the crosshairs, pictures of height h, their text, margin. */
const need = (h: number) => 4 + h + 1 + LINES + 2;
/** Air above the headline, and again below it: a full step (Aditya, 2026-12-23), or half on a laptop's height or a phone. */
const air = (rows: number, phone: boolean) => (!phone && rows >= 22 ? 1 : 0.5);
/** Rows beyond `need` that keep a letter clear of its words, and that give them the full gap (MARKS). */
const CLEAR = 2;
const FULL = 3;
/** How a row of pictures `h` high sits on the sheet: the gap under the letters comes before the air round the headline. */
const row = (rows: number, h: number) => {
  const pad = rows > need(h) + FULL ? 1 : 0.5;
  const bar = rows < need(h) + CLEAR;
  return { bar, head: 1 + pad, top: 4 + pad * 2, rows: pad * 2 + (bar ? 4 + h + TEXT + 2 : need(h)) };
};
const margin = (cols: number, phone: boolean) => (phone ? 1 : cols < 22 ? 2 : 3);

/**
 * Speed: the sketch, the prices, the proposal, the client link. The hatched margin is the outermost step (none on a
 * phone). The proposal is A4, which is 7 by 10, 10 by 14, 12 by 17 or 14 by 20 steps to within one percent; the
 * others are laid out to whatever box they get.
 */
export function layFour({ cols, rows, phone, title }: Size): Layout {
  for (const [h, paper, sketch] of [[20, 14, 12], [17, 12, 10], [14, 10, 8], [10, 7, 6]] as const) {
    if (h > 10 && rows < need(h) + FULL) continue; // smaller pictures before a tighter gap
    for (const side of [3, 2]) {
      const free = cols - side * 2 - paper - sketch - 6; // three gaps of at least two steps
      if (free < 13) continue;
      const at = row(rows, h);
      // What is left goes to the prices and the link, until they are wide enough; then to the gaps, a step each at a time.
      const wider = Math.max(0, Math.ceil((free - h * 1.5) / 3));
      const room = free - wider * 3;
      const prices = Math.floor(room / 2);
      const link = room - prices;
      let x = side;
      const boxes = ([[sketch, h], [prices, h], [paper, h], [link, Math.ceil((link * 250) / 361)]] as const).map(([w, tall]) => {
        const b = { x, y: at.top + h - tall, w, h: tall }; // the shorter link stands on the shared bottom line, over its words
        x += w + 2 + wider;
        return b;
      });
      return { across: 4, bar: at.bar, side, head: at.head, boxes, words: boxes.map((b) => ({ x: b.x, y: b.y + b.h, w: b.w, h: LINES })), rows: at.rows };
    }
  }
  const pad = air(rows, phone);
  const head = 1 + pad;
  const side = margin(cols, phone);
  const n = cols - side * 2;
  if (!phone && n >= 16) {
    const wide = Math.min(10, n - 9);
    const card = Math.min(8, wide); // no wider: the prices take their text size from it, and have to fit their ten steps
    const link = Math.ceil((card * 250) / 361);
    const x2 = side + n - wide; // both margins hold: the headline's on the left, the sheet's on the right
    const y = head + title(side) + 1 + pad;
    const y2 = y + 10 + TEXT + 2;
    const boxes = [{ x: side, y, w: 7, h: 10 }, { x: x2, y, w: wide, h: 10 }, { x: side, y: y2, w: 7, h: 10 }, { x: x2, y: y2 + 10 - link, w: card, h: link }];
    return { across: 2, bar: true, side, head, boxes, words: boxes.map((b) => ({ x: b.x, y: b.y + b.h, w: b.w, h: LINES })), rows: y2 + 10 + TEXT + 2 };
  }
  const w = Math.min(Math.max(n, 7), 10);
  const x = side + Math.max(0, Math.floor((n - w) / 2)); // the headline moves in with the pictures
  let y = head + title(x) + 1 + pad;
  const boxes: Box[] = [];
  const words: Box[] = [];
  for (const [bw, bh] of [[w, 14], [w, Math.ceil((w * 350) / 361) + 2], w >= 10 ? [10, 14] : [7, 10], [w, Math.ceil((w * 250) / 361)]] as [number, number][]) {
    boxes.push({ x, y, w: bw, h: bh });
    words.push({ x, y: y + bh, w: Math.max(w, n), h: LINES });
    y += bh + TEXT + 2;
  }
  return { across: 1, bar: true, side: x, head, boxes, words: words.map((b) => ({ ...b, w: Math.min(b.w, cols - x) })), rows: y };
}

/** Landscape A4 is 10 by 7, 14 by 10, 17 by 12, 20 by 14, 24 by 17 or 28 by 20 steps to within one percent. */
const A4 = [[28, 20], [24, 17], [20, 14], [17, 12], [14, 10]] as const;
/**
 * Credibility: two pages of a proposal, the cover and the bill of materials, with two lines of text under each. Side by
 * side at one size, with a smaller cover where that is what lets the bill of materials be read; or one over the other.
 * Narrow sheets get upright A5 pages, 7 by 10 or 10 by 14.
 * The headline and the top of the pictures stay where layFour puts them, so nothing jumps between the sheets.
 */
export function layPair(size: Size): Layout {
  const { cols, rows, phone, title } = size;
  const { side, head, across, boxes: first } = layFour(size);
  const top = Math.min(...first.map((b) => b.y));
  const tall = (h: number) => need(h) + top - 4;
  // `tall` counts the air round the headline, which `need` leaves out: a step less to find.
  const [clear, full] = [CLEAR - 1, FULL - 1];
  /** From one line of text to the next under the same page. */
  const apart = (w: number) => (w < 14 ? 5 : Math.floor(w / 2));
  const under = (b: Box): Box[] => [0, 1].map((i) => ({ x: b.x + i * apart(b.w), y: b.y + b.h, w: apart(b.w), h: LINES }));
  if (across > 1) {
    for (const [w, h] of A4) {
      if (h > 10 && rows < tall(h) + full) continue;
      for (const [cw, ch] of h > 10 ? ([[w, h]] as const) : ([[w, h], [10, 7]] as const)) {
        const x = cols - side - w;
        if (x - side - cw < (cw < w ? 2 : 3)) continue; // room for both pages' crosshairs, and for the full size a step between them
        const bar = rows < tall(h) + clear;
        const boxes = [{ x: side, y: top + h - ch, w: cw, h: ch }, { x, y: top, w, h }];
        return { across: 4, bar, side, head, boxes, words: boxes.flatMap(under), rows: bar ? top + h + TEXT + 2 : tall(h) };
      }
    }
    // As large as fits, but never taller than the sheet shows at once.
    const page = A4.find(([w, h]) => w <= cols - side * 2 && h <= Math.max(10, rows - 8));
    if (page) {
      const [w, h] = page;
      const boxes = [top, top + h + TEXT + 2].map((y) => ({ x: side, y, w, h }));
      return { across: 1, bar: true, side, head, boxes, words: boxes.flatMap(under), rows: top + (h + TEXT + 2) * 2 };
    }
  }
  const x = side;
  const [w, h] = cols - 2 * margin(cols, phone) >= 10 ? [10, 14] : [7, 10];
  // Two lines do not fit side by side under a page this narrow, so they follow each other down the same margin.
  const boxes = [top, top + h + TEXT * 2 + 2].map((y) => ({ x, y, w, h }));
  return { across: 1, bar: true, side: x, head, boxes, words: boxes.flatMap((b) => [0, TEXT].map((d) => ({ x, y: b.y + b.h + d, w: Math.min(w + 1, cols - x), h: LINES }))), rows: top + (h + TEXT * 2 + 2) * 2 };
}

/**
 * The rows, under the foot of its picture, that a letter is centred on and its words stand on. The first that clears
 * the title block and the border is used: only a short sheet comes down to the second, and never any tighter.
 */
export const MARKS = [[1, 3], [0.5, 2]] as const;
/** The title block, in the bottom right corner inside the margin. */
export const block = (cols: number, rows: number): Box => ({ x: cols - 7, y: rows - 3, w: 6, h: 2 });
/** The sheet `n` stands for, counted round: past the last comes the first. */
export const around = (n: number, of: number) => (n + of) % of;
