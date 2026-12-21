/**
 * The homepage hero plays the splash of Rigg Survey and the Mac app on the
 * page's own dot grid: dots arrive row by row, four guides are ruled along the
 * R's edges, the R is traced and filled, the guides and dots go, and the name
 * appears. The R sits with its edges on lines of the page grid, so the dots
 * drawn here land exactly on the faint dots of the background.
 * Visitors who ask for reduced motion get the finished mark at once.
 */
import { grid, motion as ramp, opacity } from "@signal/tokens";
import { startLiving } from "./living";

const ms = (v: string) => (v.endsWith("ms") ? parseFloat(v) : parseFloat(v) * 1000);
const m = Object.fromEntries(Object.entries(ramp).map(([k, v]) => [k, ms(v)])) as { [K in keyof typeof ramp]: number };

type Beat = readonly [number, number];
/** The same beats as the splash (apps/desktop/src/splash-timeline.ts). */
const BEAT = {
  rows: [0, m.spin],
  guides: [m.spin - m.normal, m.spin + m.normal * 2],
  trace: [m.spin + m.slow * 2 + m.normal, m.spin + m.slow * 2 + m.normal + m.draw],
  guidesOut: [m.spin + m.slow * 2 + m.normal + m.draw, m.spin + m.slow * 3 + m.normal + m.draw],
  fill: [m.spin + m.slow * 2 + m.normal + m.draw, m.spin * 2 + m.slow * 2 + m.normal + m.draw],
  gridOut: [m.spin + m.slow * 3 + m.normal + m.draw, m.spin * 2 + m.slow * 3 + m.normal + m.draw],
  word: [m.spin * 2 + m.slow * 2 + m.normal + m.draw, m.spin * 3 + m.slow * 2 + m.normal + m.draw],
} as const satisfies Record<string, Beat>;
const TOTAL = BEAT.word[1];

/** Where the R starts in the mark's 24-unit box, and how far it spans (3 to 21). */
const EDGE = 3;
const SPAN = 21 - EDGE;
const PITCH = grid[1];

const NS = "http://www.w3.org/2000/svg";
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (v: number) => (v < 0.5 ? 2 * v * v : 1 - (-2 * v + 2) ** 2 / 2);
const during = (t: number, [a, b]: Beat, ease = (v: number) => v) => ease(clamp((t - a) / (b - a)));

const hero = document.querySelector<HTMLElement>(".hero");
const stage = document.querySelector<SVGSVGElement>(".hero-stage");
const mark = document.querySelector<SVGSVGElement>(".hero-mark");
const trace = document.querySelector<SVGPathElement>(".hero-mark-trace");
const fill = document.querySelector<SVGPathElement>(".hero-mark-fill");
const word = document.querySelector<SVGSVGElement>(".hero-word");

if (hero && stage && mark && trace && fill && word) {
  const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    return e;
  };
  let rows: SVGGElement[] = [];
  let guides: SVGPathElement[] = [];
  let dots: SVGGElement;
  let rules: SVGGElement;

  const layout = () => {
    const box = hero.getBoundingClientRect();
    const r = mark.getBoundingClientRect();
    const unit = r.width / 24;
    const width = box.width;
    const height = box.height;
    stage.setAttribute("viewBox", `0 0 ${width} ${height}`);
    stage.replaceChildren();
    // The R's top-left corner, in the hero's own coordinates: a dot of the page grid.
    const ox = r.left - box.left + EDGE * unit;
    const oy = r.top - box.top + EDGE * unit;
    const span = SPAN * unit;
    dots = el("g", {});
    const xs: number[] = [];
    for (let x = ox - Math.floor(ox / PITCH) * PITCH; x <= width; x += PITCH) xs.push(x);
    rows = [];
    for (let y = oy - Math.floor(oy / PITCH) * PITCH; y <= height; y += PITCH) {
      const row = el("g", {});
      for (const x of xs) row.append(el("circle", { cx: x, cy: y, r: 1.5, fill: "currentColor" }));
      rows.push(row);
      dots.append(row);
    }
    // Down the R's left and right edges, then across its top and bottom.
    rules = el("g", {});
    guides = [`M${ox} 0 V${height}`, `M${ox + span} 0 V${height}`, `M0 ${oy} H${width}`, `M0 ${oy + span} H${width}`].map((d) => {
      const p = el("path", { d, stroke: "currentColor", "stroke-width": 1, fill: "none", pathLength: 1, "stroke-dasharray": "1 1" });
      rules.append(p);
      return p;
    });
    stage.append(dots, rules);
  };

  const frame = (t: number) => {
    rows.forEach((row, i) => {
      const s0 = BEAT.rows[0] + ((BEAT.rows[1] - BEAT.rows[0]) * i) / Math.max(1, rows.length - 1);
      const up = clamp((t - s0) / m.normal);
      const settle = clamp((t - s0 - m.normal) / m.slow);
      row.setAttribute("opacity", String(t < s0 + m.normal ? up : 1 - (1 - opacity.muted) * settle));
    });
    const step = (BEAT.guides[1] - BEAT.guides[0]) / guides.length;
    guides.forEach((p, i) => {
      const a = BEAT.guides[0] + step * i;
      p.setAttribute("stroke-dashoffset", String(1 - during(t, [a, a + m.slow + m.normal], easeInOut)));
    });
    rules.setAttribute("opacity", String(opacity.disabled * (1 - during(t, BEAT.guidesOut))));
    dots.setAttribute("opacity", String(1 - during(t, BEAT.gridOut)));
    trace.style.strokeDashoffset = String(1 - during(t, BEAT.trace, easeInOut));
    trace.style.strokeOpacity = String(t < BEAT.fill[0] ? 1 : 1 - during(t, BEAT.fill));
    fill.style.fillOpacity = String(during(t, BEAT.fill));
    word.style.opacity = String(during(t, BEAT.word));
    word.style.transform = `translateX(${(1 - during(t, BEAT.word, easeInOut)) * -grid.half}px)`;
  };

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) {
    hero.classList.remove("is-playing");
  } else {
    layout();
    const start = performance.now();
    const tick = () => {
      const t = performance.now() - start;
      frame(t);
      if (t < TOTAL) requestAnimationFrame(tick);
      else {
        hero.classList.remove("is-playing");
        stage.replaceChildren();
      }
    };
    tick();
  }
}

