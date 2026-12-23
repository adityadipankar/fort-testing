/** Plays the page's short silent recordings while they are on screen. Visitors who ask for reduced motion keep the posters. */
const still = matchMedia("(prefers-reduced-motion: reduce)");
const loops = Array.from(document.querySelectorAll<HTMLVideoElement>("video[data-loop]"));
const onScreen = new Set<HTMLVideoElement>();

const update = (v: HTMLVideoElement) => {
  if (onScreen.has(v) && !still.matches) v.play().catch(() => undefined);
  else v.pause();
  // Back to the poster, not a frame stopped halfway.
  if (still.matches && v.currentTime > 0) v.load();
};

// A recording is fetched once a quarter of it shows, so one peeking over the fold adds nothing to the first load.
const part = 0.25;
const seen = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const v = e.target as HTMLVideoElement;
    if (e.intersectionRatio >= part) onScreen.add(v);
    else onScreen.delete(v);
    update(v);
  }
}, { threshold: part });
for (const v of loops) seen.observe(v);

// The drawings that move in pages of their own wait off screen too, and the cable band starts from its first cable.
const drawings = Array.from(document.querySelectorAll<HTMLIFrameElement>(".product-shot iframe, .cable-band iframe, .part iframe"));
const watched = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const f = e.target as HTMLIFrameElement;
    for (const a of f.contentDocument?.getAnimations() ?? []) {
      if (!e.isIntersecting) a.pause();
      else if (a.playState === "paused") a.play();
    }
  }
});
for (const f of drawings) {
  watched.observe(f);
  // Lazy ones load a little before they are reached: observe again, so they start on or off screen as they are.
  f.addEventListener("load", () => (watched.unobserve(f), watched.observe(f)));
}
still.addEventListener("change", () => loops.forEach(update));
