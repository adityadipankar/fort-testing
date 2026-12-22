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
    // Margin, headline, a step for the crosshairs, pictures, crosshairs, words, title block, margin. The last
    // line is short, so the title block may start beside where a second one would be.
    const need = 4 + h + 1 + lines + 2;
    if (h > 10 && rows < need) continue;
    for (const side of [3, 2]) {
      const n = cols - side * 2;
      const free = n - paper - sketch - 6; // three gaps of at least two steps
      if (free < 13) continue;
      const head = rows > need ? 2 : 1;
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
      return { across: 4, side, head, boxes, words: boxes.map((b, i) => ({ x: b.x, y: top + h + 1, w: b.w + (i < 3 ? 1 : 0), h: lines })), rows: need + head - 1 };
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
      { x, y: 20, w: 7, h: 10 },
      { x: x2, y: 30 - link, w: wide, h: link },
    ];
    return { across: 2, side, head: 1, boxes, words: boxes.map((b, i) => ({ x: b.x, y: i < 2 ? 16 : 31, w: i % 2 ? b.w : b.w + 1, h: lines })), rows: 35 };
  }
  const w = Math.min(n, 10);
  const x = side + Math.floor((n - w) / 2);
  let y = phone ? 6 : 5;
  const boxes: Box[] = [];
  const under: Box[] = [];
  for (const [bw, bh] of [[w, 14], [w, 14], w >= 10 ? [10, 14] : [7, 10], [w, Math.ceil((w * 250) / 361)]] as [number, number][]) {
    boxes.push({ x, y, w: Math.min(bw, w), h: bh });
    under.push({ x, y: y + bh + 1, w, h: lines });
    y += bh + lines + 3;
  }
  return { across: 1, side, head: 1, boxes, words: under, rows: y };
}

/**
 * Two landscape A4 pages, which are 7 by 5, 10 by 7, 14 by 10, 17 by 12, 20 by 14, 24 by 17 or 28 by 20 steps to
 * within one percent: the cover, then the bill of materials. Side by side the bill of materials comes first and is as
 * large as fits, since its logos are small; the cover and the four lines share the column beside it.
 */
const A4: readonly [number, number][] = [[28, 20], [24, 17], [20, 14], [17, 12], [14, 10], [10, 7], [7, 5]];
function layPair(cols: number, rows: number, phone: boolean): Layout {
  const lines = 4;
  // A step between the cover and the lines, unless the sheet is too short for one.
  for (const air of [1, 0]) {
    for (const [w, h] of A4) {
      if (phone || h < 10) continue;
      // The roomiest way first: a wide margin and space under the headline, then without either.
      for (const [side, head, top] of [[3, 2, 5], [3, 1, 3], [2, 1, 3]] as const) {
        if (rows < top + h + 2) continue;
        const beside = cols - side * 2 - w - 3;
        const fits = (last: number) => A4.find(([cw, ch]) => cw >= 10 && cw <= beside && top + ch + air + lines <= last);
        const over = rows - 3; // the title block starts here
        const cover = fits(Math.min(top + h, over)) ?? fits(over);
        if (!cover) continue;
        const [cw, ch] = cover;
        const x = cols - side - cw;
        const from = top + ch + air;
        const step = from + lines * 2 <= Math.min(top + h, over) ? 2 : 1;
        return {
          across: 4, side, head,
          boxes: [{ x, y: top, w: cw, h: ch }, { x: side, y: top, w, h }],
          words: [0, 1, 2, 3].map((i) => ({ x, y: from + i * step, w: cw, h: 1 })),
          rows: Math.max(top + h, from + lines * step) + 1,
        };
      }
    }
  }
  const side = phone ? 1 : cols < 22 ? 2 : 3;
  const [w, h] = A4.find(([pw]) => pw <= cols - side * 2)!;
  const words = (y: number) => [0, 1].map((i) => ({ x: side, y: y + i * 2, w: cols - side * 2, h: 2 }));
  const top = phone ? 6 : 5;
  const second = top + h + 6;
  return { across: 1, side, head: 1, boxes: [{ x: side, y: top, w, h }, { x: side, y: second, w, h }], words: [...words(top + h + 1), ...words(second + h + 1)], rows: second + h + 6 };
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
    const drafted = "drafted" in body.dataset;
    // The border, past each corner by one dot.
    rule(
      sheet.querySelector<SVGSVGElement>(".sheet-frame")!,
      [[-1, 0, cols + 1, 0], [cols, -1, cols, rows + 1], [cols + 1, rows, -1, rows], [0, rows + 1, 0, -1]],
      drafted ? [[0, 0], [cols, 0], [cols, rows], [0, rows]] : [],
    );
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
    Array.from(body.querySelectorAll<HTMLElement>(".sheet-points li")).forEach((e, i) => put(e, l.words[i]!));
    for (const k of ["rows", "side", "head"] as const) body.style.setProperty(`--${k}`, String(l[k]));
    if (!drafted) return;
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
    for (const [y, [from, to]] of levels) lines.unshift([from - 1, y, to + 1, y]);
    rule(body.querySelector<SVGSVGElement>(".sheet-draft")!, lines, meet);
  };

  const turn = (n: number, focus = true) => {
    if (n < 0 || n >= bodies.length) return;
    at = n;
    const body = bodies[n]!;
    bodies.forEach((b) => (b.hidden = b !== body));
    page.scrollTop = 0;
    name.textContent = body.dataset.name ?? "";
    number.textContent = String(n + 1);
    sheet.classList.toggle("is-drafted", "drafted" in body.dataset);
    draw();
    sheet.setAttribute("aria-labelledby", body.getAttribute("aria-labelledby")!);
    back.setAttribute("aria-disabled", String(n === 0));
    next.setAttribute("aria-disabled", String(n === bodies.length - 1));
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
