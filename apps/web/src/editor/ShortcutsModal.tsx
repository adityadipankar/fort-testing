import { Fragment, useEffect, useRef } from "react";
import { Icon } from "../ui/Icon";
import { useExitAnimation } from "../ui/useExitAnimation";
import { SHORTCUTS, keyLabel } from "./shortcuts";

/** The keyboard cheat sheet (press ? on the map). */
export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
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
      <div className="modal shortcuts-modal" role="dialog" aria-label="Keyboard shortcuts" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <strong className="grow">Keyboard shortcuts</strong>
          <button className="icon-btn" onClick={onClose} title="Close (Esc)">
            <Icon name="close" />
          </button>
        </div>
        <div className="shortcuts">
          {SHORTCUTS.map((g) => (
            <section key={g.group}>
              <div className="eyebrow">{g.group}</div>
              {g.items.map((s) => (
                <div key={s.label} className="shortcut-row">
                  <span className="grow">{s.label}</span>
                  <span className="shortcut-keys">
                    {s.keys.map((combo, i) => (
                      <Fragment key={i}>
                        {i > 0 && <span className="faint">/</span>}
                        {combo.map((k) => (
                          <kbd key={k}>{keyLabel(k)}</kbd>
                        ))}
                      </Fragment>
                    ))}
                  </span>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
