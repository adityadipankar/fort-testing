import { useEffect, useRef, useState } from "react";

const MOST = 100;

interface Kept<T> {
  past: T[];
  now: T;
  key: string;
  future: T[];
}

/**
 * Undo and redo for what is being done on the drawing, before it goes to the
 * package (Aditya, 2026-12-25). `now` is all of it, and `key` the part of it
 * that someone changes: when that is another one, a step was made. What Rigg
 * works out from it by itself, such as how thick a wall is, goes along with the
 * step it belongs to. A drag is one step, once it is let go of.
 */
export function useSteps<T>(on: boolean, now: T, keyOf: (t: T) => string, put: (t: T) => void) {
  const kept = useRef<Kept<T> | null>(null);
  const held = useRef(false);
  const joins = useRef(false);
  const [, look] = useState(0);
  useEffect(() => {
    const down = () => void (held.current = true);
    // After what letting go does itself.
    const up = () => ((held.current = false), setTimeout(() => look((n) => n + 1)));
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, []);
  const key = keyOf(now);
  useEffect(() => {
    if (!on) return void (kept.current = null);
    const k = kept.current;
    if (!k) return void (kept.current = { past: [], now, key, future: [] });
    if (k.key === key) return void (k.now = now);
    if (held.current) return;
    kept.current = joins.current ? { ...k, now, key } : { past: [...k.past, k.now].slice(-MOST), now, key, future: [] };
    joins.current = false;
    look((n) => n + 1);
  });
  const go = (back: boolean) => {
    const k = kept.current;
    const to = back ? k?.past.at(-1) : k?.future[0];
    if (!k || to === undefined || held.current) return;
    kept.current = back ? { past: k.past.slice(0, -1), now: to, key: keyOf(to), future: [k.now, ...k.future] } : { past: [...k.past, k.now], now: to, key: keyOf(to), future: k.future.slice(1) };
    put(to);
  };
  return {
    /** What changes next belongs to the step just made. */
    join: () => void (joins.current = kept.current?.key === key),
    undo: on && kept.current?.past.length ? () => go(true) : undefined,
    redo: on && kept.current?.future.length ? () => go(false) : undefined,
  };
}
