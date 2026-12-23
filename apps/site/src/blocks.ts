/**
 * The abstract hero (Aditya, 2026-12-21): blocks of different sizes drawn on
 * the page's dot grid. Each one traces its outline from dot to dot, fills in
 * (a wash, a hatch, or its own dots lighting up), holds, and clears, while
 * others start elsewhere. It suggests a system being laid out without drawing
 * any particular thing. No text. Every corner sits on a page dot.
 * Visitors who ask for reduced motion get one still frame.
 */
import { grid, motion as ramp, opacity } from "@signal/tokens";
import { clear } from "./living";

type Fill = "wash" | "hatch" | "dots" | "solid";
type Dir = "right" | "left" | "down" | "up";
/** A corner cut out of a block, in grid steps: a wide, b tall. */
type Notch = { a: number; b: number } | null;
/**
 * A block is a rectangle, or a room-like plan with corners cut out of it (L, T,
 * stepped and cross shapes, all right angles; Aditya, 2026-12-21). Corners in
 * order: top-left, top-right, bottom-right, bottom-left.
 */
type Block = { x: number; y: number; w: number; h: number; cut: [Notch, Notch, Notch, Notch]; fill: Fill; dir: Dir; at: number; hold: number; lead: number };

const PITCH = grid[1];
const ms = (v: string) => (v.endsWith("ms") ? parseFloat(v) : parseFloat(v) * 1000);
const DRAW = ms(ramp.draw);
const LINGER = ms(ramp.linger);
/** How many blocks are on the grid at once, per 100 grid cells. */
const DENSITY = 1.3;

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const span = (now: number, from: number, dur: number) => ease((now - from) / dur);
const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const DIRS: readonly Dir[] = ["right", "left", "down", "up"];
const FILLS: readonly Fill[] = ["wash", "wash", "hatch", "hatch", "hatch", "dots"];
const NONE: [Notch, Notch, Notch, Notch] = [null, null, null, null];

/** Cut one to three corners out of a w x h block, so the cut-outs never meet. */
function cuts(w: number, h: number): [Notch, Notch, Notch, Notch] {
  const c: [Notch, Notch, Notch, Notch] = [null, null, null, null];
  const n = rnd(1, 3);
  const order = [0, 1, 2, 3].sort(() => Math.random() - 0.5).slice(0, n);
  for (const i of order) {
    // Room left along this corner's top/bottom edge and its left/right edge.
    const across = c[i ^ 1]?.a ?? 0; // the other corner on the same horizontal edge (0<->1, 2<->3)
    const along = c[3 - i]?.b ?? 0; // the other corner on the same vertical edge (0<->3, 1<->2)
    const maxA = w - 1 - across;
    const maxB = h - 1 - along;
    if (maxA < 1 || maxB < 1) continue;
    c[i] = { a: rnd(1, Math.min(maxA, Math.ceil(w / 2))), b: rnd(1, Math.min(maxB, Math.ceil(h / 2))) };
  }
  return c;
}

/** The block's outline, clockwise from its top-left, in grid steps. */
function plan(b: Block): [number, number][] {
  const { x, y, w, h } = b;
  const [tl, tr, br, bl] = b.cut;
  const p: [number, number][] = [];
  if (tl) p.push([x, y + tl.b], [x + tl.a, y + tl.b], [x + tl.a, y]);
  else p.push([x, y]);
  if (tr) p.push([x + w - tr.a, y], [x + w - tr.a, y + tr.b], [x + w, y + tr.b]);
  else p.push([x + w, y]);
  if (br) p.push([x + w, y + h - br.b], [x + w - br.a, y + h - br.b], [x + w - br.a, y + h]);
  else p.push([x + w, y + h]);
  if (bl) p.push([x + bl.a, y + h], [x + bl.a, y + h - bl.b], [x, y + h - bl.b]);
  else p.push([x, y + h]);
  p.push(p[0]!);
  return p;
}

/** Whether the grid cell at (cx, cy) is part of the block (inside it and not cut out). */
function inside(b: Block, cx: number, cy: number) {
  if (cx < b.x || cy < b.y || cx >= b.x + b.w || cy >= b.y + b.h) return false;
  const [tl, tr, br, bl] = b.cut;
  const dx = cx - b.x;
  const dy = cy - b.y;
  if (tl && dx < tl.a && dy < tl.b) return false;
  if (tr && dx >= b.w - tr.a && dy < tr.b) return false;
  if (br && dx >= b.w - br.a && dy >= b.h - br.b) return false;
  if (bl && dx < bl.a && dy >= b.h - bl.b) return false;
  return true;
}

