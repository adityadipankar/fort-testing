import type { ReactNode } from "react";
import { size, space } from "@signal/tokens";
import { linkProps } from "../router";
import { BrandMark } from "./Brand";

/** The panes beside an editor's stage: whether there is a left one, and how wide the right one is (null when hidden). */
export interface EditorPanes {
  left: boolean;
  right: number | null;
}

/** Space a page preview leaves at the top for header cards that float over it. */
export const HEAD_ROOM = size["editor-head"] + space[6];

/** Below this the right pane's header shows its secondary buttons as icons; their tooltips keep the words. */
const TIGHT = size["pane-tight-w"];

/**
 * An editor's header: the Rigg mark and file name on the left, the file's
 * controls on the right. In an editor with side panes (`panes`) there is no bar
 * across the top: the left part heads the left pane, the right part heads the
 * right one, and the canvas between them runs the full height. Where a pane is
 * hidden or the editor has none, its part floats over the canvas instead.
 * The shell must carry the class "folded" and the pane widths (--left-w, --right-w).
 */
export function EditorHeader({ panes, left, right, notice }: { panes?: EditorPanes; left: ReactNode; right?: ReactNode; notice?: ReactNode }) {
  const float = (on: boolean) => (panes && on ? " float" : "");
  const tight = panes && panes.right !== null && panes.right < TIGHT;
  return (
    <header className="topbar">
      <div className={`topbar-left${float(!panes?.left)}`}>
        <a className="topbar-home" title="Dashboard" aria-label="Go to dashboard" {...linkProps("/")}>
          <BrandMark size={28} neutral />
        </a>
        {left}
      </div>
      {notice && <div className={`topbar-notice${panes?.right === null ? " low" : ""}`}>{notice}</div>}
      {right && <div className={`topbar-right${float(panes?.right === null)}${tight ? " tight" : ""}`}>{right}</div>}
    </header>
  );
}
