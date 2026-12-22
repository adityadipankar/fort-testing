/**
 * Opens the drafting sheets (sheets.tsx) from the homepage cards that carry
 * data-opens-sheet: the card grows into the sheet, the border is ruled, and
 * the picture plays once. Arrow keys turn the sheets, Escape closes, and focus
 * goes back to the card. Without this script a card is a plain link.
 */
import { grid, motion as ramp } from "@signal/tokens";

const ms = (v: string) => (v.endsWith("ms") ? parseFloat(v) : parseFloat(v) * 1000);
const PITCH = grid[1];
/** One column, with the border at the screen's edge: no room for a hatched margin. */
const phone = matchMedia("(max-width: 720px)");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const NS = "http://www.w3.org/2000/svg";

type Box = { x: number; y: number; w: number; h: number };
/** `words` start at the foot of their picture; `boxes` and `words` are in steps from the sheet's corner. */
type Layout = { across: number; side: number; head: number; boxes: Box[]; words: Box[]; rows: number };

/**
 * Where everything goes on a sheet `cols` by `rows` steps, in whole steps from
 * its corner: the sketch, the prices, the proposal, the client link. The
 * hatched margin is the outermost step (none on a phone). The proposal is A4,
 * which is 7 by 10, 10 by 14, 12 by 17 or 14 by 20 steps to within one
 * percent; the others are laid out to whatever box they get.
 */
function lay(cols: number, rows: number, phone: boolean): Layout {
  const lines = 2; // the most a line of text under a picture may take
  for (const [h, paper, sketch] of [[20, 14, 12], [17, 12, 10], [14, 10, 8], [10, 7, 6]] as const) {
    // Margin, headline, a step for the crosshairs, pictures, letters, words, a step to the margin, margin.
    const need = 4 + h + 1 + lines + 2;
    if (h > 10 && rows < need) continue;
    for (const side of [3, 2]) {
      const n = cols - side * 2;
      const free = n - paper - sketch - 6; // three gaps of at least two steps
      if (free < 13) continue;
      const head = rows > need + 2 ? 2 : 1;
      const top = head + 3;
      // What is left goes to the prices and the link, until they are wide enough; then to the gaps, a step each at a time.
      const wider = Math.max(0, Math.ceil((free - h * 1.5) / 3));
      const room = free - wider * 3;
      const prices = Math.floor(room / 2);
      const link = room - prices;
      const gap = 2 + wider;
      let x = side;
      const boxes = ([[sketch, h], [prices, h], [paper, h], [link, Math.ceil((link * 250) / 361)]] as const).map(([w, tall]) => {
        const b = { x, y: top + h - tall, w, h: tall }; // the shorter link stands on the shared bottom line, over its words
        x += w + gap;
        return b;
      });
      return { across: 4, side, head, boxes, words: boxes.map((b) => ({ x: b.x, y: top + h, w: b.w, h: lines })), rows: need + head - 1 };
    }
  }
  const side = phone ? 1 : cols < 22 ? 2 : 3;
  const n = cols - side * 2;
  if (n >= 16) {
    const wide = Math.min(14, n - 9);
    const link = Math.min(10, Math.ceil((wide * 250) / 361));
    const x = side;
    const x2 = side + n - wide; // both margins hold: the headline's on the left, the sheet's on the right
    const boxes = [
      { x, y: 5, w: 7, h: 10 },
      { x: x2, y: 5, w: wide, h: 10 },
      { x, y: 21, w: 7, h: 10 },
      { x: x2, y: 31 - link, w: wide, h: link },
    ];
    return { across: 2, side, head: 1, boxes, words: boxes.map((b) => ({ x: b.x, y: b.y + b.h, w: b.w, h: lines })), rows: 37 };
  }
  const w = Math.min(n, 10);
  const x = side + Math.floor((n - w) / 2);
  let y = phone ? 6 : 5;
  const boxes: Box[] = [];
  const under: Box[] = [];
  for (const [bw, bh] of [[w, 14], [w, 14], w >= 10 ? [10, 14] : [7, 10], [w, Math.ceil((w * 250) / 361)]] as [number, number][]) {
    boxes.push({ x, y, w: Math.min(bw, w), h: bh });
    under.push({ x, y: y + bh, w, h: lines });
    y += bh + lines + 4;
  }
  return { across: 1, side, head: 1, boxes, words: under, rows: y };
}

/**
 * Two pages of a proposal, the cover and the bill of materials, at one size, with two lines of text under each.
 * Landscape A4 is 10 by 7, 14 by 10, 17 by 12, 20 by 14, 24 by 17 or 28 by 20 steps to within one percent; on a
 * phone the pages are upright A5, 7 by 10.
 */