export function startBlocks(canvas: HTMLCanvasElement, still: boolean) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  let dpr = 1;
  let cols = 0;
  let rows = 0;
  let ox = 0;
  let oy = 0;
  let blocks: Block[] = [];
  /** A few dots that breathe like a speaker's coverage, then fade (Aditya, 2026-12-21). */
  let pulses: { x: number; y: number; at: number; reach: number; life: number }[] = [];
  let raf = 0;
  let visible = true;
  let col = { line: "", tile: "", made: "", guide: "" };
  /** The headline's words, for redrawing in green where a block passes under them. */
  type Word = { text: string; x: number; y: number; w: number; h: number; font: string; spacing: string };
  let words: Word[] = [];
  let over: HTMLCanvasElement | null = null;
  const target0 = canvas.dataset.over ? document.querySelector<HTMLElement>(canvas.dataset.over) : null;
  if (target0) {
    // Wrap each word of the headline in a span, so each can be measured.
    const walk = document.createTreeWalker(target0, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walk.nextNode()) nodes.push(walk.currentNode as Text);
    for (const n of nodes) {
      const frag = document.createDocumentFragment();
      for (const part of (n.textContent ?? "").split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) frag.append(part);
        else {
          const w = document.createElement("span");
          w.className = "w";
          w.textContent = part;
          frag.append(w);
        }
      }
      n.replaceWith(frag);
    }
    over = document.createElement("canvas");
    over.className = "hero-blocks-over";
    over.setAttribute("aria-hidden", "true");
    canvas.parentElement?.append(over);
  }
  const octx = over?.getContext("2d") ?? null;
  let wordsAt = 0;
  /** Where each headline word is now (re-read every second: the copy can move after load). */
  const measureWords = () => {
    wordsAt = performance.now();
    if (!target0) return;
    const r = canvas.getBoundingClientRect();
    words = Array.from(target0.querySelectorAll<HTMLElement>(".w")).map((el) => {
      const e = el.getBoundingClientRect();
      const c = getComputedStyle(el);
      return { text: el.textContent ?? "", x: e.left - r.left, y: e.top - r.top, w: e.width, h: e.height, font: `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`, spacing: c.letterSpacing };
    });
  };

  /** Grid cells kept clear: the elements named by data-avoid (the hero's copy and logo), plus a step around them. */
  let keep: { x: number; y: number; w: number; h: number } | null = null;
  let avoid: { x: number; y: number; w: number; h: number }[] = [];

  const measure = () => {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    const cx = document.documentElement.clientWidth / 2;
    ox = (((cx - (r.left + scrollX)) % PITCH) + PITCH) % PITCH;
    oy = ((-(r.top + scrollY) % PITCH) + PITCH) % PITCH;
    cols = Math.floor((r.width - ox) / PITCH);
    rows = Math.floor((r.height - oy) / PITCH);
    const cs = getComputedStyle(canvas);
    const v = (n: string) => cs.getPropertyValue(`--${n}`).trim();
    col = { line: v("text-tertiary"), tile: v("logo-tile"), made: v("map-port-made"), guide: v("site-guide") };
    if (over) {
      over.width = canvas.width;
      over.height = canvas.height;
    }
    measureWords();
    const sel = canvas.dataset.avoid;
    avoid = sel
      ? Array.from(document.querySelectorAll(sel)).map((el) => {
          const e = el.getBoundingClientRect();
          const x = Math.floor((e.left - r.left - ox) / PITCH) - 1;
          const y = Math.floor((e.top - r.top - oy) / PITCH) - 1;
          return { x, y, w: Math.ceil((e.right - r.left - ox) / PITCH) + 1 - x, h: Math.ceil((e.bottom - r.top - oy) / PITCH) + 1 - y };
        })
      : [];
    // The headline's ending has its own drawing (headline.ts): no blocks on its rows, nor on the row its cable runs along.
    const own = canvas.dataset.clear ? document.querySelector(canvas.dataset.clear)?.getBoundingClientRect() : null;
    if (own) {
      const y = Math.floor((own.top - r.top - oy) / PITCH);
      keep = { x: Math.floor((own.left - r.left - ox) / PITCH) - 1, y, w: Math.ceil(own.width / PITCH) + 2, h: Math.ceil((own.bottom - r.top - oy) / PITCH) + 1 - y };
      avoid.push(keep);
    } else keep = null;
  };
  const X = (gx: number) => (ox + gx * PITCH) * dpr;
  const Y = (gy: number) => (oy + gy * PITCH) * dpr;
  const px = (n: number) => n * dpr;

  const life = (b: Block) => b.at + b.lead + DRAW * 2 + b.hold + DRAW;
  const target = () => Math.max(3, Math.round((cols * rows * DENSITY) / 100));

  /** A new block somewhere free (a step of clear grid around it), or null. */
  const spawn = (at: number): Block | null => {
    for (let tries = 0; tries < 40; tries++) {
      // About a third are rooms with corners cut out; those run a little larger.
      const room = Math.random() < 0.35;
      const w = room ? rnd(3, Math.min(8, Math.max(3, cols - 1))) : rnd(1, Math.min(6, Math.max(1, cols - 1)));
      const h = room ? rnd(3, Math.min(5, Math.max(3, rows - 1))) : rnd(1, Math.min(4, Math.max(1, rows - 1)));
      const x = rnd(0, Math.max(0, cols - w));
      const y = rnd(0, Math.max(0, rows - h));
      const free = avoid.every((o) => x + w <= o.x || o.x + o.w <= x || y + h <= o.y || o.y + o.h <= y);
      if (!free) continue;
      const clear = blocks.every((o) => x + w + 1 <= o.x || o.x + o.w + 1 <= x || y + h + 1 <= o.y || o.y + o.h + 1 <= y);
      if (!clear) continue;
      const fill = w * h <= 2 && Math.random() < 0.5 ? "solid" : FILLS[Math.floor(Math.random() * FILLS.length)]!;
      return { x, y, w, h, cut: room ? cuts(w, h) : NONE, fill, dir: DIRS[Math.floor(Math.random() * DIRS.length)]!, at, hold: LINGER * (0.5 + Math.random()), lead: Math.random() < 0.25 ? DRAW : 0 };
    }
    return null;
  };

  const seed = (now: number) => {
    blocks = [];
    const n = target();
    // Spread the first ones out in time so the grid never empties or fills at once.
    for (let i = 0; i < n; i++) {
      const b = spawn(now - Math.random() * (DRAW * 3 + LINGER));
      if (b) blocks.push(b);
    }
  };

  const outline = (b: Block, k: number) => {
    // Traced from the top-left corner, clockwise, dot to dot.
    const pts = plan(b);
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.abs(pts[i]![0] - pts[i - 1]![0]) + Math.abs(pts[i]![1] - pts[i - 1]![1]);
    let left = k * total;
    ctx.beginPath();
    ctx.moveTo(X(pts[0]![0]), Y(pts[0]![1]));
    for (let i = 1; i < pts.length && left > 0; i++) {
      const [ax, ay] = pts[i - 1]!;
      const [bx, by] = pts[i]!;
      const len = Math.abs(bx - ax) + Math.abs(by - ay);
      const f = Math.min(1, left / len);
      ctx.lineTo(X(ax + (bx - ax) * f), Y(ay + (by - ay) * f));
      left -= len;
    }
    ctx.stroke();
  };

  /** Trace the block's plan as the current path (for clipping its fill). */
  const shape = (c: CanvasRenderingContext2D, b: Block) => {
    const pts = plan(b);
    c.beginPath();
    c.moveTo(X(pts[0]![0]), Y(pts[0]![1]));
    for (const [gx, gy] of pts.slice(1)) c.lineTo(X(gx), Y(gy));
    c.closePath();
  };

  /** The part of a block its fill covers so far, in canvas px. */
  const fillRect = (b: Block, k: number) => {
    const x0 = X(b.x);
    const y0 = Y(b.y);
    const w = px(b.w * PITCH);
    const h = px(b.h * PITCH);
    if (b.dir === "right") return [x0, y0, w * k, h] as const;
    if (b.dir === "left") return [x0 + w * (1 - k), y0, w * k, h] as const;
    if (b.dir === "down") return [x0, y0, w, h * k] as const;
    return [x0, y0 + h * (1 - k), w, h * k] as const;
  };

  /** Redraw the headline's letters in green inside the filled part of each block. */
  const tintWords = (now: number) => {
    if (!octx || !over) return;
    if (now - wordsAt > 1000) measureWords();
    octx.clearRect(0, 0, over.width, over.height);
    if (!words.length) return;
    octx.fillStyle = col.tile;
    octx.textBaseline = "alphabetic";
    for (const b of blocks) {
      const at = b.at + b.lead;
      const fill = span(now, at + DRAW * 0.8, DRAW);
      const gone = span(now, at + DRAW * 2 + b.hold, DRAW);
      if (fill <= 0 || gone >= 1) continue;
      const [fx, fy, fw, fh] = fillRect(b, fill);
      const hit = words.filter((w) => px(w.x) < fx + fw && px(w.x + w.w) > fx && px(w.y) < fy + fh && px(w.y + w.h) > fy);
      if (!hit.length) continue;
      octx.save();
      octx.globalAlpha = 1 - gone;
      octx.beginPath();
      octx.rect(fx, fy, fw, fh);
      octx.clip();
      shape(octx, b);
      octx.clip();
      for (const w of hit) {
        octx.font = w.font.replace(/(\d+(\.\d+)?)px/, (_, n) => `${parseFloat(n) * dpr}px`);
        octx.letterSpacing = w.spacing === "normal" ? "0px" : w.spacing.replace(/(-?\d+(\.\d+)?)px/, (_, n) => `${parseFloat(n) * dpr}px`);
        const m = octx.measureText(w.text);
        const asc = m.fontBoundingBoxAscent;
        const desc = m.fontBoundingBoxDescent;
        octx.fillText(w.text, px(w.x), px(w.y) + (px(w.h) - asc - desc) / 2 + asc);
      }
      octx.restore();
    }
  };

  const fillIn = (b: Block, k: number) => {
    // The fill sweeps in from one edge: left, right, top or bottom.
    const x0 = X(b.x);
    const y0 = Y(b.y);
    const w = px(b.w * PITCH);
    const h = px(b.h * PITCH);
    ctx.save();
    if (b.fill !== "dots") {
      shape(ctx, b);
      ctx.clip();
    }
    ctx.beginPath();
    if (b.dir === "right") ctx.rect(x0, y0, w * k, h);
    else if (b.dir === "left") ctx.rect(x0 + w * (1 - k), y0, w * k, h);
    else if (b.dir === "down") ctx.rect(x0, y0, w, h * k);
    else ctx.rect(x0, y0 + h * (1 - k), w, h * k);
    ctx.clip();
    if (b.fill === "wash" || b.fill === "solid") {
      ctx.globalAlpha *= b.fill === "solid" ? opacity.tint : opacity.faint;
      ctx.fillStyle = col.tile;
      ctx.fillRect(x0, y0, w, h);
    } else if (b.fill === "hatch") {
      ctx.strokeStyle = col.tile;
      ctx.globalAlpha *= opacity.disabled;
      ctx.lineWidth = px(1);
      const step = px(PITCH / 4);
      ctx.beginPath();
      for (let d = -h; d < w; d += step) {
        ctx.moveTo(x0 + d, y0 + h);
        ctx.lineTo(x0 + d + h, y0);
      }
      ctx.stroke();
    } else {
      ctx.fillStyle = col.made;
      for (let gx = b.x; gx <= b.x + b.w; gx++)
        for (let gy = b.y; gy <= b.y + b.h; gy++) {
          // Only the dots on or inside the plan: a dot belongs if any cell around it does.
          if (!inside(b, gx, gy) && !inside(b, gx - 1, gy) && !inside(b, gx, gy - 1) && !inside(b, gx - 1, gy - 1)) continue;
          ctx.beginPath();
          ctx.arc(X(gx), Y(gy), px(2), 0, Math.PI * 2);
          ctx.fill();
        }
    }
    ctx.restore();
  };

  const frame = (now: number) => {
    if (still) now = performance.now();
    if (!blocks.length) seed(still ? now - DRAW * 2 - LINGER : now);
    // Retire finished blocks; start new ones in their place, a little later.
    blocks = blocks.filter((b) => now < life(b));
    while (blocks.length < target()) {
      const b = spawn(now + Math.random() * DRAW);
      if (!b) break;
      blocks.push(b);
    }
    pulses = pulses.filter((q) => now < q.at + q.life);
    for (let tries = 0; tries < 20 && pulses.length < Math.max(2, Math.round(target() / 3)); tries++) {
      const x = rnd(0, cols);
      const y = rnd(0, rows);
      if (!avoid.every((o) => x < o.x || x > o.x + o.w || y < o.y || y > o.y + o.h)) continue;
      pulses.push({ x, y, at: now + Math.random() * DRAW * 2, reach: 1.5 + Math.random() * 1.5, life: DRAW * 2 + LINGER * (1 + Math.random()) });
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const q of pulses) {
      const k = span(now, q.at, DRAW) * (1 - span(now, q.at + q.life - DRAW, DRAW));
      if (k <= 0) continue;
      const breathe = 0.75 + 0.25 * Math.sin((now - q.at) / (LINGER / 2));
      const R = px(q.reach * PITCH) * breathe;
      const g = ctx.createRadialGradient(X(q.x), Y(q.y), 0, X(q.x), Y(q.y), R);
      g.addColorStop(0, col.made);
      g.addColorStop(1, clear(col.made));
      ctx.globalAlpha = k * opacity.faint;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(X(q.x), Y(q.y), R, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = k * opacity.muted;
      ctx.fillStyle = col.made;
      ctx.beginPath();
      ctx.arc(X(q.x), Y(q.y), px(2), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.lineCap = "square";
    ctx.lineJoin = "miter";
    for (const b of blocks) {
      // Some blocks are set out first, like a drawing: faint guides run out
      // along its edges across the hero, the block is drawn on them, and the
      // guides fade once it is in.
      if (b.lead) {
        const out = span(now, b.at, DRAW);
        const off = span(now, b.at + b.lead + DRAW * 1.5, DRAW);
        if (out > 0 && off < 1) {
          ctx.save();
          if (keep) {
            // The guides stop at the headline's ending too.
            ctx.beginPath();
            ctx.rect(0, 0, canvas.width, canvas.height);
            ctx.rect(X(keep.x), Y(keep.y), px(keep.w * PITCH), px(keep.h * PITCH));
            ctx.clip("evenodd");
          }
          ctx.globalAlpha = 1 - off;
          ctx.strokeStyle = col.guide;
          ctx.lineWidth = px(1);
          ctx.beginPath();
          for (const gy of [b.y, b.y + b.h]) {
            const c = b.x + b.w / 2;
            ctx.moveTo(X(c - (c + 1) * out), Y(gy));
            ctx.lineTo(X(c + (cols - c + 1) * out), Y(gy));
          }
          for (const gx of [b.x, b.x + b.w]) {
            const c = b.y + b.h / 2;
            ctx.moveTo(X(gx), Y(c - (c + 1) * out));
            ctx.lineTo(X(gx), Y(c + (rows - c + 1) * out));
          }
          ctx.stroke();
          ctx.restore();
        }
      }
      const at = b.at + b.lead;
      const trace = span(now, at, DRAW);
      if (trace <= 0) continue;
      const fill = span(now, at + DRAW * 0.8, DRAW);
      const gone = span(now, at + DRAW * 2 + b.hold, DRAW);
      ctx.globalAlpha = 1 - gone;
      ctx.strokeStyle = col.line;
      ctx.lineWidth = px(1);
      ctx.setLineDash(b.fill === "hatch" ? [px(4), px(2.5)] : []);
      ctx.globalAlpha = (1 - gone) * opacity.muted;
      outline(b, trace);
      ctx.setLineDash([]);
      ctx.globalAlpha = 1 - gone;
      if (fill > 0) fillIn(b, fill);
    }
    ctx.globalAlpha = 1;
    tintWords(now);
    if (!still && visible) raf = requestAnimationFrame(frame);
  };

  const go = () => {
    cancelAnimationFrame(raf);
    if (still) frame(performance.now());
    else if (visible) raf = requestAnimationFrame(frame);
  };
  measure();
  new ResizeObserver(() => {
    measure();
    blocks = [];
    pulses = [];
    go();
  }).observe(canvas);
  new IntersectionObserver(([e]) => {
    visible = !!e?.isIntersecting && !document.hidden;
    go();
  }).observe(canvas);
  document.addEventListener("visibilitychange", () => {
    visible = !document.hidden;
    go();
  });
}
