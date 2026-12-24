import type { LibraryAttribute, LibraryUpdate, libraryChanges } from "@signal/core";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";
import { useExitAnimation } from "../ui/useExitAnimation";
import { productTitle } from "./ProductFields";

type Changed = ReturnType<typeof libraryChanges>;
type Review = (picks: { update: LibraryUpdate; attributes: LibraryAttribute[] }[], accept: boolean) => Promise<void>;

/** Catalog items used in this flowmap were edited: a notice at the bottom right of the map, and the window it opens. */
export function LibraryUpdates({ changed, onReview }: { changed: Changed; onReview: Review }) {
  const [open, setOpen] = useState(false);
  const n = changed.reduce((sum, c) => sum + c.changes.length, 0);
  // The last one answered closes the window, and it stays closed when others come in.
  useEffect(() => {
    if (!n) setOpen(false);
  }, [n]);
  if (!n) return null;
  return (
    <>
      <button type="button" className="btn primary updates-notice" onClick={() => setOpen(true)}>
        <Icon name="library" size="xs" />
        {`Review ${n} update${n === 1 ? "" : "s"}`}
      </button>
      {open && <ReviewDialog changed={changed} onReview={onReview} onClose={() => setOpen(false)} />}
    </>
  );
}

function ReviewDialog({ changed, onReview, onClose }: { changed: Changed; onReview: Review; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  useEffect(() => {
    // Before the editor's own Escape, which would clear the selection behind the window.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  const all = (accept: boolean) => void onReview(changed.map((c) => ({ update: c.update, attributes: c.changes.map((x) => x.attribute) })), accept);
  return createPortal(
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal updates-modal" role="dialog" aria-modal="true" aria-labelledby="updates-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2 id="updates-title" className="text-h4">
              Review updates
            </h2>
            <span className="muted text-caption">These items changed in your catalog. Accept a change to use it in this flowmap, or ignore it to keep what's here.</span>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        <div className="updates-list">
          {changed.map(({ update, copy, changes }) => (
            <section key={update.productId}>
              <h3 className="updates-item">
                <Logo brand={copy.brand} name={copy.name} size="sm" />
                <span className="ellipsis">{productTitle(copy)}</span>
              </h3>
              {changes.map((c) => (
                <div key={c.attribute} className="updates-row">
                  <span className="muted">{c.label}</span>
                  <span className="updates-values">
                    <span className="muted">{c.from || "Not set"}</span>
                    <Icon name="arrowRight" size="xs" />
                    <span>{c.to || "Not set"}</span>
                  </span>
                  <button type="button" className="btn ghost" aria-label={`Ignore ${c.label}`} onClick={() => void onReview([{ update, attributes: [c.attribute] }], false)}>
                    Ignore
                  </button>
                  <button type="button" className="btn" aria-label={`Accept ${c.label}`} onClick={() => void onReview([{ update, attributes: [c.attribute] }], true)}>
                    Accept
                  </button>
                </div>
              ))}
            </section>
          ))}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => all(false)}>
            Ignore all
          </button>
          <button type="button" className="btn primary" onClick={() => all(true)}>
            Accept all
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
