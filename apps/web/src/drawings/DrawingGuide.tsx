import { useState } from "react";
import { ShortcutKeys } from "../editor/ShortcutsModal";
import { Icon } from "../ui/Icon";
import { GUIDE } from "./guide";

/** The guide to the drawing tools, in the right pane (Aditya, 2026-12-26). One part is open at a time. */
export function DrawingGuide({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState<string | null>(GUIDE[0]!.id);
  return (
    <div className="dp-guide">
      <div className="panel-head">
        <span className="grow ellipsis">Learn the tools</span>
        <button type="button" className="icon-btn" title="Close" aria-label="Close the guide" onClick={onClose}>
          <Icon name="close" size="sm" />
        </button>
      </div>
      {GUIDE.map((part) => {
        const shown = open === part.id;
        return (
          <section key={part.id} className="section">
            <h3>
              <button type="button" className="dp-guide-head" aria-expanded={shown} onClick={() => setOpen(shown ? null : part.id)}>
                <span className="grow">{part.title}</span>
                <Icon name={shown ? "chevron" : "right"} size="sm" />
              </button>
            </h3>
            {shown &&
              part.tools.map((t) => (
                <div key={t.name} className="dp-guide-tool">
                  <Icon name={t.icon} size="lg" />
                  <div className="dp-guide-name">
                    {t.name}
                    {t.keys && <ShortcutKeys keys={t.keys} />}
                  </div>
                  <p className="faint">{t.how}</p>
                </div>
              ))}
          </section>
        );
      })}
    </div>
  );
}
