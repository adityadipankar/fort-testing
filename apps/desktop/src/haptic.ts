/**
 * Trackpad haptics for the web app (see native/haptic.m): which taps a page
 * may ask for, and how often. The native module loads only on macOS, from the
 * unpacked copy next to app.asar; anywhere else taps do nothing.
 */
export const HAPTIC_CHANNEL = "rigg:haptic";
export type HapticKind = "alignment" | "levelChange" | "generic";
const KINDS: readonly string[] = ["alignment", "levelChange", "generic"];
/** Taps closer together than this are dropped, so a jittery drag can't buzz. */
export const HAPTIC_MIN_GAP_MS = 60;

export const hapticKind = (k: unknown): HapticKind => (typeof k === "string" && KINDS.includes(k) ? (k as HapticKind) : "alignment");

/** A tapper over the native `perform`, throttled; `perform` is null when the module isn't there. */
export function createTapper(perform: ((kind: HapticKind) => void) | null, now: () => number = Date.now) {
  let last = -Infinity;
  return (kind: unknown): boolean => {
    if (!perform) return false;
    const t = now();
    if (t - last < HAPTIC_MIN_GAP_MS) return false;
    last = t;
    try {
      perform(hapticKind(kind));
      return true;
    } catch {
      return false;
    }
  };
}

/** Loads dist/haptic.node (from app.asar.unpacked when packaged), or null off macOS or if it fails to load. */
export function loadNativeHaptics(dir: string, platform = process.platform): ((kind: HapticKind) => void) | null {
  if (platform !== "darwin") return null;
  try {
    const path = `${dir.replace(/app\.asar(?=[\\/]|$)/, "app.asar.unpacked")}/haptic.node`;
    const mod = { exports: {} as { perform?: (kind: string) => void } };
    process.dlopen(mod, path);
    return typeof mod.exports.perform === "function" ? mod.exports.perform : null;
  } catch {
    return null;
  }
}
