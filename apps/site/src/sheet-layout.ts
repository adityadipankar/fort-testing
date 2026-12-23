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
/** Air above the headline, and again below it: a full step (Aditya, 2026-12-23), or half on a laptop's height or a phone. */
const air = (rows: number, phone: boolean) => (!phone && rows >= 22 ? 1 : 0.5);
/** The narrowest the Client link window gets beside other pictures, in steps: its 12px text is still 11px (READ). */
const LINK = 9;
const margin = (cols: number, phone: boolean) => (phone ? 1 : cols < 38 ? 2 : 3);

/** The smallest the interface text in a picture is ever set, as a part of the app's own size: 12px becomes 11, 11 becomes 10. */
export const READ = 0.92;
/** Rows for the Client link window `w` steps wide. Below its own shape it is not shrunk: its words wrap to more lines. */
const linkRows = (w: number) => (w < LINK ? 8 : Math.ceil((w * 250) / 361));

/**
 * How a sheet's four visuals differ from Speed's: the third one's width beside visuals 20, 17 or 14 steps high, the
 * height of the second row where they stand two by two, and of the first three where they stack; and the least width of
 * the fourth in a row, which keeps its line of text left of the title block, and its least height.
 */
export type Shape = { fourth: number; tall: number; third: readonly [number, number, number]; low: number; column: readonly [number, number, number]; /** The first row's height, two by two. */ high?: number };
/** Accuracy: the third is a rack over its totals, tall and narrow, and the bill of materials gets the width. */
export const SHAPES: Record<string, Shape> = {
  accuracy: { fourth: 11, tall: 9, third: [11, 10, 8], low: 14, column: [12, 12, 14] },
  // Connection: one camera through a phone, two cards and a bill of materials, all three tall.
  connection: { fourth: 11, tall: 8, third: [13, 11, 10], low: 15, column: [15, 14, 15], high: 14 },
  // Flexibility: a card with its device picker, then the bill of materials and a page of the proposal.
  flexibility: { fourth: 11, tall: 8, third: [12, 11, 10], low: 14, column: [15, 14, 14], high: 14 },
  // Simplicity: a phone, then cards two high, twice.
  simplicity: { fourth: 11, tall: 8, third: [11, 10, 9], low: 15, column: [15, 15, 14], high: 14 },
};

/**
 * Speed: the sketch, the prices, the proposal, the client link. The hatched margin is the outermost step (none on a
 * phone). The proposal is A4, which is 7 by 10, 10 by 14, 12 by 17 or 14 by 20 steps to within one percent; the
 * others are laid out to whatever box they get.
 */
