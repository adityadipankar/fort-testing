import type { Pricing, Product } from "@signal/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LibraryView, type LibraryHandle } from "../pages/LibraryView";
import { Icon } from "../ui/Icon";
import { useExitAnimation } from "../ui/useExitAnimation";
import { BackToList, CatalogItemForm, useCatalogItem, type OpenItem } from "./CatalogItem";
import { productTitle } from "./ProductFields";

interface Props {
  /** The item to open straight away: saving it then goes back to the flowmap. */
  itemId?: string;
  currency?: string;
  pricing?: Pricing;
  /** Save an item to the catalog and to every flowmap that uses it. False when it failed. */
  onSave: (item: Product, fresh: boolean) => Promise<boolean>;
  onClose: (changed: ReadonlySet<string>) => void;
}

/** The team's catalog over the whole flowmap, in two steps: every item in rows, then the one picked, with all its details. */
export function CatalogDialog({ itemId, currency, pricing, onSave, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const catalog = useRef<LibraryHandle | null>(null);
  const [open, setOpen] = useState<OpenItem | null>(null);
  const [error, setError] = useState("");

  const close = useCallback(async () => {
    setError("");
    await catalog.current?.flush();
    if (!catalog.current?.unsaved()) return onClose(catalog.current?.changed() ?? new Set());
    setError("Couldn't save your changes. Check the connection and try again.");
  }, [onClose]);
  /** What Escape does: the step on screen says. */
  const escape = useRef<() => void>(() => {});
  if (!open) escape.current = () => void close();

  useEffect(() => {
    // Before the editor's own Escape, which would clear the selection behind the catalog.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Something open over the catalog takes it first.
      if ([...document.querySelectorAll(".modal-scrim:not(.exit-ghost), .ctx-menu:not(.exit-ghost)")].some((x) => x !== ref.current)) return;
      e.stopPropagation();
      const at = e.target as HTMLElement;
      // In a field, it only leaves the field, keeping what was typed.
      if (at.closest?.(".catalog-item input, .catalog-item select")) return at.blur();
      escape.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  return createPortal(
    <div ref={ref} className="modal-scrim catalog-scrim">
      <div className="modal catalog-modal" role="dialog" aria-modal="true" aria-labelledby="catalog-title">
        {open ? (
          <ItemStep
            key={open.item.id}
            open={open}
            escape={escape}
            currency={currency}
            pricing={pricing}
            onSave={onSave}
            onBack={() => setOpen(null)}
            onSaved={(item) => {
              if (item.id === itemId) return void close();
              void catalog.current?.load();
              setOpen(null);
            }}
          />
        ) : (
          <div className="modal-head">
            <div className="grow">
              <h2 id="catalog-title" className="text-h4">
                Catalog
              </h2>
              <span className="muted text-caption">Click an item to see and change its details.</span>
            </div>
            {error && <span className="pattern-error text-caption">{error}</span>}
            <button type="button" className="icon-btn" aria-label="Close the catalog" onClick={() => void close()}>
              <Icon name="close" />
            </button>
          </div>
        )}
        {/* Kept while an item is open, so the list is as it was on the way back. */}
        <div className="catalog-list" hidden={!!open}>
          <LibraryView itemId={itemId} onOpen={setOpen} handle={catalog} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

function ItemStep({
  open,
  escape,
  currency,
  pricing,
  onSave,
  onBack,
  onSaved,
}: Pick<Props, "currency" | "pricing" | "onSave"> & { open: OpenItem; escape: { current: () => void }; onBack: () => void; onSaved: (item: Product) => void }) {
  const { draft, setDraft, busy, error, save, leave } = useCatalogItem({ open, onSave, onSaved });
  const back = () => void leave().then((ok) => ok && onBack());
  escape.current = back;
  return (
    <>
      <div className="modal-head">
        <BackToList onClick={back} disabled={busy} />
        <div className="grow">
          <h2 id="catalog-title" className="text-h4">
            {open.fresh ? "New item" : productTitle(open.item)}
          </h2>
          <span className="muted text-caption">{open.fresh ? "Added to your team's catalog." : "Changes apply wherever this item is used."}</span>
        </div>
        {error && <span className="pattern-error text-caption">{error}</span>}
        <button type="button" className="btn" onClick={back} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn primary" onClick={() => void save()} disabled={busy}>
          Save
        </button>
      </div>
      <CatalogItemForm open={open} draft={draft} busy={busy} currency={currency} pricing={pricing} onChange={setDraft} />
    </>
  );
}
