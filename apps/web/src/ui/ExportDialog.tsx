import { useCallback, useEffect, useRef, useState } from "react";
import { DRAWING_FORMATS, type DrawingFormat, type DrawingOptions } from "../editor/exports";
import { Icon } from "./Icon";
import { Select } from "./Select";
import { toast } from "./Toast";
import { useExitAnimation } from "./useExitAnimation";

/*
 * Export… (Advanced): every drawing format in one dialog, with the settings
 * the quick menu items leave at their defaults: image size, transparent
 * background, margin, PDF paper, and the tables on an HTML page.
 */

interface ExportRequest {
  /** "Flowmap" or "Sketch". */
  what: "Flowmap" | "Sketch";
  run: (format: DrawingFormat, opts: DrawingOptions) => Promise<void> | void;
}

let openExport: ((req: ExportRequest) => void) | null = null;

/** Open the Advanced export dialog. */
export function advancedExport(req: ExportRequest) {
  openExport?.(req);
}

/** Mount once (in App). */
export function ExportHost() {
  const [req, setReq] = useState<ExportRequest | null>(null);
  useEffect(() => {
    openExport = setReq;
    return () => {
      openExport = null;
    };
  }, []);
  const close = useCallback(() => setReq(null), []);
  return req ? <ExportDialog req={req} onClose={close} /> : null;
}

const SIZES = [1, 2, 3, 4] as const;
const MARGINS = [
  { label: "None", value: 0 },
  { label: "Small", value: 24 },
  { label: "Large", value: 64 },
] as const;

/** Remembered between exports in this tab, so a repeat export is one click. */
let last: { format: DrawingFormat; opts: Required<DrawingOptions> } = {
  format: "png",
  opts: { scale: 3, transparent: false, margin: 0, paper: "A3", tables: true },
};

function ExportDialog({ req, onClose }: { req: ExportRequest; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [format, setFormat] = useState<DrawingFormat>(last.format);
  const [opts, setOpts] = useState(last.opts);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<DrawingOptions>) => setOpts((o) => ({ ...o, ...patch }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const info = DRAWING_FORMATS.find((f) => f.format === format)!;
  const raster = format === "png" || format === "jpeg";
  const margined = raster || format === "svg" || format === "html";
  const go = async () => {
    setBusy(true);
    last = { format, opts };
    try {
      await req.run(format, opts);
      onClose();
    } catch (e) {
      console.error(e);
      toast("Couldn't make that file. Try again, or pick another format.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal proposal-modal" role="dialog" aria-modal="true" aria-labelledby="export-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2 id="export-title" className="text-h4 ellipsis">
              Export {req.what.toLowerCase()}
            </h2>
            <span className="muted text-caption">Pick a format and how the file should look.</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>

        <div className="proposal-row">
          <span className="proposal-label">Format</span>
          <Select value={format} onChange={(e) => setFormat(e.target.value as DrawingFormat)} aria-label="Format">
            {DRAWING_FORMATS.map((f) => (
              <option key={f.format} value={f.format}>
                {f.label}
              </option>
            ))}
          </Select>
          <span className="muted text-caption">{info.hint}</span>
        </div>

        {raster && (
          <div className="proposal-row">
            <span className="proposal-label">Size</span>
            <div className="seg" role="radiogroup" aria-label="Image size">
              {SIZES.map((s) => (
                <button key={s} type="button" role="radio" aria-checked={opts.scale === s} className={opts.scale === s ? "on" : ""} onClick={() => set({ scale: s })}>
                  {s}×
                </button>
              ))}
            </div>
            {format === "png" && (
              <label className="check-label">
                <input type="checkbox" checked={opts.transparent} onChange={(e) => set({ transparent: e.target.checked })} />
                Transparent background
              </label>
            )}
          </div>
        )}

        {margined && (
          <div className="proposal-row">
            <span className="proposal-label">Margin</span>
            <div className="seg" role="radiogroup" aria-label="Margin">
              {MARGINS.map((m) => (
                <button key={m.value} type="button" role="radio" aria-checked={opts.margin === m.value} className={opts.margin === m.value ? "on" : ""} onClick={() => set({ margin: m.value })}>
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {format === "pdf" && (
          <div className="proposal-row">
            <span className="proposal-label">Paper</span>
            <div className="seg" role="radiogroup" aria-label="Paper">
              {(["A3", "A4"] as const).map((p) => (
                <button key={p} type="button" role="radio" aria-checked={opts.paper === p} className={opts.paper === p ? "on" : ""} onClick={() => set({ paper: p })}>
                  <span className="page-glyph landscape" aria-hidden />
                  {p} landscape
                </button>
              ))}
            </div>
          </div>
        )}

        {format === "html" && req.what === "Flowmap" && (
          <div className="proposal-row">
            <span className="proposal-label">Include</span>
            <label className="check-label">
              <input type="checkbox" checked={opts.tables} onChange={(e) => set({ tables: e.target.checked })} />
              Bill of materials and cable schedule
            </label>
          </div>
        )}

        <div className="proposal-foot">
          <span className="muted text-caption grow">{format === "pdf" ? 'Choose "Save as PDF" in the print dialog to download it.' : ""}</span>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn primary" disabled={busy} onClick={() => void go()}>
            {busy ? "Exporting…" : "Export"}
          </button>
        </div>
      </div>
    </div>
  );
}