const A4: readonly [number, number][] = [[28, 20], [24, 17], [20, 14], [17, 12], [14, 10], [10, 7]];
function layPair(cols: number, rows: number, phone: boolean): Layout {
  const lines = 2;
  /** From one line of text to the next under the same page. */
  const apart = (w: number) => (w < 14 ? 6 : Math.floor(w / 2));
  const under = (b: Box): Box[] => [0, 1].map((i) => ({ x: b.x + i * apart(b.w), y: b.y + b.h, w: apart(b.w), h: lines }));
  if (!phone) {
    for (const [w, h] of A4) {
      const need = 4 + h + 1 + lines + 2;
      if (rows < need) continue;
      for (const side of [3, 2]) {
        const x = cols - side - Math.max(w, apart(w) * 2);
        if (x - side - w < 3) continue; // room for both pages' crosshairs, and a step between them
        const head = rows > need + 2 ? 2 : 1;
        const boxes = [side, x].map((at) => ({ x: at, y: head + 3, w, h }));
        return { across: 4, side, head, boxes, words: boxes.flatMap(under), rows: need + head - 1 };
      }
    }
    const side = cols < 22 ? 2 : 3;
    const [w, h] = A4.find(([pw]) => pw <= cols - side * 2)!;
    const boxes = [5, 5 + h + 6].map((y) => ({ x: side, y, w, h }));
    return { across: 1, side, head: 1, boxes, words: boxes.flatMap(under), rows: 5 + (h + 6) * 2 };
  }
  // Two lines do not fit side by side under a page this narrow, so they follow each other down the same margin.
  const boxes = [6, 26].map((y) => ({ x: 1, y, w: 7, h: 10 }));
  return { across: 1, side: 1, head: 1, boxes, words: boxes.flatMap((b) => [0, 4].map((d) => ({ x: 1, y: b.y + b.h + d, w: cols - 2, h: lines }))), rows: 46 };
}

/** Lines in steps, each drawn from its first end; and the crosshairs, one step out on every side. */
function rule(svg: SVGSVGElement, lines: [number, number, number, number][], crosses: [number, number][]) {
  const px = (v: number) => v * PITCH;
  const path = (d: string, is: string) => {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    p.setAttribute("class", is);
    p.setAttribute("pathLength", "1");
    return p;
  };
  svg.replaceChildren(
    ...lines.map(([x1, y1, x2, y2]) => path(`M${px(x1)} ${px(y1)}L${px(x2)} ${px(y2)}`, "is-line")),
    ...crosses.map(([x, y]) => path(`M${px(x - 1)} ${px(y)}H${px(x + 1)}M${px(x)} ${px(y - 1)}V${px(y + 1)}`, "is-cross")),
  );
}

/** The space a font leaves before a word's first letter, so the letter's own edge can stand on a line. */
const pen = document.createElement("canvas").getContext("2d");
function bearing(e: HTMLElement, first: string) {
  if (!pen) return 0;
  const { fontWeight, fontSize, fontFamily } = getComputedStyle(e);
  pen.font = `${fontWeight} 1000px ${fontFamily}`; // large, for whole pixels to be fine enough
  return (-pen.measureText(first).actualBoundingBoxLeft * parseFloat(fontSize)) / 1000;
}
/** Hangs a line of text, or two, so the first letter of each stands with its edge on the ruled line. */
function hang(li: HTMLElement) {
  const e = li.querySelector<HTMLElement>("h3")!;
  li.style.removeProperty("--lead");
  li.style.removeProperty("--first");
  const text = e.firstChild as Text;
  const at = document.createRange();
  const top = (i: number) => (at.setStart(text, i), at.setEnd(text, i + 1), at.getBoundingClientRect().top);
  const starts = Array.from(text.data.matchAll(/\S+/g), (m) => m.index);
  const second = starts.find((i) => top(i) > top(0) + 1);
  const first = bearing(e, text.data[0]!);
  const rest = second === undefined ? first : bearing(e, text.data[second]!);
  li.style.setProperty("--lead", `${-rest}px`);
  li.style.setProperty("--first", `${rest - first}px`);
}

