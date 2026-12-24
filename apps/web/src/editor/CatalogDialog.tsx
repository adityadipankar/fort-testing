import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LibraryView, type LibraryHandle } from "../pages/LibraryView";
import { Icon } from "../ui/Icon";
import { useExitAnimation } from "../ui/useExitAnimation";

/** The team's catalog over the whole flowmap, to correct items without leaving it. `itemId` is the row it opens on. */
export function CatalogDialog({ itemId, onClose }: { itemId?: string; onClose: (changed: ReadonlySet<string>) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const catalog = useRef<LibraryHandle | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const close = useCallback(async () => {
    setBusy(true);
    setError("");
    await catalog.current?.flush();
    if (!catalog.current?.unsaved()) return onClose(catalog.current?.changed() ?? new Set());
    setError("Couldn't save your changes. Check the connection and try again.");
    setBusy(false);
  }, [onClose]);

  useEffect(() => {
    // Before the editor's own Escape, which would clear the selection behind the catalog.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Something open over the catalog, or a cell being typed in, takes it first.
      const over = [...document.querySelectorAll(".modal-scrim:not(.exit-ghost), .ctx-menu:not(.exit-ghost)")].some((x) => x !== ref.current);
      if (over || (e.target as HTMLElement).closest?.(".cell-input")) return;
      e.stopPropagation();
      if (!busy) void close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, close]);

  return createPortal(
    <div ref={ref} className="modal-scrim catalog-scrim">
      <div className="modal catalog-modal" role="dialog" aria-modal="true" aria-labelledby="catalog-title">
        <div className="modal-head">
          <div className="grow">
            <h2 id="catalog-title" className="text-h4">
              Catalog
            </h2>
            <span className="muted text-caption">Changes apply to your whole team's library.</span>
          </div>
          {error && <span className="pattern-error text-caption">{error}</span>}
          <button type="button" className="btn primary" onClick={() => void close()} disabled={busy}>
            <Icon name="check" size="sm" />
            Save and close
          </button>
        </div>
        <LibraryView inEditor itemId={itemId} handle={catalog} />
      </div>
    </div>,
    document.body,
  );
}
