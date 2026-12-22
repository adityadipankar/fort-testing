import type { ReactNode } from "react";
import { Icon } from "./Icon";

/** The strip across the top of the app: one line of news, one action, and (unless it has to stay) a close button. */
export function TopStrip({
  tone = "warning",
  error,
  action,
  onClose,
  children,
}: {
  tone?: "warning" | "error";
  /** What went wrong with the action, after the text. */
  error?: string;
  action?: { label: string; busy?: boolean; run: () => void };
  onClose?: () => void;
  children: ReactNode;
}) {
  return (
    <div className={`top-strip${tone === "error" ? " error" : ""}`} role="status">
      <span>
        {children}
        {error && <span className="top-strip-error"> {error}</span>}
      </span>
      {action && (
        <button type="button" className="auth-link" disabled={action.busy} onClick={action.run}>
          {action.label}
        </button>
      )}
      {onClose && (
        <button type="button" className="top-strip-close" aria-label="Hide" onClick={onClose}>
          <Icon name="close" />
        </button>
      )}
    </div>
  );
}
