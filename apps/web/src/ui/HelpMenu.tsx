import { useState } from "react";
import { Icon } from "./Icon";
import { hint } from "../editor/shortcuts";
import type { TourId } from "@signal/core";
import { useTour } from "../tour/Tour";

const CONTACT = "hey@rigg.design";
/** Illustrated guides for every part of RiggStudio, on the public site. */
export const HELP_CENTRE_URL = "https://rigg.design/help";
const mail = (subject: string) => `mailto:${CONTACT}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`\n\n—\nPage: ${window.location.href}`)}`;

/**
 * The "?" button at the bottom right of every screen people work in, like
 * Figma's: a small menu with the screen's guided tour, the help centre,
 * keyboard shortcuts, feedback and support. `guide` is the help centre
 * article for the screen. The tour also opens by itself on a first visit, so
 * render this once the screen's content is there.
 */
export function HelpMenu({ tour: tourId, canEdit, onShortcuts, guide, fixed }: { tour: TourId; canEdit: boolean; onShortcuts?: () => void; guide?: { slug: string; label: string }; /** Stay put on a page that scrolls. */ fixed?: boolean }) {
  const [open, setOpen] = useState(false);
  const tour = useTour(tourId, canEdit);
  return (
    <div className={`help-corner${fixed ? " fixed" : ""}`}>
      <button type="button" className="help-btn" aria-haspopup="menu" aria-expanded={open} title="Help and tour" aria-label="Help and tour" onClick={() => setOpen((o) => !o)}>
        <Icon name="help" />
      </button>
      {open && (
        <>
          <div className="popover-scrim" onMouseDown={() => setOpen(false)} />
          <div className="account-menu help-menu" role="menu">
            {tour.available && (
              <button role="menuitem" className="account-item" onClick={() => (setOpen(false), tour.start())}>
                <Icon name="flag" size="xs" />
                Take the tour
              </button>
            )}
            <a role="menuitem" className="account-item" href={HELP_CENTRE_URL} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
              <Icon name="booklet" size="xs" />
              Help center
            </a>
            {guide && (
              <a role="menuitem" className="account-item" href={`${HELP_CENTRE_URL}/${guide.slug}`} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
                <Icon name="help" size="xs" />
                {guide.label}
              </a>
            )}
            {onShortcuts && (
            <button role="menuitem" className="account-item" onClick={() => (setOpen(false), onShortcuts())}>
              <Icon name="keyboard" size="xs" />
              <span className="grow">Keyboard shortcuts</span>
              <span className="faint text-caption">{hint("?").slice(1, -1)}</span>
            </button>
            )}
            <div className="account-sep" />
            <a role="menuitem" className="account-item" href={mail("Feedback on RiggStudio")} onClick={() => setOpen(false)}>
              <Icon name="feedback" size="xs" />
              Send feedback
            </a>
            <a role="menuitem" className="account-item" href={mail("Help with RiggStudio")} onClick={() => setOpen(false)}>
              <Icon name="support" size="xs" />
              Contact support
            </a>
          </div>
        </>
      )}
      {tour.element}
    </div>
  );
}
