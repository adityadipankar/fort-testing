import { Fragment, useEffect, useRef } from "react";
import { Icon } from "../ui/Icon";
import { useExitAnimation } from "../ui/useExitAnimation";
import { SHORTCUTS, keyLabel, type ShortcutGroup } from "./shortcuts";

/** A shortcut's keys, each alternative after a slash. */
export function ShortcutKeys({ keys }: { keys: string[][] }) {
  return (
    <span className="shortcut-keys">
      {keys.map((combo, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="faint">/</span>}
          {combo.map((k) => (
            <kbd key={k}>{keyLabel(k)}</kbd>
          ))}
        </Fragment>
      ))}
    </span>
  );
}

/** The keyboard cheat sheet (press ?), of the map unless told otherwise. */
export function ShortcutsModal({ groups = SHORTCUTS, onClose }: { groups?: ShortcutGroup[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  // The sheets of a drawing package are in a frame that would keep the keys, Esc too.
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => dialog.current?.focus(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.key !== "?") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div ref={dialog} tabIndex={-1} className="modal shortcuts-modal" role="dialog" aria-label="Keyboard shortcuts" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <strong className="grow">Keyboard shortcuts</strong>
          <button className="icon-btn" onClick={onClose} title="Close (Esc)">
            <Icon name="close" />
          </button>
        </div>
        <div className="shortcuts">
          {groups.map((g) => (
            <section key={g.group}>
              <div className="eyebrow">{g.group}</div>
              {g.items.map((s) => (
                <div key={s.label} className="shortcut-row">
                  <span className="grow">{s.label}</span>
                  <ShortcutKeys keys={s.keys} />
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
