/**
 * Runs on every page of the site: text and buttons on the dot grid.
 */
import { grid } from "@signal/tokens";

const PITCH = grid[1];

/**
 * Everything on the dot grid (Aditya, 2026-12-21): text is set in whole grid
 * steps of line height, so once one baseline sits on a row of dots, every line
 * does. This finds each block's first baseline and nudges the text (translate,
 * no layout change) to the nearest dot row. Buttons are one step tall (CSS) and
 * widened here to whole steps, so both their edges land on dot columns.
 */
const SNAP_TEXT = [
  ".hero-title",
  ".page-hero h1",
  ".section-title",
  ".all-group h3",
  ".all-group li",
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
const SNAP_BASELINE = ".hero-title, .page-hero h1";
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

