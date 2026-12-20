/**
 * The homepage hero plays the splash of Rigg Survey and the Mac app on the
 * page's own dot grid: dots arrive row by row, four guides are ruled along the
 * R's edges, the R is traced and filled, the guides and dots go, and the name
 * appears. The R sits with its edges on lines of the page grid, so the dots
 * drawn here land exactly on the faint dots of the background.
 * Visitors who ask for reduced motion get the finished mark at once.
 */
import { grid, motion as ramp, opacity } from "@signal/tokens";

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
  const fit = () => {
    g.style.removeProperty("--hero-shift");
    a.classList.remove("is-taller");
    b.classList.remove("is-taller");
    if (getComputedStyle(g).gridTemplateColumns.split(" ").length < 2) return;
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
 * The product tour: clicking a tab shows its step, and every STEP_MS the tour
 * moves on to the next step by itself, round and round, whether or not anyone
 * clicks. A script timer sets the pace (not the CSS fill), so hovering, focus
 * or reduced motion can't hold it up; the timer line beside the picked tab
 * only shows the same countdown. A click starts a fresh 4 seconds on the
 * picked step. While the browser tab is in the background the tour waits.
 */
const STEP_MS = m.linger;
const tour = document.querySelector<HTMLElement>("[data-tour]");
if (tour) {
  const tabs = Array.from(tour.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const panels = tabs.map((t) => document.getElementById(t.getAttribute("aria-controls") ?? ""));
  const row = tour.querySelector<HTMLElement>(".tour-tabs");
  const phone = matchMedia("(max-width: 720px)");
  let on = 0;
  let timer = 0;
  const schedule = () => {
    clearTimeout(timer);
    if (!document.hidden) timer = window.setTimeout(() => show(on + 1), STEP_MS);
  };
  const show = (i: number, focus = false) => {
    on = (i + tabs.length) % tabs.length;
    tabs.forEach((t, n) => {
      const picked = n === on;
      t.classList.toggle("is-on", picked);
      t.setAttribute("aria-selected", String(picked));
      t.tabIndex = picked ? 0 : -1;
      const p = panels[n];
      if (p) p.hidden = !picked;
    });
    const t = tabs[on]!;
    // Restart the timer line's fill, so it starts with the step.
    const fill = t.querySelector<HTMLElement>(".tour-timer i");
    if (fill) {
      fill.style.animation = "none";
      void fill.offsetWidth;
      fill.style.animation = "";
    }
    if (focus) t.focus();
    // On phones the tabs scroll sideways: bring the picked one into view without moving the page.
    if (row && phone.matches) row.scrollTo({ left: t.offsetLeft - row.offsetLeft, behavior: "smooth" });
    schedule();
  };
  tabs.forEach((t, n) => t.addEventListener("click", () => show(n)));
  tour.addEventListener("keydown", (e) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (step && tabs.includes(document.activeElement as HTMLButtonElement)) {
      e.preventDefault();
      show(on + step, true);
    }
  });
  document.addEventListener("visibilitychange", () => (document.hidden ? clearTimeout(timer) : show(on)));
  const orient = () => row?.setAttribute("aria-orientation", phone.matches ? "horizontal" : "vertical");
  orient();
  phone.addEventListener("change", orient);
  schedule();
}
