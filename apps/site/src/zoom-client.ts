/** Lets phones open a wide app picture large (zoom.tsx). Without scripts, help pictures still open as files. */
import { isWide, zoomSize } from "./zoom-size";

const phone = matchMedia("(max-width: 720px)");
const dialog = document.querySelector<HTMLDialogElement>("dialog.zoom");
const mark = document.querySelector<HTMLTemplateElement>("#zoom-mark");

if (dialog && mark) {
  const view = dialog.querySelector<HTMLElement>(".zoom-view")!;
  const big = view.appendChild(document.createElement("img"));
  const close = dialog.querySelector<HTMLButtonElement>(".zoom-close")!;
  let opener: HTMLElement | undefined;
  let size: readonly [number, number] = [0, 0];

  const fit = () => {
    const to = zoomSize(size[0], size[1], view.clientHeight);
    big.width = to.w;
    big.height = to.h;
  };
  const open = (from: HTMLElement, src: string, alt: string, w: number, h: number) => {
    opener = from;
    size = [w, h];
    big.src = src;
    big.alt = alt;
    document.documentElement.classList.add("has-zoom");
    dialog.showModal();
    fit();
    view.scrollTo(0, 0);
    close.focus();
  };

  // Homepage cards are links with closer pictures of their own, and phone screens are already the size of a phone.
  for (const pic of Array.from(document.querySelectorAll<HTMLImageElement | HTMLVideoElement>("main :is(img, video)[width]"))) {
    const w = Number(pic.getAttribute("width"));
    const h = Number(pic.getAttribute("height"));
    if (!isWide(w, h) || pic.closest(".device, .products, .story, .sheet, .is-small, [aria-hidden=true]")) continue;
    const video = pic instanceof HTMLVideoElement;
    const src = () => (video ? pic.poster : pic.currentSrc || pic.src);
    const alt = video ? (pic.getAttribute("aria-label") ?? "") : pic.alt;
    const link = pic.closest("a");
    if (link && !link.closest(".help-shot")) continue; // a card that goes somewhere else

    if (link) {
      // A help picture is a link to its file; on a phone it opens here instead.
      link.classList.add("zoom-spot");
      link.append(mark.content.cloneNode(true));
      link.addEventListener("click", (e) => {
        if (!phone.matches || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        open(link, src(), alt, w, h);
      });
      continue;
    }
    const spot = pic.closest<HTMLElement>(".bento-window, .shot, .part-shot") ?? pic.parentElement!;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "zoom-open";
    button.setAttribute("aria-label", `Enlarge picture: ${alt}`);
    button.setAttribute("aria-haspopup", "dialog");
    button.append(mark.content.cloneNode(true));
    button.addEventListener("click", () => open(button, src(), alt, w, h));
    spot.classList.add("zoom-spot");
    spot.append(button);
  }

  close.addEventListener("click", () => dialog.close());
  // A tap beside the picture. Escape and Android's Back close the dialog by themselves.
  view.addEventListener("click", (e) => {
    if (e.target === view) dialog.close();
  });
  dialog.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    // Tab goes between Close and the picture, never out to the page behind.
    e.preventDefault();
    (document.activeElement === close ? view : close).focus();
  });
  dialog.addEventListener("close", () => {
    document.documentElement.classList.remove("has-zoom");
    big.removeAttribute("src");
    opener?.focus({ preventScroll: true });
  });
  addEventListener("resize", () => {
    if (!dialog.open) return;
    if (phone.matches || innerHeight < innerWidth) fit();
    else dialog.close();
  });
}
