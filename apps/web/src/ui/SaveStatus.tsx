import type { SaveState } from "../editor/useEditor";
import { Icon } from "./Icon";

/**
 * Saving is silent: nothing shows while changes save normally. Only when they
 * can't reach the cloud does a cloud icon appear, with the detail on hover.
 * Both cases keep retrying on their own, so the tip says so.
 */
export function SaveStatus({ state }: { state: SaveState }) {
  if (state === "offline")
    return (
      <span className="save-status faint" role="status" title="You're offline. Your changes are kept and will sync to the cloud once you're back online.">
        <Icon name="cloudOff" size="md" />
      </span>
    );
  if (state === "error")
    return (
      <span className="save-status tone-error" role="status" title="Couldn't sync your changes to the cloud. Rigg will keep trying.">
        <Icon name="cloudError" size="md" />
      </span>
    );
  return null;
}
