/**
 * Opens the drafting sheets (sheets.tsx) from the homepage cards that carry
 * data-opens-sheet: the card grows into the sheet, the border is ruled, and
 * the picture plays once. Arrow keys turn the sheets, Escape closes, and focus
 * goes back to the card. The open sheet is in the address (/#speed): a refresh
 * or a shared link opens it again, and Back closes it. Without this script a
 * card is a plain link.
 */
import { grid, motion as ramp } from "@signal/tokens";
import { around, block as corner, layFour, layPair, READ, SHAPES, type Box } from "./sheet-layout";

const ms = (v: string) => (v.endsWith("ms") ? parseFloat(v) : parseFloat(v) * 1000);
const PITCH = grid[1];
/** One column, with the border at the screen's edge: no room for a hatched margin. */
const phone = matchMedia("(max-width: 720px)");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const NS = "http://www.w3.org/2000/svg";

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
  const about = sheet.querySelector<HTMLAnchorElement>(".sheet-block a")!;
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
    unit();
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

  /** The price list is set in the text size the Client link window has beside it, whatever its own box. */
  const unit = () => {
    const link = sheet.querySelector<HTMLElement>(".sheet-piece.is-link");
    const prices = sheet.querySelector<HTMLIFrameElement>(".sheet-piece.is-prices > iframe");
    if (link?.offsetWidth && prices) rootOf(prices)?.style.setProperty("--unit", String(Math.max(READ, link.offsetWidth / 361)));
  };

  sheet.querySelector(".is-prices > iframe")?.addEventListener("load", unit);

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
    // Every headline is measured, and all take the size and the rows of the longest, so nothing jumps between sheets.
    const all = bodies.map((b) => b.querySelector<HTMLElement>("h2")!);
    const tall = () => Math.max(...all.map((h) => h.offsetHeight)) / PITCH;
    const as = (is: string) => all.forEach((h) => h.classList.add(is));
    /** The rows a headline takes from `side`: one line where a size down makes it so, and lines a step apart where it wraps. */
    const title = (side: number) => {
      bodies.forEach((b) => ((b.hidden = false), b.style.setProperty("--side", String(side))));
      all.forEach((h) => h.classList.remove("is-tight", "is-wrapped", "is-long"));
      if (!phone.matches && tall() > 2) as("is-tight");
      if (!phone.matches && tall() > 2) as("is-wrapped");
      if (phone.matches && tall() > 4) as("is-long");
      const rows = Math.max(2, Math.ceil(tall()));
      bodies.forEach((b) => (b.hidden = b !== body));
      return rows;
    };
    const pieces = Array.from(body.querySelectorAll<HTMLElement>(".sheet-piece"));
    sheet.classList.toggle("is-stacked", phone.matches);
    if (!pieces.length) {
      const l = layFour({ cols, rows, phone: phone.matches, title });
      title(l.side);
      body.style.setProperty("--head", String(l.head));
      return;
    }
    const size = { cols, rows, phone: phone.matches, title };
    const l = "swept" in body.dataset ? layPair(size) : layFour(size, SHAPES[body.dataset.sheet!]);
    title(l.side);
    across = l.across;
    sheet.classList.toggle("is-stacked", l.bar);
    const put = (e: HTMLElement, b: Box) => {
      for (const k of ["x", "y", "w", "h"] as const) e.style.setProperty(`--${k}`, String(b[k]));
    };
    pieces.forEach((e, i) => put(e, l.pics[i]!));
    unit();
    const words = Array.from(body.querySelectorAll<HTMLElement>(".sheet-points li"));
    words.forEach((e, i) => put(e, l.words[i]!));
    for (const k of ["rows", "side", "head"] as const) body.style.setProperty(`--${k}`, String(l[k]));
    words.forEach(hang);
    const block = corner(cols, rows);
    body.style.setProperty("--mark", String(l.mark[0]));
    body.style.setProperty("--base", String(l.mark[1]));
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
    for (const w of l.words) lines.push([w.x, w.y, w.x, l.bar ? w.y + 2 + w.h : w.x >= block.x ? block.y : rows - 1]);
    for (const [y, [from, to]] of levels) lines.unshift([from - 1, y, to + 1, y]);
    rule(body.querySelector<SVGSVGElement>(".sheet-draft")!, lines, meet);
  };

  const turn = (n: number, focus = true) => {
    at = around(n, bodies.length);
    const body = bodies[at]!;
    // Hiding the sheet that holds the focus would drop it out of the dialog.
    const lost = bodies.some((b) => b !== body && b.contains(document.activeElement));
    bodies.forEach((b) => (b.hidden = b !== body));
    page.scrollTop = 0;
    name.textContent = body.dataset.name ?? "";
    about.hidden = !body.dataset.page;
    about.href = body.dataset.page ?? "";
    about.textContent = body.dataset.more ?? "";
    number.textContent = String(at + 1);
    draw();
    sheet.setAttribute("aria-labelledby", body.getAttribute("aria-labelledby")!);
    if (focus || lost) body.querySelector("h2")?.focus({ preventScroll: true });
    if (named() !== at) history.replaceState(history.state, "", `#${body.dataset.sheet}`);
    void play(body);
  };

  /** The sheet the address names, or -1. */
  const named = () => bodies.findIndex((b) => `#${b.dataset.sheet}` === location.hash);

  /** Only the sheet moves while it is open: the page's own loops wait for it to close. */
  let resume: (() => void)[] = [];
  const hush = () => {
    const videos = Array.from(document.querySelectorAll("video")).filter((v) => !v.paused);
    const loops = Array.from(document.querySelectorAll<HTMLIFrameElement>(".product-shot iframe, .cable-band iframe")).flatMap((f) => f.contentDocument?.getAnimations() ?? []);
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

  const open = async (from: HTMLElement | null, slug: string, still = false) => {
    opener = from;
    closing = false;
    if (!phone.matches) settle();
    place();
    document.documentElement.classList.add("has-sheet");
    sheet.classList.remove("is-ruled");
    hush();
    sheet.showModal();
    turn(Math.max(0, bodies.findIndex((b) => b.dataset.sheet === slug)));
    if (!still) await grow(false);
    if (sheet.open && !closing) sheet.classList.add("is-ruled");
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
      for (const f of Array.from(sheet.querySelectorAll<HTMLIFrameElement>(`[data-sheet="${card.dataset.opensSheet}"] iframe`))) f.loading = "eager";
    }).observe(card);
    card.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab still gets the page
      e.preventDefault();
      if (sheet.open) return;
      history.pushState({ sheet: true }, "", `#${card.dataset.opensSheet}`);
      void open(card, card.dataset.opensSheet ?? "");
    });
  }
  /** Follows the address: on arrival, and on Back and Forward. */
  const follow = (arriving: boolean) => {
    const n = named();
    if (n < 0) return void close();
    if (sheet.open) return n === at ? undefined : turn(n, false);
    const slug = bodies[n]!.dataset.sheet!;
    const card = document.querySelector<HTMLElement>(`a[data-opens-sheet="${slug}"]`);
    if (arriving) card?.scrollIntoView({ block: "center", behavior: "instant" });
    void open(card, slug, arriving);
  };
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
    // Closed here, not by Back: the address goes back too, or loses the name if the visit began on the sheet.
    if (named() >= 0) {
      if (history.state?.sheet) history.back();
      else history.replaceState(null, "", location.pathname + location.search);
    }
    opener?.focus({ preventScroll: true });
  });
  // On the document: a click on the drawing leaves the focus on nothing, and the arrows still turn the sheets.
  document.addEventListener("keydown", (e) => {
    if (!sheet.open) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      if (e.metaKey || e.altKey || e.ctrlKey) return;
      e.preventDefault();
      return turn(at + (e.key === "ArrowRight" ? 1 : -1), false);
    }
    if (e.key !== "Tab") return;
    // Tab goes round the sheet's own buttons and link, never out to the browser's bars.
    const stops = Array.from(sheet.querySelectorAll<HTMLElement>("button, .sheet-block a"));
    const i = stops.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    stops[(i + (e.shiftKey ? (i < 0 ? 0 : -1) : 1) + stops.length) % stops.length]!.focus();
  });
  addEventListener("popstate", () => follow(false));
  addEventListener("resize", () => {
    if (!sheet.open) return;
    place();
    draw();
  });
  follow(true);
}
