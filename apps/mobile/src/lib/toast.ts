/** One app-wide toast: `showToast("Added to Favorites")` from anywhere; <Toast /> in the root layout shows it. */
type Listener = (text: string, id: number) => void;
let listener: Listener | null = null;
let next = 0;

export function showToast(text: string) {
  listener?.(text, ++next);
}

export function onToast(l: Listener) {
  listener = l;
  return () => {
    if (listener === l) listener = null;
  };
}
