import type { Product } from "@signal/core";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../ui/Icon";
import { useExitAnimation } from "../ui/useExitAnimation";
import { factsOf, type ProductFacts } from "./libraryItem";
import { ProductIdentity, ProductSpecs, type ProductLoads } from "./ProductFields";

/** Correct a library product's facts from the flowmap: saved for the whole team, and in this flowmap. */
export function EditInLibraryDialog({
  item,
  brands,
  rackUnits,
  loads,
  onClose,
  onSave,
}: {
  item: Product;
  brands: string[];
  rackUnits?: boolean;
  loads?: ProductLoads;
  onClose: () => void;
  onSave: (facts: ProductFacts) => Promise<boolean>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [draft, setDraft] = useState(item);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const change = (patch: Partial<Product>) => setDraft((d) => ({ ...d, ...patch }));

  useEffect(() => {
    // Before the editor's own Escape, which would clear the selection behind the dialog.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (!busy) onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, onClose]);

  const save = async () => {
    setBusy(true);
    setError("");
    if (await onSave(factsOf(draft))) return onClose();
    setError("Couldn't save it. Check the connection and try again.");
    setBusy(false);
  };

  return createPortal(
    <div ref={ref} className="modal-scrim" onMouseDown={() => !busy && onClose()}>
      <div className="modal edit-library-modal" role="dialog" aria-modal="true" aria-labelledby="edit-library-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2 id="edit-library-title" className="text-h4">
              Edit in library
            </h2>
            <span className="muted text-caption">Changes apply to your team's library and to this flowmap.</span>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose} disabled={busy}>
            <Icon name="close" />
          </button>
        </div>
        <div>
          <ProductIdentity product={draft} readOnly={busy} brands={brands} onChange={change} />
          <ProductSpecs product={draft} readOnly={busy} rackUnits={rackUnits} loads={loads} onChange={change} />
        </div>
        {error && <div className="pattern-error text-caption">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn primary" onClick={() => void save()} disabled={busy}>
            Save
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
