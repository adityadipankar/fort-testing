import { useEffect, useSyncExternalStore } from "react";

type Toast = { id: number; text: string; action?: { label: string; run: () => void } };
let current: Toast | null = null;
let next = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** A short note at the bottom of the window, with an optional action such as Undo. */
export function toast(text: string, action?: Toast["action"]) {
  current = { id: next++, text, action };
  emit();
}

export function ToastHost() {
  const t = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
  );
  useEffect(() => {
    if (!t) return;
    const timer = setTimeout(() => {
      if (current?.id === t.id) (current = null), emit();
    }, t.action ? 6000 : 3000);
    return () => clearTimeout(timer);
  }, [t]);
  if (!t) return null;
  return (
    <div className="toast" role="status">
      {t.text}
      {t.action && (
        <button
          type="button"
          className="toast-action"
          onClick={() => {
            current = null;
            emit();
            t.action!.run();
          }}
        >
          {t.action.label}
        </button>
      )}
    </div>
  );
}
