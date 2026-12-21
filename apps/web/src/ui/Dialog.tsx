import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { useExitAnimation } from "./useExitAnimation";

/**
 * The app's own confirm, prompt and notice dialogs. Never use the browser's
 * alert(), confirm() or prompt(): they don't look like the app, and a test
 * (packages/tokens/test/on-ramp.test.ts) fails if they come back.
 */
type Request =
  | { kind: "confirm"; title: string; body?: string; action: string; danger?: boolean; resolve: (ok: boolean) => void }
  | { kind: "prompt"; title: string; body?: string; fields: { label: string; value: string }[]; action: string; resolve: (v: string[] | null) => void }
  | { kind: "notice"; title: string; body?: string; resolve: () => void };

let open: ((r: Request) => void) | null = null;

/** Ask a yes/no question: resolves true when they press `action`. */
export function confirmDialog(o: { title: string; body?: string; action?: string; danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => (open ? open({ kind: "confirm", action: o.danger ? "Delete" : "OK", ...o, resolve }) : resolve(false)));
}

/** Deleting an area that has objects in it takes them with it: ask first. */
export const confirmDeleteArea = (name: string, n: number) =>
  confirmDialog({ title: `Delete ${name}?`, body: `This also deletes the ${n} object${n === 1 ? "" : "s"} in it.`, action: "Delete area", danger: true });

/** Ask for a line of text: resolves the text, or null when cancelled. */
export function promptDialog(o: { title: string; body?: string; label?: string; value?: string; action?: string }): Promise<string | null> {
  return new Promise((resolve) =>
    open
      ? open({ kind: "prompt", fields: [{ label: o.label ?? o.title, value: o.value ?? "" }], action: o.action ?? "OK", title: o.title, body: o.body, resolve: (v) => resolve(v?.[0] ?? null) })
      : resolve(null),
  );
}

/** Ask for a few short values at once: resolves them in order, or null when cancelled. */
export function formDialog(o: { title: string; body?: string; fields: { label: string; value: string }[]; action?: string }): Promise<string[] | null> {
  return new Promise((resolve) => (open ? open({ kind: "prompt", action: "Save", ...o, resolve }) : resolve(null)));
}

/** Tell them something that needs a look (most messages should be a toast instead). */
export function noticeDialog(o: { title: string; body?: string }): Promise<void> {
  return new Promise((resolve) => (open ? open({ kind: "notice", ...o, resolve }) : resolve()));
}

/** Mount once (in App). */
export function DialogHost() {
  const [req, setReq] = useState<Request | null>(null);
  useEffect(() => {
    open = setReq;
    return () => void (open = null);
  }, []);
  return req ? <Dialog key={Math.random()} req={req} done={() => setReq(null)} /> : null;
}

function Dialog({ req, done }: { req: Request; done: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [values, setValues] = useState(req.kind === "prompt" ? req.fields.map((f) => f.value) : []);
  const empty = values.some((v) => !v.trim());
  const cancel = () => {
    if (req.kind === "confirm") req.resolve(false);
    else if (req.kind === "prompt") req.resolve(null);
    else req.resolve();
    done();
  };
  const ok = () => {
    if (req.kind === "confirm") req.resolve(true);
    else if (req.kind === "prompt") {
      if (empty) return;
      req.resolve(values.map((v) => v.trim()));
    } else req.resolve();
    done();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), cancel());
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });
  return (
    <div ref={ref} className="modal-scrim" onMouseDown={cancel}>
      <form
        className={`modal dialog-modal${req.kind === "prompt" && req.fields.length === 1 ? " narrow" : ""}`}
        role={req.kind === "confirm" ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby="dialog-title"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => (e.preventDefault(), ok())}
      >
        <div className="modal-head">
          <h2 id="dialog-title" className="text-h4 grow">
            {req.title}
          </h2>
          <button type="button" className="icon-btn" onClick={cancel} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="col gap-md">
          {req.body && <p className="muted dialog-body">{req.body}</p>}
          {req.kind === "prompt" &&
            (req.fields.length === 1 ? (
              <input className="input" aria-label={req.fields[0]!.label} value={values[0]} autoFocus onFocus={(e) => e.currentTarget.select()} onChange={(e) => setValues([e.target.value])} maxLength={200} />
            ) : (
              req.fields.map((f, i) => (
                <label key={f.label} className="col gap-xs text-caption">
                  <span className="muted">{f.label}</span>
                  <input
                    className="input"
                    value={values[i]}
                    autoFocus={i === 0}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => setValues((vs) => vs.map((v, j) => (j === i ? e.target.value : v)))}
                    maxLength={40}
                  />
                </label>
              ))
            ))}
          <div className="modal-actions">
            {req.kind !== "notice" && (
              <button type="button" className="btn" onClick={cancel}>
                Cancel
              </button>
            )}
            <button
              type="submit"
              className={`btn ${req.kind === "confirm" && req.danger ? "danger-solid" : "primary"}`}
              autoFocus={req.kind !== "prompt"}
              disabled={req.kind === "prompt" && empty}
            >
              {req.kind === "notice" ? "OK" : req.action}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
