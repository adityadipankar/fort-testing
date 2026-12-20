/**
 * The download page (/download). Clicking "Download for Mac" lets the browser
 * fetch the dmg as usual, then swaps the page to the install steps and points
 * at the browser's downloads button, top right in Chrome, Safari, Edge and
 * Firefox. /download?start (the homepage button) starts the download on load.
 */
const MAC_FILE = "/download/mac";

function showNextSteps(): void {
  const next = document.getElementById("next-steps");
  if (!next || !next.hidden) return;
  document.querySelector<HTMLElement>(".download-start")?.setAttribute("hidden", "");
  next.hidden = false;
  document.body.classList.add("downloading");
  const pointer = document.querySelector<HTMLElement>(".download-pointer");
  if (pointer) pointer.hidden = false;
  window.scrollTo({ top: 0 });
}

document.addEventListener("click", (e) => {
  const link = (e.target as Element | null)?.closest?.("[data-mac-download]");
  // The browser still follows the link: the dmg downloads and this page stays open.
  if (link) setTimeout(showNextSteps, 0);
});

// The pointer has done its job once the visitor scrolls or clicks elsewhere for a while.
document.addEventListener("click", (e) => {
  const pointer = document.querySelector<HTMLElement>(".download-pointer");
  if (pointer && !pointer.hidden && !(e.target as Element | null)?.closest?.("[data-mac-download]")) pointer.hidden = true;
});

if (new URLSearchParams(location.search).has("start")) {
  showNextSteps();
  history.replaceState(null, "", location.pathname);
  location.href = MAC_FILE;
}
