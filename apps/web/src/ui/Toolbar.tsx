import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type MouseEvent, type ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

/*
 * Every toolbar in the editors is made of these (Aditya, 2026-12-25): the ones
 * at the bottom of the sketch, the flowmap and the sheets, and the small ones
 * above what is selected.
 *
 * A button's `title` is its name in one or two words, with its key if it has
 * one: "Select (V)" (Aditya, 2026-12-26). How a tool works is told once it is in
 * hand, not on hovering.
 */

interface ToolbarProps extends HTMLAttributes<HTMLDivElement> {
  label: string;
  /** Floats above what it is about, where `style` puts it, instead of at the bottom of the canvas. */
  over?: boolean;
  /** Each group fills two rows, column by column. */
  twoRow?: boolean;
  /** What to do next, in a line under the buttons. */
  hint?: ReactNode;
}

export const Toolbar = forwardRef<HTMLDivElement, ToolbarProps>(function Toolbar({ label, over, twoRow, hint, className, children, onClick, ...rest }, ref) {
  /** Clicked with the pointer, a button above the canvas doesn't keep the keyboard: Enter and Delete are for what is worked on. */
  const click = (e: MouseEvent<HTMLDivElement>) => {
    onClick?.(e);
    if (over && e.detail > 0) (e.target as Element).closest("button")?.blur();
  };
  return (
    <div ref={ref} role="toolbar" aria-label={label} className={["toolbar", over && "over", twoRow && "two-row", hint !== undefined && "hinted", className].filter(Boolean).join(" ")} onClick={click} {...rest}>
      {hint === undefined ? (
        children
      ) : (
        <>
          <div className="toolbar-row">{children}</div>
          <p className="toolbar-hint" aria-live="polite">
            {hint}
          </p>
        </>
      )}
    </div>
  );
});

export const ToolGroup = (props: HTMLAttributes<HTMLDivElement>) => <div {...props} className="tool-grid" />;
export const ToolSep = () => <span className="sep" />;

interface ToolButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: IconName;
  /** Written beside the icon. */
  text?: string;
  /** For a tool that is on or off. */
  on?: boolean;
}

export const ToolButton = forwardRef<HTMLButtonElement, ToolButtonProps>(function ToolButton({ icon, text, on, className, children, ...rest }, ref) {
  return (
    <button ref={ref} type="button" aria-pressed={on} className={["icon-btn", on && "on", text && "labeled", className].filter(Boolean).join(" ")} {...rest}>
      {icon && <Icon name={icon} size="lg" />}
      {text}
      {children}
    </button>
  );
});