const sheet = document.querySelector<HTMLDialogElement>("dialog.sheet");
if (sheet) {
  const page = sheet.querySelector<HTMLElement>(".sheet-page")!;
  const bodies = Array.from(sheet.querySelectorAll<HTMLElement>(".sheet-body"));
  const back = sheet.querySelector<HTMLButtonElement>(".is-back")!;
  const next = sheet.querySelector<HTMLButtonElement>(".is-next")!;
  const name = sheet.querySelector<HTMLElement>(".sheet-block b")!;
  const number = sheet.querySelector<HTMLElement>(".sheet-block i")!;
  let opener: HTMLElement | null = null;
  let at = 0;
  let across = 4;
  let closing = false;
  let watch: IntersectionObserver | undefined;

  const rootOf = (f: HTMLIFrameElement) => f.contentDocument?.documentElement;
  /** Ready once the piece is parsed and its fonts are in, but never held up by a slow font. */
  const loaded = async (f: HTMLIFrameElement) => {
    const parsed = () => f.contentDocument?.URL !== "about:blank" && f.contentDocument?.readyState !== "loading" && !!f.contentDocument?.querySelector(".fit");
    while (!parsed()) await new Promise((r) => setTimeout(r, ms(ramp.instant)));
    await Promise.race([f.contentDocument!.fonts.ready, new Promise((r) => setTimeout(r, ms(ramp.draw)))]);
  };
  /** When each piece moves, after the sketch starts; the proposal and the link land as whole objects. */
  const LANDS: Record<string, number> = { "is-proposal": 2700, "is-link": 3500 };
  /** How long the plain pages are read before the sweep, and how long it takes, in ms. */
  const SWEEP = { wait: 900, lasts: 3200 };
  let timers: number[] = [];
  const start = (f: HTMLIFrameElement) => {
    const root = rootOf(f);
    const piece = f.parentElement!;
    if (!root) return;
    if (piece.closest("[data-swept]")) {
      // One line crosses both pages at one speed; stacked, it crosses each as it comes into view.
      const all = Array.from(piece.parentElement!.children, (p) => p.getBoundingClientRect());
      const left = Math.min(...all.map((p) => p.left));
      const wide = across < 4 ? all[0]!.width : Math.max(...all.map((p) => p.right)) - left;
      const me = piece.getBoundingClientRect();
      root.style.setProperty("--at", `${SWEEP.wait + (across < 4 ? 0 : (SWEEP.lasts * (me.left - left)) / wide)}ms`);
      root.style.setProperty("--for", `${(SWEEP.lasts * me.width) / wide}ms`);
    } else if (across < 4) root.style.setProperty("--at", "0s");
    else root.style.removeProperty("--at");
    root.classList.remove("wait", "play");
    piece.classList.remove("is-landing");
    void root.offsetWidth;
    const lands = Object.entries(LANDS).find(([is]) => piece.classList.contains(is))?.[1];
    if (lands === undefined) return root.classList.add("play");
    timers.push(
      window.setTimeout(
        () => {
          piece.classList.remove("is-waiting");
          piece.classList.add("is-landing");
        },
        across < 4 ? 0 : lands,
      ),
    );
  };

  /** Runs the sheet's picture from the start, once everything in it has loaded. */
  const play = async (body: HTMLElement) => {
    watch?.disconnect();
    for (const t of timers.splice(0)) clearTimeout(t);
    for (const p of Array.from(sheet.querySelectorAll(".sheet-piece"))) p.classList.remove("is-waiting", "is-landing");
    const frames = Array.from(body.querySelectorAll("iframe"));
    if (!frames.length || calm.matches) return;
    body.classList.add("is-loading");
    await Promise.all(frames.map(async (f) => {
        f.loading = "eager";
        await loaded(f);
        const piece = f.parentElement!;
        if (Object.keys(LANDS).some((is) => piece.classList.contains(is))) piece.classList.add("is-waiting");
        else rootOf(f)?.classList.add("wait");
      }));
    body.classList.remove("is-loading");
    if (!sheet.open || bodies[at] !== body) return;
    if (across === 4) return frames.forEach(start);
    watch = new IntersectionObserver(
      (seen) => {
        for (const e of seen) {
          if (!e.isIntersecting) continue;
          watch?.unobserve(e.target);
          start(e.target.querySelector("iframe")!);
        }
      },
      { root: page, threshold: 0.3 },
    );
    for (const f of frames) watch.observe(f.parentElement!);
  };

  /** Puts the open sheet's pictures and words on the dots, and rules the lines along them. */
  const draw = () => {
    const body = bodies[at]!;
    const cols = Math.round(sheet.offsetWidth / PITCH);
    const rows = Math.round(sheet.offsetHeight / PITCH);
    // The border, past each corner by one dot.
    rule(
      sheet.querySelector<SVGSVGElement>(".sheet-frame")!,
      [[-1, 0, cols + 1, 0], [cols, -1, cols, rows + 1], [cols + 1, rows, -1, rows], [0, rows + 1, 0, -1]],
      [[0, 0], [cols, 0], [cols, rows], [0, rows]],
    );
    // The headline keeps to one line: a size down where it would not fit.
    const title = body.querySelector<HTMLElement>("h2")!;
    title.classList.remove("is-tight");
    title.classList.toggle("is-tight", title.offsetHeight > 2 * PITCH);
    const pieces = Array.from(body.querySelectorAll<HTMLElement>(".sheet-piece"));
    sheet.classList.toggle("is-stacked", phone.matches);
    if (!pieces.length) {
      body.style.setProperty("--side", phone.matches ? "1" : "3");
      body.style.setProperty("--head", phone.matches ? "1" : "2");
      return;
    }
    const l = ("swept" in body.dataset ? layPair : lay)(cols, rows, phone.matches);
    across = l.across;
    sheet.classList.toggle("is-stacked", across < 4);
    const put = (e: HTMLElement, b: Box) => {
      for (const k of ["x", "y", "w", "h"] as const) e.style.setProperty(`--${k}`, String(b[k]));
    };
    pieces.forEach((e, i) => put(e, l.boxes[i]!));
    const words = Array.from(body.querySelectorAll<HTMLElement>(".sheet-points li"));
    words.forEach((e, i) => put(e, l.words[i]!));
    for (const k of ["rows", "side", "head"] as const) body.style.setProperty(`--${k}`, String(l[k]));
    words.forEach(hang);
    // The rows the letter is centred on and its words stand on, under the picture. The roomiest that clears the title
    // block and the border: only a short sheet comes down to the last, half a row off the dots.
    const block = { x: cols - 7, y: rows - 3 };
    const margin = phone.matches ? 0 : PITCH;
    for (const [mark, base] of [[1, 3], [0.5, 2], [0.5, 1.5]] as const) {
      body.style.setProperty("--mark", String(mark));
      body.style.setProperty("--base", String(base));
      const clear = words.every((e) => {
        const text = e.querySelector<HTMLElement>("h3")!;
        const foot = e.offsetTop + margin + text.offsetTop + text.offsetHeight;
        const under = e.offsetLeft + text.offsetLeft + text.offsetWidth > block.x * PITCH;
        return foot <= (under ? block.y : rows - 1) * PITCH;
      });
      if (across < 4 || clear) break;
    }
    // One line along each level the pictures share, from the first to the last; one down each side of each picture.
    const levels = new Map<number, [number, number]>();
    const lines: [number, number, number, number][] = [];
    const meet: [number, number][] = [];
    for (const b of l.boxes) {
      for (const y of [b.y, b.y + b.h]) {
        const [from, to] = levels.get(y) ?? [b.x, b.x + b.w];
        levels.set(y, [Math.min(from, b.x), Math.max(to, b.x + b.w)]);
      }
      for (const x of [b.x, b.x + b.w]) {
        lines.push([x, b.y - 1, x, b.y + b.h + 1]);
        meet.push([x, b.y], [x, b.y + b.h]);
      }
    }
    // The left margin of each line of text, from its picture down to the border, or to the title block where that is in
    // the way. Where the pictures stack it ends with the text.
    for (const w of l.words) lines.push([w.x, w.y, w.x, across < 4 ? w.y + 2 + w.h : w.x >= block.x ? block.y : rows - 1]);
    for (const [y, [from, to]] of levels) lines.unshift([from - 1, y, to + 1, y]);
    rule(body.querySelector<SVGSVGElement>(".sheet-draft")!, lines, meet);
  };

  const turn = (n: number, focus = true) => {
    at = (n + bodies.length) % bodies.length; // past the last sheet comes the first
    const body = bodies[at]!;
    bodies.forEach((b) => (b.hidden = b !== body));
    page.scrollTop = 0;
    name.textContent = body.dataset.name ?? "";
    number.textContent = String(at + 1);
    draw();
    sheet.setAttribute("aria-labelledby", body.getAttribute("aria-labelledby")!);
    if (focus) body.querySelector("h2")?.focus({ preventScroll: true });
    void play(body);
  };

  /** Only the sheet moves while it is open: the page's own loops wait for it to close. */
  let resume: (() => void)[] = [];
  const hush = () => {
    const videos = Array.from(document.querySelectorAll("video")).filter((v) => !v.paused);
    const loops = Array.from(document.querySelectorAll<HTMLIFrameElement>(".product-shot iframe")).flatMap((f) => f.contentDocument?.getAnimations() ?? []);
    for (const v of videos) v.pause();
    for (const l of loops) l.pause();
    resume = [...videos.map((v) => () => void v.play().catch(() => {})), ...loops.map((l) => () => l.play())];
  };

  /** The sheet's lines fall on the page's own dots: across by the CSS, down by where the page is scrolled. */
  let was = 0;
  const settle = () => {
    was = scrollY;
    const to = Math.round(scrollY / PITCH) * PITCH;
    if (to <= document.documentElement.scrollHeight - innerHeight) scrollTo({ top: to, behavior: "instant" });
  };
  const place = () => sheet.style.setProperty("--dot", `${(PITCH - (scrollY % PITCH)) % PITCH}px`);

  /** From the card's place to the sheet's own, as a window that widens. */
  const grow = (reverse: boolean) => {
    const from = opener?.closest(".step")?.getBoundingClientRect();
    const to = sheet.getBoundingClientRect();
    if (!from || calm.matches) return Promise.resolve();
    const inset = [from.top - to.top, to.right - from.right, to.bottom - from.bottom, from.left - to.left].map((v) => `${Math.max(0, v)}px`).join(" ");
    const frames = [{ clipPath: `inset(${inset})`, opacity: 0.6 }, { clipPath: "inset(0px)", opacity: 1 }];
    const a = sheet.animate(reverse ? frames.reverse() : frames, {
      duration: ms(ramp.slow) * (reverse ? 1 : 1.5),
      easing: "cubic-bezier(0.33, 0, 0, 1)",
      fill: reverse ? "forwards" : "none",
    });
    return a.finished.then(() => a, () => a);
  };

  const open = async (from: HTMLElement, slug: string) => {
    opener = from;
    closing = false;
    if (!phone.matches) settle();
    place();
    document.documentElement.classList.add("has-sheet");
    sheet.classList.remove("is-ruled");
    hush();
    sheet.showModal();
    turn(Math.max(0, bodies.findIndex((b) => b.dataset.sheet === slug)));
    await grow(false);
    sheet.classList.add("is-ruled");
  };
  const close = async () => {
    if (closing || !sheet.open) return;
    closing = true;
    sheet.classList.remove("is-ruled");
    const a = await grow(true);
    sheet.close();
    if (a) a.cancel();
  };

  for (const card of Array.from(document.querySelectorAll<HTMLAnchorElement>("a[data-opens-sheet]"))) {
    card.setAttribute("aria-haspopup", "dialog");
    // The pictures are fetched when the card comes into view, so the sheet opens ready.
    new IntersectionObserver((seen, io) => {
      if (!seen.some((e) => e.isIntersecting)) return;
      io.disconnect();
      for (const f of Array.from(sheet.querySelectorAll("iframe"))) f.loading = "eager";
    }).observe(card);
    card.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab still gets the page
      e.preventDefault();
      void open(card, card.dataset.opensSheet ?? "");
    });
  }
  back.addEventListener("click", () => turn(at - 1, false));
  next.addEventListener("click", () => turn(at + 1, false));
  sheet.querySelector(".sheet-close")!.addEventListener("click", () => void close());
  sheet.addEventListener("cancel", (e) => {
    e.preventDefault();
    void close();
  });
  // A click on the page around the sheet.
  sheet.addEventListener("click", (e) => {
    const r = sheet.getBoundingClientRect();
    if (e.detail && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) void close();
  });
  sheet.addEventListener("close", () => {
    watch?.disconnect();
    sheet.classList.remove("is-ruled");
    document.documentElement.classList.remove("has-sheet");
    if (!phone.matches) scrollTo({ top: was, behavior: "instant" });
    for (const go of resume.splice(0)) go();
    opener?.focus({ preventScroll: true });
  });
  sheet.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      if (e.metaKey || e.altKey || e.ctrlKey) return;
      e.preventDefault();
      return turn(at + (e.key === "ArrowRight" ? 1 : -1), false);
    }
    if (e.key !== "Tab") return;
    // Tab goes round the sheet's own buttons, never out to the browser's bars.
    const stops = Array.from(sheet.querySelectorAll<HTMLElement>("button"));
    const i = stops.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    stops[(i + (e.shiftKey ? (i < 0 ? 0 : -1) : 1) + stops.length) % stops.length]!.focus();
  });
  addEventListener("resize", () => {
    if (!sheet.open) return;
    place();
    draw();
  });
}
