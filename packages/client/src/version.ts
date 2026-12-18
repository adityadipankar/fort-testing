/**
 * "A new version is available" checks for the web apps.
 *
 * Each Vercel build writes /version.json ({ "version": "<commit>" }) and bakes
 * the same id into the bundle. An open tab polls the file now and then (and
 * when it comes back into focus); once the deployed id differs from the one it
 * was built with, the app offers a refresh. It never reloads by itself, so
 * nothing someone is typing is lost.
 */
export const VERSION_POLL_MS = 5 * 60_000;
/** Focus checks closer together than this are skipped. */
export const VERSION_FOCUS_MIN_MS = 60_000;

/** The deployed build's id, or null when it can't be read (offline, dev server, old deploy). */
export async function fetchDeployedVersion(url = "/version.json", fetcher: typeof fetch = fetch): Promise<string | null> {
  try {
    const res = await fetcher(`${url}?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { version?: unknown };
    return typeof body.version === "string" && body.version ? body.version : null;
  } catch {
    return null;
  }
}

/** True when a different build is live than the one this tab is running. */
export function isNewVersion(running: string | undefined, deployed: string | null): boolean {
  return !!running && !!deployed && running !== deployed;
}

/**
 * Calls onUpdate(deployedVersion) once a newer build is live. Checks every
 * VERSION_POLL_MS and when the tab becomes visible again. Does nothing without
 * a running version (local dev). Returns a stop function.
 */
export function watchForUpdates(running: string | undefined, onUpdate: (version: string) => void, opts: { url?: string } = {}): () => void {
  if (!running || typeof window === "undefined" || typeof document === "undefined") return () => {};
  let last = 0;
  let stopped = false;
  const check = async () => {
    last = Date.now();
    const deployed = await fetchDeployedVersion(opts.url);
    if (!stopped && isNewVersion(running, deployed)) onUpdate(deployed!);
  };
  const onVisible = () => {
    if (document.visibilityState === "visible" && Date.now() - last >= VERSION_FOCUS_MIN_MS) void check();
  };
  const timer = setInterval(() => {
    if (document.visibilityState === "visible") void check();
  }, VERSION_POLL_MS);
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", onVisible);
  return () => {
    stopped = true;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", onVisible);
  };
}
