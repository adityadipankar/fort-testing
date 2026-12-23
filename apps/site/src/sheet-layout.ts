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
  /** The frames the lines are ruled along. */
  boxes: Box[];
  /** The visuals, each centred in its frame. */
  pics: Box[];
  /** One per line of text, from the foot of its picture. */
  words: Box[];
  /** Which of MARKS the letters and words stand on: one for all six sheets at any size. */
  mark: readonly [number, number];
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
const airOf = (rows: number, phone: boolean) => (!phone && rows >= 22 ? 1 : 0.5);
/** The narrowest the Client link window gets beside other pictures, in steps: its 12px text is still 11px (READ). */
const LINK = 9;
const margin = (cols: number, phone: boolean) => (phone ? 1 : cols < 38 ? 2 : 3);

/** The smallest the interface text in a picture is ever set, as a part of the app's own size: 12px becomes 11, 11 becomes 10. */
export const READ = 0.92;
/** Rows for the Client link window `w` steps wide. Below its own shape it is not shrunk: its words wrap to more lines. */
const linkRows = (w: number) => (w < LINK ? 8 : Math.ceil((w * 250) / 361));

/** How a sheet's visuals differ from Speed's on a phone: the first three's heights, and the fourth's least. */
export type Shape = { column: readonly [number, number, number]; fourth: number };
export const SHAPES: Record<string, Shape> = {
  accuracy: { column: [12, 12, 14], fourth: 9 },
  connection: { column: [15, 14, 15], fourth: 8 },
  flexibility: { column: [15, 14, 14], fourth: 8 },
  simplicity: { column: [15, 15, 14], fourth: 8 },
};

/** Between two frames: a step for each one's crosshairs. */
const GAP = 2;
/** The widest a frame gets in a row, and the widest a visual is laid out in a wider one. */
const WIDE = 13;
const centred = (b: Box, w: number, h: number): Box => ({ x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h });
/** A page of `ratio` (width over height), whole and centred, a step or more inside its frame. */
const page = (b: Box, ratio: number) => {
  const w = Math.min(b.w - 2, (b.h - 2) * ratio);
  return centred(b, w, w / ratio);
};
/** Speed's four in their frames; the other sheets' visuals keep their own step of air. */
const inside = (frames: Box[], shape?: Shape): Box[] =>
  frames.map((b, i) => {
    const w = Math.min(b.w, WIDE);
    if (shape || i === 1) return centred(b, w, b.h);
    if (i === 0) return centred(b, w - 1, b.h - 1); // the sketch has half a step of its own
    if (i === 2) return page(b, Math.SQRT1_2);
    const link = Math.min(10, b.w - 2); // the window's own size, never stretched
    return centred(b, link, linkRows(link));
  });

/**
 * Speed: the sketch, the prices, the proposal, the client link. The hatched margin is the outermost step (none on a
 * phone). Four frames of one width and one height, with one gap between them, centred in the sheet (Aditya,
 * 2026-12-23). They depend on the window only, so every sheet has the same columns.
 */
