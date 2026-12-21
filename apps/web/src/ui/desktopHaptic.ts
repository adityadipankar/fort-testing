/**
 * A light tap on the Mac's Force Touch trackpad, when RiggStudio runs in the
 * Mac app (apps/desktop exposes `window.riggDesktop`). Browsers can't drive the
 * trackpad, so in a browser tab this does nothing.
 */
type Desktop = { haptic?: (kind?: "alignment" | "levelChange" | "generic") => void };

export function trackpadTick(kind: "alignment" | "levelChange" | "generic" = "alignment"): void {
  (window as unknown as { riggDesktop?: Desktop }).riggDesktop?.haptic?.(kind);
}
