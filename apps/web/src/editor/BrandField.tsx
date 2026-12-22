import { suggestBrands } from "@signal/core";
import { useId, useMemo, useState } from "react";
import { Logo } from "../ui/Logo";

/**
 * The brand of a product: any name can be typed, and the list under the
 * field offers the team's own brands and the ones in the logo library, each
 * with its logo. Enter or leaving the field keeps what was typed.
 */
export function BrandField({ value, name, own, disabled, onCommit }: { value: string; name: string; own: readonly string[]; disabled?: boolean; onCommit: (brand: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState(-1);
  const list = useId();
  const text = draft ?? value;
  // Everything until something is typed, so the field also works as a plain dropdown.
  const options = useMemo(() => (open ? suggestBrands(draft ?? "", own, draft ? 8 : 200) : []), [open, draft, own]);
  const showList = open && options.length > 0;

  const finish = (brand: string) => {
    if (brand.trim() !== value) onCommit(brand.trim());
    setDraft(null);
    setOpen(false);
    setOn(-1);
  };
  const move = (by: number) => {
    if (!open) return setOpen(true);
    if (!options.length) return;
    const next = on < 0 ? (by > 0 ? 0 : options.length - 1) : (on + by + options.length) % options.length;
    setOn(next);
    document.getElementById(`${list}-${next}`)?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div className="brand-field">
      <Logo brand={text} name={name} size="row" />
      <input
        className="input"
        role="combobox"
        aria-label="Brand"
        aria-expanded={showList}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={showList && on >= 0 ? `${list}-${on}` : undefined}
        autoComplete="off"
        maxLength={120}
        value={text}
        disabled={disabled}
        placeholder="Any brand"
        onChange={(e) => {
          setDraft(e.target.value);
          setOpen(true);
          setOn(-1);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => finish(text)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            move(e.key === "ArrowDown" ? 1 : -1);
          } else if (e.key === "Enter") {
            finish(showList && on >= 0 ? options[on]! : text);
          } else if (e.key === "Escape" && open) {
            e.stopPropagation();
            setDraft(null);
            setOpen(false);
            setOn(-1);
          }
        }}
      />
      {showList && (
        <ul className="cell-lookup" role="listbox" id={list} aria-label="Brands">
          {options.map((b, i) => (
            <li
              key={b}
              id={`${list}-${i}`}
              role="option"
              aria-selected={i === on}
              className={i === on ? "on" : ""}
              // Before the field's blur, which would keep the typed text instead.
              onMouseDown={(e) => {
                e.preventDefault();
                finish(b);
              }}
            >
              <Logo brand={b} size="sm" />
              <span className="grow ellipsis">{b}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
