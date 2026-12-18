import { navigate, useHistoryNav } from "../router";
import { Icon } from "./Icon";

/**
 * Back and forward through pages opened from the dashboard (the browser's
 * own history), at the top left of the right-hand pane. With nothing to go
 * back to, Back opens `fallback` (e.g. a project opened from a link goes
 * to All projects).
 */
export function HistoryArrows({ fallback }: { fallback?: string }) {
  const { canBack, canForward } = useHistoryNav();
  return (
    <div className="history-arrows">
      <button
        type="button"
        className="icon-btn"
        title="Back"
        aria-label="Back"
        disabled={!canBack && !fallback}
        onClick={() => (canBack ? history.back() : fallback && navigate(fallback))}
      >
        <Icon name="arrowLeft" />
      </button>
      <button type="button" className="icon-btn" title="Forward" aria-label="Forward" disabled={!canForward} onClick={() => history.forward()}>
        <Icon name="arrowRight" />
      </button>
    </div>
  );
}
