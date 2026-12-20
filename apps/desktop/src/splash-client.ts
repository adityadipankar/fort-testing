/**
 * Runs in the loading screen (splash.html): draws the R from a dot grid on the
 * brand green, like Rigg Survey. main.ts fades the page out once the app has
 * drawn and the animation has had its time.
 */
import { BEAT, DOT_R, EDGE, LOADER_AFTER_MS, MARK, motion, opacity, OUTLINE, OUTLINE_LEN, PITCH, SPAN, TOTAL, UNIT, WORD_GAP, WORD_RISE, WORD_W, type Beat } from "./splash-timeline";

const NS = "http://www.w3.org/2000/svg";
const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const easeOut = (x: number) => 1 - (1 - x) ** 3;
const easeInOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
/** Progress through a beat, eased. */
const during = (t: number, [a, b]: Beat, ease = easeOut) => ease(clamp((t - a) / (b - a)));

const stage = document.getElementById("stage") as unknown as SVGSVGElement;
const markSvg = document.querySelector(".mark") as SVGSVGElement;
const markPath = markSvg.querySelector("path") as SVGPathElement;
const word = document.querySelector(".wordmark") as SVGSVGElement;
const loader = document.querySelector(".loader") as HTMLElement;

// The traced outline sits under the filled mark, in the mark's own 24-unit box.
const trace = el("path", { d: OUTLINE, fill: "none", stroke: "currentColor", "stroke-width": 1.5 / UNIT, "stroke-linejoin": "round", "stroke-linecap": "round", "stroke-dasharray": `${OUTLINE_LEN} ${OUTLINE_LEN}` });
markSvg.insertBefore(trace, markPath);

let rows: SVGGElement[] = [];
let guides: { path: SVGPathElement; len: number }[] = [];
let grid: SVGGElement;
let guideGroup: SVGGElement;

function layout() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  stage.setAttribute("viewBox", `0 0 ${width} ${height}`);
  stage.replaceChildren();
  const left = Math.round((width - MARK) / 2);
  const top = Math.round((height - MARK) / 2);
  markSvg.style.left = `${left}px`;
  markSvg.style.top = `${top}px`;
  word.style.top = `${top + MARK + WORD_GAP}px`;
  loader.style.top = `${top + MARK + WORD_GAP + word.getBoundingClientRect().height + WORD_GAP}px`;

  // Dots one R-stem apart, lined up with the R's stem and bar edges.
  const ox = left + EDGE * UNIT;
  const oy = top + EDGE * UNIT;
  grid = el("g");
  const xs: number[] = [];
  for (let x = ox - Math.ceil(ox / PITCH) * PITCH; x <= width; x += PITCH) xs.push(x);
  rows = [];
  for (let y = oy - Math.ceil(oy / PITCH) * PITCH; y <= height; y += PITCH) {
    const row = el("g");
    for (const x of xs) row.append(el("circle", { cx: x, cy: y, r: DOT_R, fill: "currentColor" }));
    rows.push(row);
    grid.append(row);
  }
  // The four guides: down the R's left and right edges, then across its top and bottom.
  guideGroup = el("g");
  guides = [
    { d: `M${ox} 0 V${height}`, len: height },
    { d: `M${ox + SPAN * UNIT} 0 V${height}`, len: height },
    { d: `M0 ${oy} H${width}`, len: width },
    { d: `M0 ${oy + SPAN * UNIT} H${width}`, len: width },
  ].map(({ d, len }) => {
    const path = el("path", { d, stroke: "currentColor", "stroke-width": 1, fill: "none", "stroke-dasharray": `${len} ${len}` });
    guideGroup.append(path);
    return { path, len };
  });
  grid.append(guideGroup);
  stage.append(grid);
}

function frame(t: number) {
  // Each row comes in a little after the one above, brightens, then settles.
  rows.forEach((row, i) => {
    const s0 = BEAT.rows[0] + ((BEAT.rows[1] - BEAT.rows[0]) * i) / Math.max(1, rows.length - 1);
    const up = clamp((t - s0) / motion.normal);
    const settle = clamp((t - s0 - motion.normal) / motion.slow);
    row.setAttribute("opacity", String(t < s0 + motion.normal ? up : 1 - (1 - opacity.muted) * settle));
  });
  const step = (BEAT.guides[1] - BEAT.guides[0]) / guides.length;
  guides.forEach(({ path, len }, i) => {
    const a = BEAT.guides[0] + step * i;
    path.setAttribute("stroke-dashoffset", String(len * (1 - during(t, [a, a + motion.slow + motion.normal], easeInOut))));
  });
  guideGroup.setAttribute("opacity", String(opacity.disabled * (1 - clamp((t - BEAT.guidesOut[0]) / (BEAT.guidesOut[1] - BEAT.guidesOut[0])))));
  grid.setAttribute("opacity", String(1 - during(t, BEAT.gridOut)));
  trace.setAttribute("stroke-dashoffset", String(OUTLINE_LEN * (1 - during(t, BEAT.trace, easeInOut))));
  trace.setAttribute("stroke-opacity", String(t < BEAT.fill[0] ? 1 : 1 - clamp((t - BEAT.fill[0]) / (BEAT.fill[1] - BEAT.fill[0]))));
  markPath.style.fillOpacity = String(during(t, BEAT.fill));
  const w = during(t, BEAT.word);
  word.style.opacity = String(w * opacity.soft);
  word.style.transform = `translate(-50%, ${WORD_RISE * (1 - w)}px)`;
}

word.style.width = `${WORD_W}px`;
layout();
window.addEventListener("resize", () => {
  layout();
  frame(performance.now() - start);
});

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const start = performance.now() - (reduce ? TOTAL : 0);
const tick = () => {
  const t = performance.now() - start;
  frame(t);
  if (t < TOTAL) requestAnimationFrame(tick);
};
tick();
setTimeout(() => document.body.classList.add("slow"), LOADER_AFTER_MS);