/**
 * The hero's two columns sit on the page's guide lines. The shorter one is
 * centred on the taller one, rounded to whole grid steps so it stays on them.
 */
function snapHero() {
  const g = document.querySelector<HTMLElement>(".hero-grid");
  if (!g) return;
  const a = g.children[0] as HTMLElement | undefined;
  const b = g.children[1] as HTMLElement | undefined;
  if (!a || !b) return;
  const pitch = grid[1];
  const tight = Array.from(g.querySelectorAll<HTMLElement>(".hero-title, .lede"));
  const fit = () => {
    // The headline and lede are set at their own (tight) line heights, a few
    // pixels off the grid: pad each to the next step so what follows is on it.
    for (const el of tight) {
      el.style.removeProperty("padding-bottom");
      const h = el.offsetHeight;
      el.style.paddingBottom = `${Math.ceil(h / pitch) * pitch - h}px`;
    }
    g.style.removeProperty("--hero-shift");
    a.classList.remove("is-taller");
    b.classList.remove("is-taller");
    if (getComputedStyle(g).gridTemplateColumns.split(" ").length < 2) {
      // One column: centre the copy block between the logo line and the hero's foot, snapped to the grid.
      const hero = g.closest<HTMLElement>(".hero");
      const logo = document.querySelector<HTMLElement>(".hero-logo");
      if (!hero || !logo) return;
      a.style.setProperty("--copy-top", "0px");
      const line = logo.getBoundingClientRect().bottom - pitch / 2;
      const end = hero.getBoundingClientRect().bottom;
      const top = a.getBoundingClientRect().top;
      const want = line + Math.round((end - line - a.offsetHeight) / 2 / pitch) * pitch;
      a.style.setProperty("--copy-top", `${Math.max(0, want - top)}px`);
      return;
    }
    const [ha, hb] = [a.offsetHeight, b.offsetHeight];
    (ha >= hb ? a : b).classList.add("is-taller");
    g.style.setProperty("--hero-shift", `${Math.max(0, Math.round(Math.abs(ha - hb) / 2 / pitch)) * pitch}px`);
  };
  fit();
  addEventListener("resize", fit);
  addEventListener("load", fit);
}
snapHero();

/**
 * Product cards that open into a story (Stripe-style): the story unfolds in
 * the products section, under the cards, pushing the rest of the page down.
 * The card stays selected while it is open; clicking it again, the close
 * button or Escape folds it away.
 */
function productStories() {
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>(".step-open"));
  const panelOf = (b: HTMLButtonElement) => document.getElementById(b.getAttribute("aria-controls") ?? "");
  let current: HTMLButtonElement | null = null;

  const set = (b: HTMLButtonElement, open: boolean) => {
    const panel = panelOf(b);
    if (!panel) return;
    b.setAttribute("aria-expanded", String(open));
    b.closest(".step")?.classList.toggle("is-open", open);
    panel.classList.toggle("is-open", open);
    panel.inert = !open;
  };
  const close = () => {
    if (!current) return;
    const b = current;
    current = null;
    set(b, false);
    b.focus({ preventScroll: true });
  };
  for (const b of buttons) {
    panelOf(b)?.querySelector(".story-close")?.addEventListener("click", close);
    b.addEventListener("click", () => {
      if (current === b) return close();
      if (current) set(current, false);
      current = b;
      set(b, true);
      const panel = panelOf(b);
      // Once it has unfolded, bring its top into view if it opened below the fold.
      setTimeout(() => {
        const top = panel?.getBoundingClientRect().top ?? 0;
        if (panel && top > innerHeight * 0.6) panel.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      }, ms(ramp.slow));
    });
  }
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
}
productStories();

