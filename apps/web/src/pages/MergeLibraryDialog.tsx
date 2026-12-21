import { CATEGORY_LABEL, formatMoney, mergeLibraryItems, priceAge, priceAgeText, type Product } from "@signal/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { Icon } from "../ui/Icon";
import { useExitAnimation } from "../ui/useExitAnimation";

const title = (p: Product) => (p.brand || p.model ? `${p.brand} ${p.model}`.trim() : p.name);
const money = (p: Product) => (p.unitPrice.amount ? formatMoney(p.unitPrice) : "No price");

/**
 * Merge library items that are the same product into one (core
 * mergeLibraryItems). Pick the one to keep; it takes what it lacks from the
 * others and the newest dated price, and the others are removed. Opened with
 * a set of likely duplicates, or with one item to find its twins by search.
 */
export function MergeLibraryDialog({ items, library, onClose, onMerged }: { items: Product[]; library: Product[]; onClose: () => void; onMerged: (kept: Product, removed: string[]) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [picked, setPicked] = useState<Product[]>(items);
  // Keep the item with the newest price by default, else the first.
  const [keepId, setKeepId] = useState(() => [...items].sort((a, b) => (b.priceUpdatedAt ?? "").localeCompare(a.priceUpdatedAt ?? ""))[0]!.id);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const keep = picked.find((p) => p.id === keepId) ?? picked[0]!;
  const others = picked.filter((p) => p.id !== keep.id);
  const result = useMemo(() => mergeLibraryItems(keep, others), [keep, others]);
  const found = useMemo(() => {
    const words = q.trim().toLowerCase();
    if (!words) return [];
    const ids = new Set(picked.map((p) => p.id));
    return library.filter((p) => !ids.has(p.id) && `${p.brand} ${p.model} ${p.name} ${p.sku}`.toLowerCase().includes(words)).slice(0, 8);
  }, [q, library, picked]);

  const merge = async () => {
    setBusy(true);
    setError("");
    try {
      const kept = await api.mergeLibrary(keep.id, others.map((p) => p.id));
      onMerged(kept, others.map((p) => p.id));
    } catch {
      setError("Couldn't merge them. Check the connection and try again.");
      setBusy(false);
    }
  };

  const now = new Date();
  return (
    <div ref={ref} className="modal-scrim" onMouseDown={() => !busy && onClose()}>
      <div className="modal merge-modal" role="dialog" aria-modal="true" aria-labelledby="merge-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2 id="merge-title" className="text-h4">
              Merge library items
            </h2>
            <span className="muted text-caption">Pick the one to keep. It fills its blanks from the others and takes the newest dated price; the others are removed.</span>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose} disabled={busy}>
            <Icon name="close" />
          </button>
        </div>
        <div className="merge-list" role="radiogroup" aria-label="Item to keep">
          {picked.map((p) => {
            const age = priceAge(p, now);
            return (
              <label key={p.id} className={`merge-row ${p.id === keep.id ? "on" : ""}`}>
                <input type="radio" name="keep" checked={p.id === keep.id} onChange={() => setKeepId(p.id)} />
                <span className="grow merge-what">
                  <span className="lib-model ellipsis">{title(p)}</span>
                  <span className="faint text-caption ellipsis">
                    {[CATEGORY_LABEL[p.category], p.sku && `SKU ${p.sku}`, p.priceSource, p.discontinued && "Discontinued"].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="num merge-price">
                  <span>{money(p)}</span>
                  <span className="faint text-caption">{age ? priceAgeText(age.days) : "Not dated"}</span>
                </span>
                {picked.length > 1 && items.length === 1 && p.id !== items[0]!.id && (
                  <button type="button" className="icon-btn" aria-label={`Leave out ${title(p)}`} onClick={() => setPicked((cur) => cur.filter((x) => x.id !== p.id))}>
                    <Icon name="close" size="sm" />
                  </button>
                )}
              </label>
            );
          })}
        </div>
        {items.length === 1 && (
          <div className="merge-find">
            <div className="search">
              <span className="search-icon">
                <Icon name="search" />
              </span>
              <input className="input" placeholder="Find the same item saved again…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find items to merge" autoFocus />
            </div>
            {found.map((p) => (
              <button
                key={p.id}
                type="button"
                className="merge-add"
                onClick={() => {
                  setPicked((cur) => [...cur, p]);
                  setQ("");
                }}
              >
                <Icon name="plus" size="sm" />
                <span className="grow ellipsis">{title(p)}</span>
                <span className="faint text-caption">{money(p)}</span>
              </button>
            ))}
          </div>
        )}
        {others.length > 0 && (
          <div className="muted text-caption">
            Keeps {title(result)} at {money(result)}
            {result.priceSource ? ` (${result.priceSource})` : ""}. Flowmaps that use the others keep their own copies.
          </div>
        )}
        {error && <div className="pattern-error text-caption">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn primary" onClick={() => void merge()} disabled={busy || !others.length}>
            <Icon name="join" />
            {others.length ? `Merge ${others.length + 1} into one` : "Merge"}
          </button>
        </div>
      </div>
    </div>
  );
}