export function layFour({ cols, rows, phone, title }: Size, shape?: Shape): Layout {
  const rowsOf = (w: number) => Math.max(shape?.tall ?? 0, linkRows(w));
  // All four in one row, whole, where the window has the room for readable text, a full step of air round the headline
  // and the full gap under the letters. The last words end left of the title block, so they may run level with it, on two lines if need be, a step clear of it.
  for (const [n, [h, a4, sketch]] of ([[20, 14, 12], [17, 12, 10], [14, 10, 8]] as const).entries()) {
    const side = 3;
    const air = rows >= h + 11 ? 1 : 0.5;
    if (rows < h + (h > 14 ? 11 : 10)) continue;
    if (cols - side * 2 - a4 - sketch - 6 < 18) continue; // the same windows for every sheet, whatever its third visual
    const paper = shape?.third[n] ?? a4;
    const free = cols - side * 2 - paper - sketch - 6; // three gaps of at least two steps
    // What is left goes to the prices and the link, until they are wide enough; then to the gaps, a step each at a time.
    const wider = Math.max(0, Math.ceil((free - h * 1.5) / 3));
    const room = free - wider * 3;
    const link = Math.max(shape?.fourth ?? 10, Math.ceil(room / 2));
    let x = side;
    const boxes = ([[sketch, h], [room - link, h], [paper, h], [link, rowsOf(link)]] as const).map(([w, tall]) => {
      const b = { x, y: 4 + air * 2 + h - tall, w, h: tall }; // the shorter link stands on the shared bottom line, over its words
      x += w + 2 + wider;
      return b;
    });
    return { across: 4, bar: false, side, head: 1 + air, boxes, words: boxes.map((b, i) => ({ x: b.x, y: b.y + b.h, w: i === 3 ? Math.min(b.w, block(cols, rows).x - 1 - b.x) : b.w, h: LINES })), rows: 9 + h + air * 2 };
  }
  const pad = air(rows, phone);
  const head = 1 + pad;
  const side = margin(cols, phone);
  const n = cols - side * 2;
  if (!phone && n >= 7 + 2 + LINK) {
    // Two by two, in halves of the sheet, and it scrolls. Smaller on a laptop's height, where the first row shows whole.
    const big = rows >= 26 && n >= 22;
    const [sketch, h, paper, a4] = shape?.high ? [Math.min(8, n - 11), shape.high, Math.min(10, n - 11), shape.low] : big ? [8, 14, 10, 14] : [7, 12, 7, 10];
    const low = shape?.low ?? a4;
    const x2 = side + Math.max(paper + 2, Math.floor(n / 2));
    const card = Math.min(10, n - (x2 - side));
    const y = head + title(side) + 1 + pad;
    const y2 = y + h + TEXT + 2;
    const link = rowsOf(card);
    const boxes = [{ x: side, y, w: sketch, h }, { x: x2, y, w: card, h }, { x: side, y: y2, w: paper, h: low }, { x: x2, y: y2 + low - link, w: card, h: link }];
    return { across: 2, bar: true, side, head, boxes, words: boxes.map((b) => ({ x: b.x, y: b.y + b.h, w: Math.max(b.w, 7), h: LINES })), rows: y2 + low + TEXT + 2 };
  }
  const w = Math.min(Math.max(n, 7), 10);
  const x = side + Math.max(0, Math.floor((n - w) / 2)); // the headline moves in with the pictures
  let y = head + title(x) + 1 + pad;
  const boxes: Box[] = [];
  const words: Box[] = [];
  const speed = [[w, 14], [w, w < LINK ? 11 : 12], w >= 10 ? [10, 14] : [7, 10]];
  for (const [bw, bh] of [...(shape?.column.map((tall) => [w, tall]) ?? speed), [w, rowsOf(w)]] as [number, number][]) {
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
  /** The rows that keep the letters clear of their words, and the words clear of the title block. */
  const tall = (h: number) => top + h + 6;
  /** The rows for the full gap: two fewer where the last words end left of the title block. */
  const full = (w: number, h: number) => top + h + (side + w / 2 >= 14 ? 5 : 7);
  /** From one line of text to the next under the same page. */
  const apart = (w: number) => (w < 14 ? 5 : Math.floor(w / 2));
  const under = (b: Box): Box[] => [0, 1].map((i) => ({ x: b.x + i * apart(b.w), y: b.y + b.h, w: apart(b.w), h: LINES }));
  if (across > 1) {
    for (const [w, h] of A4) {
      if (h > 10 && rows < full(w, h)) continue; // smaller pages before a tighter gap
      for (const [cw, ch] of h > 10 ? ([[w, h]] as const) : ([[w, h], [10, 7]] as const)) {
        const x = cols - side - w;
        if (x - side - cw < (cw < w ? 2 : 3)) continue; // room for both pages' crosshairs, and for the full size a step between them
        const bar = h === 10 && rows < tall(h);
        const boxes = [{ x: side, y: top + h - ch, w: cw, h: ch }, { x, y: top, w, h }];
        return { across: 4, bar, side, head, boxes, words: boxes.flatMap(under), rows: bar ? top + h + TEXT + 2 : top + h + 5 };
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