export function layFour({ cols, rows, phone, title }: Size, shape?: Shape): Layout {
  // All four in one row where the window has the room for readable text. The words end above the title block.
  const air = rows >= 28 ? 1 : 0.5;
  const foot = (base: number) => Math.floor(rows - 3.25 - base); // the lowest the frames can end
  const y = 4 + air * 2;
  const each = Math.min(WIDE, Math.floor((cols - 6 - GAP * 3) / 4));
  const wraps = each < 11 ? 1 : 0; // the longest words take a second line in a narrower frame
  const h = Math.min(20, Math.max(foot(MARKS[0][1] + wraps) - y, Math.min(14, foot(MARKS[1][1]) - y)));
  if (!phone && cols >= 48 && h >= 13) {
    const side = (cols - each * 4 - GAP * 3) / 2;
    const boxes = [0, 1, 2, 3].map((i) => ({ x: side + i * (each + GAP), y, w: each, h }));
    const mark = y + h + MARKS[0][1] + 0.25 + wraps <= rows - 3 ? MARKS[0] : MARKS[1];
    return { across: 4, bar: false, side, head: 1 + air, boxes, pics: inside(boxes, shape), words: boxes.map((b) => ({ x: b.x, y: b.y + b.h, w: each, h: LINES })), mark, rows: y + h + 5 };
  }
  const pad = airOf(rows, phone);
  const head = 1 + pad;
  const side = margin(cols, phone);
  const n = cols - side * 2;
  if (!phone && n >= LINK * 2) {
    // Two by two, in halves of the sheet, and it scrolls. Lower on a laptop's height, where the first row shows whole.
    const w = (n - GAP) / 2; // a sheet is two halves of whole steps, so this is whole too
    const h = shape ? 15 : rows >= 26 ? 14 : 12;
    const y = head + title(side) + 1 + pad;
    const boxes = [0, 1, 2, 3].map((i) => ({ x: side + (i % 2) * (w + GAP), y: y + (i > 1 ? h + TEXT + 2 : 0), w, h }));
    return { across: 2, bar: true, side, head, boxes, pics: inside(boxes, shape), words: boxes.map((b) => ({ x: b.x, y: b.y + b.h, w, h: LINES })), mark: MARKS[0], rows: y + (h + TEXT + 2) * 2 };
  }
  const w = Math.min(Math.max(n, 7), 10);
  const x = side + Math.max(0, Math.floor((n - w) / 2)); // the headline moves in with the pictures
  let down = head + title(x) + 1 + pad;
  const boxes: Box[] = [];
  const words: Box[] = [];
  const speed = [[w, 14], [w, w < LINK ? 11 : 12], w >= 10 ? [10, 14] : [7, 10]];
  for (const [bw, bh] of [...(shape?.column.map((tall) => [w, tall]) ?? speed), [w, Math.max(shape?.fourth ?? 0, linkRows(w))]] as [number, number][]) {
    boxes.push({ x, y: down, w: bw, h: bh });
    words.push({ x, y: down + bh, w: Math.min(Math.max(w, n), cols - x), h: LINES });
    down += bh + TEXT + 2;
  }
  return { across: 1, bar: true, side: x, head, boxes, pics: boxes, words, mark: MARKS[0], rows: down };
}

/**
 * Credibility: two pages of a proposal, the cover and the bill of materials, with two lines of text under each. Each
 * page's frame spans two of layFour's columns, so the lines of text stand on the same four. In two halves too narrow for
 * a page to be read, one page is over the other. Phones get upright A5 pages, 7 by 10 or 10 by 14.
 */
export function layPair(size: Size): Layout {
  const { cols, phone } = size;
  const four = layFour(size);
  const { side, head, across, boxes: at } = four;
  const top = at[0]!.y;
  if (across > 1) {
    const { w, h } = at[0]!;
    const half = across === 2 && w >= 15; // a page in each half
    const span = half ? w : w * 2 + GAP;
    const tall = across === 4 ? h : Math.min(Math.ceil((span - 2) / Math.SQRT2), Math.max(10, size.rows - 10)) + 2;
    const under = across === 2 && !half;
    const boxes = [0, 1].map((i) => ({ x: under ? side : side + i * (span + GAP), y: under ? top + i * (tall + TEXT + 2) : top, w: span, h: tall }));
    const apart = half ? Math.floor(w / 2) : w + GAP;
    const words = boxes.flatMap((b) => [0, 1].map((i) => ({ x: b.x + i * apart, y: b.y + tall, w: half ? apart : w, h: LINES })));
    const end = boxes[1]!.y + tall;
    return { across: under ? 1 : 4, bar: four.bar, side, head, boxes, pics: boxes.map((b) => page(b, Math.SQRT2)), words, mark: four.mark, rows: end + (four.bar ? TEXT + 2 : 5) };
  }
  const x = side;
  const [w, h] = cols - 2 * margin(cols, phone) >= 10 ? [10, 14] : [7, 10];
  // Two lines do not fit side by side under a page this narrow, so they follow each other down the same margin.
  const boxes = [top, top + h + TEXT * 2 + 2].map((y) => ({ x, y, w, h }));
  return { across: 1, bar: true, side: x, head, boxes, pics: boxes, words: boxes.flatMap((b) => [0, TEXT].map((d) => ({ x, y: b.y + b.h + d, w: Math.min(w + 1, cols - x), h: LINES }))), mark: MARKS[0], rows: top + (h + TEXT * 2 + 2) * 2 };
}

/**
 * The rows, under the foot of its picture, that a letter is centred on and its words stand on. The first that clears
 * the title block is used: only a short sheet comes down to the second, and never any tighter.
 */
export const MARKS = [[1, 3], [0.5, 2]] as const;
/** The title block, in the bottom right corner inside the margin. */
export const block = (cols: number, rows: number): Box => ({ x: cols - 7, y: rows - 3, w: 6, h: 2 });
/** The sheet `n` stands for, counted round: past the last comes the first. */
export const around = (n: number, of: number) => (n + of) % of;
