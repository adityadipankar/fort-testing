import { watchForUpdates } from "@signal/client";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";

/** The build this tab is running; set by the Vercel build (empty in local dev, which turns the check off). */
const RUNNING = import.meta.env.VITE_APP_VERSION as string | undefined;

/**
 * Bottom-right card that appears when a newer RiggStudio build has been
 * deployed while this tab was open. Refresh reloads the page; the close button
 * hides it until the next deploy. Edits save as they happen, so a reload loses nothing.
 */
export function UpdateBanner() {
  const [available, setAvailable] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  useEffect(() => watchForUpdates(RUNNING, setAvailable), []);
  if (!available || available === dismissed) return null;
  return (
    <div className="update-banner" role="status" aria-live="polite">
      <span className="update-banner-text">
        <strong>A new version of RiggStudio is available.</strong>
        <span>Refresh to get the latest changes.</span>
      </span>
      <button type="button" className="btn primary small" onClick={() => window.location.reload()}>
        Refresh
      </button>
      <button type="button" className="update-banner-close" aria-label="Not now" onClick={() => setDismissed(available)}>
        <Icon name="close" />
      </button>
    </div>
  );
}
