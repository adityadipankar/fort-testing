/** Draws the tab strip and reports clicks and drags; the shell (main.ts) owns the tabs. */
import type { StripBridge } from "./strip-preload";
import type { StripState, StripTab } from "./tabs";

declare const ICONS: Record<string, string>; // SVG by name, from the web app's icon set (scripts/build.mjs)
const { strip } = window as unknown as { strip: StripBridge };

const root = document.documentElement;
const list = document.querySelector<HTMLElement>(".tabs")!;
const plus = document.querySelector<HTMLButtonElement>(".new")!;
if (/Mac/.test(navigator.platform)) root.classList.add("mac");

const dark = matchMedia("(prefers-color-scheme: dark)");
const theme = () => (root.dataset.theme = dark.matches ? "dark" : "light");
theme();
dark.addEventListener("change", theme);

const els = new Map<number, HTMLElement>();
let dragging = false;

function make(t: StripTab): HTMLElement {
  const el = document.createElement("div");
  el.className = "tab";
  el.innerHTML = `<button class="pick" type="button" role="tab"><span class="tile"></span></button>`;
  const pick = el.querySelector<HTMLButtonElement>(".pick")!;
  if (t.home) el.classList.add("home");
  else {
    pick.append(Object.assign(document.createElement("span"), { className: "name" }));
    const close = Object.assign(document.createElement("button"), { className: "close", type: "button", title: "Close tab (⌘W)", innerHTML: ICONS.close });
    close.addEventListener("click", () => strip.send("close", t.id));
    el.append(close);
    el.addEventListener("auxclick", (e) => e.button === 1 && strip.send("close", t.id));
    el.addEventListener("pointerdown", (e) => startDrag(e, el, t.id));
  }
  // Tabs switch on press, as in a browser; click covers the keyboard.
  pick.addEventListener("pointerdown", (e) => e.button === 0 && strip.send("show", t.id));
  pick.addEventListener("click", (e) => e.detail === 0 && strip.send("show", t.id));
  el.addEventListener("contextmenu", (e) => (e.preventDefault(), strip.send("menu", t.id)));
  return el;
}

function draw(s: StripState) {
  if (dragging) return;
  root.classList.toggle("full", s.fullScreen);
  const ids = new Set(s.tabs.map((t) => t.id));
  for (const [id, el] of els) if (!ids.has(id)) (el.remove(), els.delete(id));
  s.tabs.forEach((t, i) => {
    let el = els.get(t.id);
    if (!el) els.set(t.id, (el = make(t)));
    if (list.children[i] !== el) list.insertBefore(el, list.children[i] ?? null);
    const on = t.id === s.active;
    el.classList.toggle("on", on);
    const pick = el.querySelector<HTMLElement>(".pick")!;
    const title = t.home ? "Home" : t.title;
    pick.title = title;
    pick.setAttribute("aria-label", title);
    pick.setAttribute("aria-selected", String(on));
    const tile = el.querySelector<HTMLElement>(".tile")!;
    const kind = t.home ? "page" : t.kind;
    if (tile.dataset.kind !== kind) {
      tile.dataset.kind = kind;
      tile.className = `tile k-${kind}`;
      tile.innerHTML = ICONS[kind]!;
    }
    if (t.home) return;
    el.querySelector(".name")!.textContent = t.title;
    el.querySelector(".close")!.setAttribute("aria-label", `Close ${t.title}`);
  });
  els.get(s.active)?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** Drag a tab sideways to reorder; the others make room as it passes their middle. */
function startDrag(down: PointerEvent, el: HTMLElement, id: number) {
  if (down.button !== 0 || (down.target as Element).closest(".close")) return;
  const grab = down.clientX - el.getBoundingClientRect().left;
  const move = (e: PointerEvent) => {
    if (!dragging) {
      if (Math.abs(e.clientX - down.clientX) < 5) return;
      dragging = true;
      el.setPointerCapture(down.pointerId);
      el.classList.add("dragging");
    }
    el.style.transform = "";
    const at = e.clientX - grab;
    const prev = el.previousElementSibling as HTMLElement | null;
    const next = el.nextElementSibling as HTMLElement | null;
    const middle = (n: HTMLElement) => n.getBoundingClientRect().left + n.offsetWidth / 2;
    if (prev && !prev.classList.contains("home") && at < middle(prev)) prev.before(el);
    else if (next && at + el.offsetWidth > middle(next)) next.after(el);
    el.style.transform = `translateX(${at - el.getBoundingClientRect().left}px)`;
  };
  const end = () => {
    el.removeEventListener("lostpointercapture", end);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    if (!dragging) return;
    dragging = false;
    el.style.transform = "";
    el.classList.remove("dragging");
    strip.send("move", id, Array.from(list.children).indexOf(el)); // the shell answers with the new order
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  el.addEventListener("lostpointercapture", end);
}

// Arrow keys move along the tabs, as in any tab list.
list.addEventListener("keydown", (e) => {
  const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
  const tab = (e.target as Element).closest(".tab");
  if (!step || !tab) return;
  const to = step > 0 ? tab.nextElementSibling : tab.previousElementSibling;
  to?.querySelector<HTMLElement>(".pick")?.focus();
});
// A mouse wheel scrolls a full strip sideways.
list.addEventListener("wheel", (e) => {
  if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) list.scrollLeft += e.deltaY;
}, { passive: true });

plus.innerHTML = ICONS.plus!;
plus.addEventListener("click", () => strip.send("new"));
strip.onState(draw);
strip.send("ready");
