import { useEffect, useRef, useState } from "react";

/**
 * A name (on the map or in the Layers panel) that turns into a text box on double-click.
 * Enter or clicking away saves; Escape (or an empty name) keeps the old one.
 * Changing `editKey` (e.g. from a menu's Rename) opens the text box too.
 */
export function EditableName({ value, readOnly, className, title, onRename, editKey }: { value: string; readOnly: boolean; className?: string; /** Tooltip on hover, for a name that may be cut short. */ title?: string; onRename: (name: string) => void; editKey?: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  const done = useRef(false);
  useEffect(() => {
    if (!editKey || readOnly) return;
    done.current = false;
    setDraft(value);
    // Only a new request opens it, not a new value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editKey]);
  if (draft === null) {
    return (
      <span
        className={`map-name ${className ?? ""}`}
        title={title}
        onDoubleClick={
          readOnly
            ? undefined
            : (e) => {
                e.stopPropagation();
                done.current = false;
                setDraft(value);
              }
        }
      >
        {value}
      </span>
    );
  }
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    const name = draft.trim();
    if (save && name && name !== value) onRename(name);
    setDraft(null);
  };
  return (
    <input
      className="map-name-input"
      aria-label="Name"
      autoFocus
      value={draft}
      size={Math.max(draft.length, 4)}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true)}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(true);
        if (e.key === "Escape") finish(false);
      }}
    />
  );
}
