import { useEffect, useState, type MouseEvent, type ReactNode } from "react";

/**
 * Cards that behave like files on a desktop: one click selects (and keeps the
 * hover tools showing), a double-click or Enter opens, Esc clears the selection.
 */
export function SelectCard({
  selected,
  onSelect,
  onOpen,
  onMenu,
  title,
  className = "",
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  onOpen?: () => void;
  /** Right-click (or the menu key): selects the card and opens its menu there. */
  onMenu?: (e: MouseEvent | { clientX: number; clientY: number }) => void;
  title?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`sheet-card selectable ${className} ${selected ? "sel" : ""}`}
      title={title}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={onSelect}
      onDoubleClick={onOpen}
      onContextMenu={
        onMenu &&
        ((e) => {
          e.preventDefault();
          onSelect();
          onMenu(e);
        })
      }
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" && !e.repeat) (onOpen ?? onSelect)();
        if (e.key === " ") (e.preventDefault(), onSelect());
        if (onMenu && (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10"))) {
          e.preventDefault();
          onSelect();
          const r = e.currentTarget.getBoundingClientRect();
          onMenu({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
        }
      }}
    >
      {children}
    </div>
  );
}

/** One selected card per page, cleared by Esc (unless typing in a field). */
export function useCardSelection<T>(): [T | null, (v: T | null) => void] {
  const [sel, setSel] = useState<T | null>(null);
  useEffect(() => {
    if (sel === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) setSel(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel]);
  return [sel, setSel];
}
