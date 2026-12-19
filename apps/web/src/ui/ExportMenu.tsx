import { gap } from "@signal/tokens";
import { useCallback, useRef, useState } from "react";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { Icon } from "./Icon";
import { toast } from "./Toast";

/**
 * An "Export" button in a top bar that drops down a menu of file formats.
 * Each item may be async; a failure shows a toast instead of failing silently.
 */
export function ExportMenu({ items, label = "Export", disabled }: { items: (MenuItem | { label: string; run: () => void | Promise<void>; disabled?: boolean })[]; label?: string; disabled?: boolean }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const close = useCallback(() => setAt(null), []);
  // The open menu closes itself on any mousedown outside it, this button's too: then the click shouldn't reopen it.
  const wasOpen = useRef(false);
  const menu: MenuItem[] = items.map((it) =>
    it === "separator" || "onSelect" in it
      ? it
      : {
          label: it.label,
          disabled: it.disabled,
          onSelect: () => {
            void Promise.resolve()
              .then(it.run)
              .catch((e: unknown) => {
                console.error(e);
                toast("Couldn't make that file. Try again, or pick another format.");
              });
          },
        },
  );
  return (
    <>
      <button
        type="button"
        className="btn"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={!!at}
        title="Download as an image, PDF, CAD drawing or spreadsheet"
        onMouseDown={() => (wasOpen.current = !!at)}
        onClick={(e) => {
          if (wasOpen.current) return void (wasOpen.current = false);
          const r = e.currentTarget.getBoundingClientRect();
          setAt({ x: r.left, y: r.bottom + gap.xs });
        }}
      >
        <Icon name="download" size="sm" /> {label}
      </button>
      {at && <ContextMenu at={at} items={menu} label={`${label} options`} onClose={close} />}
    </>
  );
}
