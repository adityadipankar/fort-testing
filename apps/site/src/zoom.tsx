/**
 * A wide app picture, opened large. On a phone a desktop screen is shown whole,
 * and so too small to read; tapping it opens it here near the size it has in
 * the app, to scroll sideways. One dialog per page, for the website and the
 * help centre alike; zoom-client.ts finds the pictures and opens them.
 */
import { ArrowsOutSimpleIcon, XIcon } from "@phosphor-icons/react";

export function Zoom() {
  return (
    <>
      <template id="zoom-mark">
        <span className="zoom-mark" aria-hidden="true">
          <ArrowsOutSimpleIcon size={16} />
        </span>
      </template>
      <dialog className="zoom" aria-label="Enlarged picture">
        <div className="zoom-bar">
          <p>Swipe sideways to see it all</p>
          <button type="button" className="zoom-close">
            <XIcon size={16} aria-hidden="true" />
            Close
          </button>
        </div>
        <div className="zoom-view" role="region" aria-label="Picture, scrolls sideways" tabIndex={0}>
          <img alt="" />
        </div>
      </dialog>
    </>
  );
}
