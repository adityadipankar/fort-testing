import { useCallback, useRef, useState } from "react";
import { gap } from "@signal/tokens";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { Icon, type IconName } from "./Icon";

/** A toolbar button that opens a menu a little wider than itself: a choice (By area, By product) or a few actions (Export). */
export function MenuButton({ icon, label, items, title, "data-tour": tour }: { icon: IconName; label: string; items: MenuItem[]; title: string; "data-tour"?: string }) {
  const [at, setAt] = useState<{ x: number; y: number; right: number } | null>(null);
  const close = useCallback(() => setAt(null), []);
  // As in FileMenu: the mousedown that closes the menu shouldn't open it again on the click.
  const wasOpen = useRef(false);
  return (
    <>
      <button
        type="button"
        className={`btn${at ? " on" : ""}`}
        data-tour={tour}
        aria-haspopup="menu"
        aria-expanded={!!at}
        title={title}
        onMouseDown={() => (wasOpen.current = !!at)}
        onClick={(e) => {
          if (wasOpen.current) return void (wasOpen.current = false);
          const b = e.currentTarget.getBoundingClientRect();
          setAt({ x: b.left, y: b.bottom + gap.xs, right: b.right });
        }}
      >
        <Icon name={icon} /> {label} <Icon name="chevron" size="2xs" />
      </button>
      {at && <ContextMenu at={at} items={items} label={label} onClose={close} />}
    </>
  );
}
