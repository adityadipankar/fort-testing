import { useState } from "react";
import { Icon } from "./Icon";
import { hint } from "../editor/shortcuts";

const CONTACT = "hey@rigg.design";
/** Illustrated guides for every part of RiggStudio, on the public site. */
export const HELP_CENTRE_URL = "https://rigg.design/help";
const mail = (subject: string) => `mailto:${CONTACT}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`\n\n—\nPage: ${window.location.href}`)}`;

/**
 * The "?" button at the bottom right of the editor, like Figma's: a small
 * menu with the help centre, keyboard shortcuts, feedback and support.
 * `guide` is the help centre article for the screen it sits on.
 */
export function HelpMenu({ onShortcuts, guide }: { onShortcuts: () => void; guide?: { slug: string; label: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="help-corner">
      <button type="button" className="help-btn" aria-haspopup="menu" aria-expanded={open} title="Help and shortcuts" aria-label="Help and shortcuts" onClick={() => setOpen((o) => !o)}>
        <Icon name="help" />
      </button>
      {open && (
        <>
          <div className="popover-scrim" onMouseDown={() => setOpen(false)} />
          <div className="account-menu help-menu" role="menu">
            <a role="menuitem" className="account-item" href={HELP_CENTRE_URL} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
              <Icon name="booklet" size="xs" />
              Help centre
            </a>
            {guide && (
              <a role="menuitem" className="account-item" href={`${HELP_CENTRE_URL}/${guide.slug}`} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
                <Icon name="help" size="xs" />
                {guide.label}
              </a>
            )}
            <button role="menuitem" className="account-item" onClick={() => (setOpen(false), onShortcuts())}>
              <Icon name="keyboard" size="xs" />
              <span className="grow">Keyboard shortcuts</span>
              <span className="faint text-caption">{hint("?").slice(1, -1)}</span>
            </button>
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
    </div>
  );
}
