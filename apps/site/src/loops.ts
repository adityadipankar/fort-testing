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

const seen = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const v = e.target as HTMLVideoElement;
    if (e.isIntersecting) onScreen.add(v);
    else onScreen.delete(v);
    update(v);
  }
});
for (const v of loops) seen.observe(v);
still.addEventListener("change", () => loops.forEach(update));