// The mini header slides in once the big header (the hero's logo row) has scrolled out of view.
{
  const head = document.querySelector(".site-head.is-home");
  const big = document.querySelector(".hero-logo");
  if (head && big) new IntersectionObserver(([e]) => head.classList.toggle("is-shown", !e?.isIntersecting)).observe(big);
}
// The hero shows the abstract blocks; ?hero=system brings back the living system to compare.
if (new URLSearchParams(location.search).get("hero") === "system") document.querySelector(".hero-blocks")?.remove();
else document.querySelector(".hero-living canvas")?.remove();
startLiving();

/**
 * Everything on the dot grid (Aditya, 2026-12-21): text is set in whole grid
 * steps of line height, so once one baseline sits on a row of dots, every line
 * does. This finds each block's first baseline and nudges the text (translate,
 * no layout change) to the nearest dot row. Buttons are one step tall (CSS) and
 * widened here to whole steps, so both their edges land on dot columns.
 */
const SNAP_TEXT = [
  ".hero-title",
  ".grid-band .section-title",
  ".grid-band .body-lg",
  ".products-band .step h3",
  ".products-band .step p",
  ".why-band .why h3",
  ".download-band li h3",
  ".download-band li p",
  ".nav-panel b",
  ".nav-panel small",
].join(", ");
/** Blocks whose baselines stand on a row; the rest are centred between rows. */
const SNAP_BASELINE = ".hero-title";
const capCtx = document.createElement("canvas").getContext("2d");
/** The height of a capital in the element's font (measured, not guessed). */
function capHeight(cs: CSSStyleDeclaration) {
  if (!capCtx) return parseFloat(cs.fontSize) * 0.7;
  capCtx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  return capCtx.measureText("H").actualBoundingBoxAscent;
}
const SNAP_BOX = ".hero .btn, .hero-nav .nav-login, .download-band .btn, .download-band .store";

function snapToGrid() {
  const run = () => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(SNAP_BOX))) {
      el.style.removeProperty("width");
      const w = el.getBoundingClientRect().width;
      el.style.width = `${Math.ceil(w / PITCH - 0.01) * PITCH}px`;
    }
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(SNAP_TEXT))) {
      el.style.removeProperty("translate");
      if (!el.offsetParent) continue;
      // A zero-size inline-block sits on the first line's baseline.
      const probe = document.createElement("span");
      probe.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
      el.prepend(probe);
      const y = probe.getBoundingClientRect().top + scrollY;
      probe.remove();
      // The first baseline goes one step above the foot of its line box (a
      // one-step line: on the row at its foot), so the text keeps to its box.
      const cs = getComputedStyle(el);
      const lh = parseFloat(cs.lineHeight) || PITCH;
      const top = el.getBoundingClientRect().top + scrollY + parseFloat(cs.paddingTop) + parseFloat(cs.borderTopWidth);
      // A box starting halfway between rows takes the row above (ties round up the page).
      const want = Math.round((top + Math.max(PITCH, lh - PITCH) - 1) / PITCH) * PITCH;
      let shift = want - y;
      if (!el.matches(SNAP_BASELINE)) {
        // Below the hero (Aditya, 2026-12-21): each line's capitals sit centred
        // between two rows of dots instead of standing on one.
        const mid = y - capHeight(cs) / 2;
        shift = Math.round((mid - PITCH / 2) / PITCH) * PITCH + PITCH / 2 - mid;
      }
      if (Math.abs(shift) > 0.25) el.style.translate = `0 ${shift.toFixed(2)}px`;
    }
  };
  run();
  addEventListener("resize", run);
  addEventListener("load", run);
  document.fonts?.ready.then(run);
  // The Products menu is hidden until hovered or focused: place its text as it opens.
  for (const m of Array.from(document.querySelectorAll(".nav-products"))) {
    for (const ev of ["pointerenter", "focusin"]) m.addEventListener(ev, () => requestAnimationFrame(run));
  }
  document.addEventListener("animationend", (e) => {
    if ((e.target as HTMLElement).classList?.contains("nav-panel")) run();
  });
  // Stories unfold in whole steps, but re-run after one opens or closes in case.
  document.addEventListener("transitionend", (e) => {
    if ((e.target as HTMLElement).closest?.(".story")) run();
  });
}
snapToGrid();
