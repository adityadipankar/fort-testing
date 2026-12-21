import { goPage, navigate, useHistoryNav } from "../router";
import { Icon } from "./Icon";

/**
 * Back and forward through dashboard pages (the browser's own history),
 * at the top left of the right-hand pane. They never open an editor: a
 * sketch, flowmap, BOM, proposal or invoice in between is skipped. With nothing to go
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
        onClick={() => (canBack ? goPage(-1) : fallback && navigate(fallback))}
      >
        <Icon name="arrowLeft" />
      </button>
      <button type="button" className="icon-btn" title="Forward" aria-label="Forward" disabled={!canForward} onClick={() => goPage(1)}>
        <Icon name="arrowRight" />
      </button>
    </div>
  );
}
