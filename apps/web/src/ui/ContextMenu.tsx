import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { gap, inset } from "@signal/tokens";
import { Icon, type IconName } from "./Icon";

export type MenuItem =
  | {
      label: string;
      onSelect?: () => void;
      danger?: boolean;
      disabled?: boolean;
      /** Keyboard shortcut shown on the right, e.g. "⌘D". */
      hint?: string;
      /** A submenu, opened by hovering the item, clicking it or pressing →. */
      items?: MenuItem[];
      /** The current value, shown after the label in the accent colour (e.g. a room's type beside "Room type"). */
      detail?: string;
      /** A second line under the label, e.g. the name of the file it opens. */
      under?: string;
      /** An icon before the label, e.g. the kind of thing a New menu adds. */
      icon?: IconName;
      /** Shown with a check mark (a view that is on). */
      checked?: boolean;
      /** Picking it leaves the menu open, to tick several in a row. */
      keepOpen?: boolean;
    }
  | "separator";

/** The pointer moves the same highlight the arrow keys do, so only one item is ever lit. */
const follow = (e: MouseEvent<HTMLButtonElement>) => {
  if (document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true });
};

/**
 * A right-click menu at the pointer. It stays inside the window, and closes on
 * Esc, a click elsewhere, scrolling or leaving the window. Arrow keys move
 * between items; Enter picks one.
 */
export function ContextMenu({ at, items, label, onClose }: { at: { x: number; y: number; /** The right edge of the button it opens from: the menu is a little wider than the button, and near the window edge lines up with it. */ right?: number }; items: MenuItem[]; label: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(at);
  /** The open submenu: which item, and where it opens. */
  const [sub, setSub] = useState<{ i: number; at: { x: number; y: number } } | null>(null);
  const openSub = (i: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setSub({ i, at: { x: r.right + gap.xs, y: r.top - inset.xs } });
  };

  // Keep it on screen: flip left or up when it would run off the edge.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    setPos({
      x: at.x + width > window.innerWidth ? Math.max(0, (at.right ?? at.x) - width) : at.x,
      y: at.y + height > window.innerHeight ? Math.max(0, at.y - height) : at.y,
    });
    el.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [at]);

  useEffect(() => {
    const away = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    // Scrolling a long menu itself isn't scrolling away from it.
    const scrolled = (e: Event) => {
      if (!(e.target instanceof Node && ref.current?.contains(e.target))) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") (e.stopPropagation(), onClose());
    };
    document.addEventListener("mousedown", away, true);
    document.addEventListener("contextmenu", away, true);
    document.addEventListener("scroll", scrolled, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("mousedown", away, true);
      document.removeEventListener("contextmenu", away, true);
      document.removeEventListener("scroll", scrolled, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  const move = (step: number) => {
    const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(i + step + buttons.length) % buttons.length]?.focus();
  };

  return (
    <div
      ref={ref}
      className="ctx-menu"
      role="menu"
      aria-label={label}
      style={{ left: pos.x, top: pos.y, minWidth: at.right === undefined ? undefined : at.right - at.x + gap.lg }}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.target instanceof Node && !e.currentTarget.contains(e.target)) return;
        if (e.key === "ArrowDown") (e.preventDefault(), move(1));
        if (e.key === "ArrowUp") (e.preventDefault(), move(-1));
        if (e.key === "Tab") (e.preventDefault(), move(e.shiftKey ? -1 : 1));
      }}
    >
      {items.map((item, i) =>
        item === "separator" ? (
          <div key={i} className="ctx-sep" role="separator" />
        ) : (
          <button
            key={i}
            type="button"
            role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-checked={item.checked}
            aria-haspopup={item.items ? "menu" : undefined}
            aria-expanded={item.items ? sub?.i === i : undefined}
            className={`ctx-item${item.under ? " two" : ""}${item.danger ? " danger" : ""}${item.items && sub?.i === i ? " open" : ""}`}
            disabled={item.disabled}
            onMouseEnter={(e) => (item.items ? openSub(i, e.currentTarget) : setSub(null))}
            onMouseMove={follow}
            onKeyDown={(e) => {
              if (item.items && e.key === "ArrowRight") (e.preventDefault(), openSub(i, e.currentTarget));
            }}
            onClick={(e) => {
              if (item.items) return openSub(i, e.currentTarget);
              if (!item.keepOpen) onClose();
              item.onSelect?.();
            }}
          >
            {item.checked !== undefined && <span className="ctx-check">{item.checked && <Icon name="check" size="xs" />}</span>}
            {item.icon && <span className="ctx-icon"><Icon name={item.icon} size="sm" /></span>}
            <span className="grow">
              {item.label}
              {item.detail && <span className="ctx-detail">{item.detail}</span>}
              {item.under && <span className="ctx-under">{item.under}</span>}
            </span>
            {item.hint && <span className="ctx-hint">{item.hint}</span>}
            {item.items && <Icon name="right" size="xs" />}
          </button>
        ),
      )}
      {sub && (() => {
        const parent = items[sub.i];
        return parent && parent !== "separator" && parent.items ? (
          <SubMenu at={sub.at} items={parent.items} label={parent.label} onClose={onClose} onBack={() => setSub(null)} />
        ) : null;
      })()}
    </div>
  );
}

/** A submenu beside its item: stays on screen, ← goes back to the parent. */
function SubMenu({ at, items, label, onClose, onBack }: { at: { x: number; y: number }; items: MenuItem[]; label: string; onClose: () => void; onBack: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(at);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    setPos({ x: at.x + width > window.innerWidth ? Math.max(0, at.x - width * 2) : at.x, y: Math.min(at.y, Math.max(0, window.innerHeight - height)) });
  }, [at]);
  return (
    <div
      ref={ref}
      className="ctx-menu ctx-sub"
      role="menu"
      aria-label={label}
      style={{ left: pos.x, top: pos.y }}
      onKeyDown={(e) => {
        const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === "ArrowDown") (e.preventDefault(), e.stopPropagation(), buttons[(i + 1) % buttons.length]?.focus());
        if (e.key === "ArrowUp") (e.preventDefault(), e.stopPropagation(), buttons[(i - 1 + buttons.length) % buttons.length]?.focus());
        if (e.key === "ArrowLeft") (e.preventDefault(), e.stopPropagation(), onBack());
      }}
    >
      {items.map((item, i) =>
        item === "separator" ? (
          <div key={i} className="ctx-sep" role="separator" />
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            className={`ctx-item${item.under ? " two" : ""}${item.danger ? " danger" : ""}`}
            disabled={item.disabled}
            onMouseMove={follow}
            onClick={() => {
              onClose();
              item.onSelect?.();
            }}
          >
            {item.checked !== undefined && <span className="ctx-check">{item.checked && <Icon name="check" size="xs" />}</span>}
            {item.icon && <span className="ctx-icon"><Icon name={item.icon} size="sm" /></span>}
            <span className="grow">
              {item.label}
              {item.detail && <span className="ctx-detail">{item.detail}</span>}
              {item.under && <span className="ctx-under">{item.under}</span>}
            </span>
            {item.hint && <span className="ctx-hint">{item.hint}</span>}
          </button>
        ),
      )}
    </div>
  );
}
