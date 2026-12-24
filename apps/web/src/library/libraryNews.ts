/** The address of one library item's own page. */
export const libraryItemPath = (id: string) => `/library/items/${encodeURIComponent(id)}`;

/** Open the team's library in a tab of its own, at one item when given, so the flowmap stays where it was. */
export const openLibrary = (id?: string) => void window.open(new URL(id ? libraryItemPath(id) : "/library", location.origin).toString(), "_blank", "noopener");

const NAME = "rigg-library";

/** The library was saved here: flowmaps open in this browser's other tabs look at once. */
export function announceLibraryChange() {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(NAME);
  channel.postMessage("changed");
  channel.close();
}

/** Calls back when the library may have changed: it was saved in another tab, or this tab is looked at again. */
export function onLibraryNews(look: () => void): () => void {
  const seen = () => document.visibilityState === "visible" && look();
  window.addEventListener("focus", seen);
  document.addEventListener("visibilitychange", seen);
  const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(NAME);
  if (channel) channel.onmessage = look;
  return () => {
    window.removeEventListener("focus", seen);
    document.removeEventListener("visibilitychange", seen);
    channel?.close();
  };
}
