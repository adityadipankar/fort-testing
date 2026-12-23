/**
 * Runs on every page of the site: text and buttons on the dot grid.
 */
import { grid } from "@signal/tokens";
import "./loops";
import "./zoom-client";

const PITCH = grid[1];

// Words with an end date (the launch offer) are hidden once it has passed, before anything is measured.
for (const el of Array.from(document.querySelectorAll<HTMLElement>("[data-until]"))) if (Date.now() >= Date.parse(el.dataset.until!)) el.style.display = "none";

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
  ".section-title:not(.part-copy *, .cable-band *)", // a part starts on a row itself, and the cable band centres its words
  ".grid-band .body-lg",
  ".why-band .why h3",
  ".download-band li h3",
  ".nav-panel b",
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
const SNAP_BOX = ".download-pointer, .hero .btn, .hero-nav .nav-login, .download-band .btn, .download-band .store";

/**
 * Cards (.cards in site.css) on the dots: the first row starts on a row of
 * dots, every card is rounded up to whole steps tall (so later rows
 * follow), and each row's first and last cards are marked to draw the row's
 * guide lines. Boxes standing alone are placed the same way.
 */
const SNAP_ROWS = ".cards, .scenes, .parts, .card-solo, .download-pointer, .help-start, .products-band .products, .why-band .why";

function placeCards() {
  const lists = Array.from(document.querySelectorAll<HTMLElement>(SNAP_ROWS));
  const cardsOf = (el: HTMLElement) =>
    (el.classList.contains("cards") ? (Array.from(el.children) as HTMLElement[]) : [el]).filter((c) => c.offsetParent);
  for (const el of lists) {
    el.style.removeProperty("margin-top");
    for (const c of cardsOf(el)) c.style.removeProperty("min-height");
  }
  // Down the page in order: each list placed moves the ones below it.
  for (const el of lists) {
    const cards = cardsOf(el);
    if (!cards[0]) continue;
    const top = () => cards[0]!.getBoundingClientRect().top + scrollY;
    const y = top();
    const want = Math.ceil(y / PITCH - 0.01) * PITCH;
    if (want - y > 0.25) {
      const margin = parseFloat(getComputedStyle(el).marginTop);
      el.style.marginTop = `${margin + want - y}px`;
      // A margin that collapsed with the one above moves less than asked: make up the rest.
      const short = want - top();
      if (short > 0.25) el.style.marginTop = `${margin + want - y + short}px`;
    }
    if (el.matches(".help-start, .products:not(.cards), .why")) continue; // a frame around cards of its own
    const boxes = cards.map((c) => c.getBoundingClientRect());
    cards.forEach((c, i) => {
      c.style.minHeight = `${Math.ceil(boxes[i]!.height / PITCH - 0.01) * PITCH}px`;
      c.classList.toggle("is-row", i === 0 || boxes[i]!.top > boxes[i - 1]!.top + 1);
      const end = i === cards.length - 1 || boxes[i + 1]!.top > boxes[i]!.top + 1;
      c.classList.toggle("is-end", end);
      c.classList.toggle("is-short", end && boxes[i]!.right < Math.max(...boxes.map((b) => b.right)) - PITCH);
    });
  }
  // The cable band repaints a column of dots from its second pixel, and starts on a row of them or halfway between two.
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(".cable-band"))) el.style.setProperty("--dots", `${-((el.getBoundingClientRect().top + scrollY + 1) % PITCH)}px`);
}

function snapToGrid() {
  const run = () => {
    placeCards();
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
  // Pages whose content changes in place (help search, calculators, the download steps) are placed again.
  if (document.querySelector(SNAP_ROWS)) new ResizeObserver(run).observe(document.body);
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

