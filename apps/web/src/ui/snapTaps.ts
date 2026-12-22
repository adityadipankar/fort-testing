/**
 * Trackpad taps for things that snap while they are dragged: alignment guides,
 * grid lines, rack units and ports. One tap each time something lands on a new
 * target, none while it stays there.
 */
import type { Point, SnapGuide } from "@signal/core";
import { useState } from "react";
import { trackpadTick } from "./desktopHaptic";

/** What a drag is snapped to: its guide lines, and grid lines on the axes no guide holds (pass `grid` only when the grid is on). */
export function snapKeys(guides: SnapGuide[], grid: Partial<Point> | null = null): string[] {
  const keys = guides.map((g) => `${g.axis}:${g.at.toFixed(2)}`);
  for (const axis of ["x", "y"] as const) {
    const at = grid?.[axis];
    if (at !== undefined && !guides.some((g) => g.axis === axis)) keys.push(`grid-${axis}:${at.toFixed(2)}`);
  }
  return keys;
}

export function createSnapTaps(tap: () => void = trackpadTick) {
  let held: string[] | null = null;
  return {
    /**
     * What the drag is snapped to now. The first call after `reset` only notes
     * where it starts, so picking up something already lined up is silent.
     */
    hold(keys: string[]): void {
      if (held && keys.some((k) => !held!.includes(k))) tap();
      held = keys;
    },
    /** The drag ended, or a new one starts. */
    reset(): void {
      held = null;
    },
  };
}

/** One set of taps for the life of a canvas. */
export const useSnapTaps = () => useState(() => createSnapTaps())[0];
