import { useCallback, useLayoutEffect, useState } from "react";

/** The ids with `id` opened or closed; the same array when nothing changes. */
export function withDevice(ids: readonly string[], id: string, open: boolean): readonly string[] {
  if (ids.includes(id) === open) return ids;
  return open ? [...ids, id] : ids.filter((x) => x !== id);
}

const storageKey = (flowmapId: string) => `rigg.flowmap.open.${flowmapId}`;

function read(flowmapId: string): readonly string[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(storageKey(flowmapId)) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/**
 * The rack devices showing all their ports on a flowmap. Selecting one opens
 * it; it then stays open, whatever is clicked next, until it is collapsed with
 * its own button. Kept for the browser tab's session, per flowmap.
 */
export function useOpenDevices(flowmapId: string, selected: { id: string } | null) {
  const [state, setState] = useState(() => ({ flowmapId, ids: read(flowmapId) }));
  if (state.flowmapId !== flowmapId) setState({ flowmapId, ids: read(flowmapId) });

  const setOpen = useCallback(
    (id: string, open: boolean) =>
      setState((s) => {
        const ids = withDevice(s.ids, id, open);
        return ids === s.ids ? s : { ...s, ids };
      }),
    [],
  );
  // By object, not id: clicking a selected device again reopens it after a collapse.
  // Before paint, so it doesn't flash closed first.
  useLayoutEffect(() => {
    if (selected) setOpen(selected.id, true);
  }, [selected, setOpen]);
  useLayoutEffect(() => {
    try {
      sessionStorage.setItem(storageKey(state.flowmapId), JSON.stringify(state.ids));
    } catch {
      // Private mode: they stay open while the flowmap is on screen.
    }
  }, [state]);

  return { ids: state.ids, setOpen };
}
