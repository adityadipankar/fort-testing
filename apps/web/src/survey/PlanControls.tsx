import {
  ceilingSpeakerRadiusMm,
  coverageOf,
  distance,
  removeBackground,
  sketchHasContent,
  updateBackground,
  updateObject,
  type DeviceObject,
  type Point,
  type RoomDesign,
} from "@signal/core";
import { formatLength, lengthFieldValue, parseLength } from "@signal/core";
import { useLengthUnit } from "./unit";
import { useState } from "react";
import { Field, TextField } from "../editor/PropertiesPanel";
import { Icon } from "../ui/Icon";
import { confirmDialog } from "../ui/Dialog";

/**
 * Right-pane controls for the imported floor plan (import, scale, opacity,
 * lock) and for speaker and camera coverage.
 */

export function PlanSection({
  design,
  apply,
  busy,
  viewOnly,
  onImport,
  onScale,
}: {
  design: RoomDesign;
  apply: (d: RoomDesign) => void;
  busy: boolean;
  viewOnly: boolean;
  onImport: () => void;
  onScale: () => void;
}) {
  const bg = design.sketch.background;
  const unit = useLengthUnit();
  if (!bg)
    return (
      <div className="section">
        <h3>Floor plan</h3>
        <p className="hint">Import the architect&apos;s plan (PDF or image) to trace areas and place devices on it.</p>
        {!viewOnly && (
          <button className="btn plan-btn" disabled={busy} onClick={onImport}>
            <Icon name="plan" /> {busy ? "Importing…" : "Import floor plan"}
          </button>
        )}
      </div>
    );
  const widthMm = bg.widthPx * bg.mmPerPx;
  const heightMm = bg.heightPx * bg.mmPerPx;
  return (
    <div className="section">
      <h3>Floor plan</h3>
      <div className="kv">
        <span>File</span>
        <span className="ellipsis" title={bg.name}>
          {bg.name || "Plan"}
          {bg.page ? ` · p. ${bg.page}` : ""}
        </span>
      </div>
      <div className="kv">
        <span>Size</span>
        <span className="text-mono-xs">
          {formatLength(widthMm, unit)} × {formatLength(heightMm, unit)}
        </span>
      </div>
      {!bg.scaled && (
        <p className="hint plan-warn">
          <Icon name="alert" size="xs" /> Not to scale yet. Set the scale so lengths and coverage are right.
        </p>
      )}
      {!viewOnly && (
        <>
          <Field label="Opacity">
            <input
              type="range"
              className="plan-range"
              min={10}
              max={100}
              step={5}
              value={Math.round(bg.opacity * 100)}
              onChange={(e) => apply(updateBackground(design, { opacity: Number(e.target.value) / 100 }))}
            />
          </Field>
          <div className="col gap-sm">
            <button className={`btn ${bg.scaled ? "" : "primary"}`} onClick={onScale}>
              <Icon name="ruler" /> {bg.scaled ? "Set scale again" : "Set scale"}
            </button>
            <button className={`btn ${bg.locked ? "" : "on"}`} onClick={() => apply(updateBackground(design, { locked: !bg.locked }))}>
              <Icon name={bg.locked ? "unlock" : "lock"} /> {bg.locked ? "Unlock to move" : "Lock in place"}
            </button>
            <button className="btn" disabled={busy} onClick={onImport}>
              <Icon name="plan" /> {busy ? "Importing…" : "Replace plan"}
            </button>
            <button
              className="btn danger ghost"
              onClick={async () => {
                if (await confirmDialog({ title: "Remove the floor plan?", body: "What you drew on it stays.", action: "Remove plan", danger: true })) apply(removeBackground(design));
              }}
            >
              <Icon name="trash" /> Remove plan
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** Shown while picking the two scale points, then to type the real distance. */
export function ScalePane({
  design,
  points,
  onApply,
  onCancel,
}: {
  design: RoomDesign;
  points: Point[];
  onApply: (mm: number, withSketch: boolean) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState("");
  const hasContent = sketchHasContent(design);
  const [withSketch, setWithSketch] = useState(hasContent);
  const unit = useLengthUnit();
  const parsed = parseLength(text, unit);
  const mm = parsed !== null && parsed > 0 ? parsed : null;
  const ready = points.length === 2 && mm !== null;
  const now = points.length === 2 ? distance(points[0]!, points[1]!) : null;
  return (
    <aside className="panel right">
      <div className="section">
        <h3>
          <Icon name="ruler" /> Set scale
        </h3>
        <ol className="plan-steps">
          <li className={points.length >= 1 ? "done" : "now"}>Click a point on the plan, such as one end of a dimension line or a wall.</li>
          <li className={points.length >= 2 ? "done" : points.length === 1 ? "now" : ""}>Click a second point a known distance away.</li>
          <li className={points.length === 2 ? "now" : ""}>Type the real distance between them.</li>
        </ol>
      </div>
      {points.length === 2 && (
        <div className="section">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (ready) onApply(mm, withSketch);
            }}
          >
            <Field label="Distance">
              <input className="input mono" autoFocus value={text} placeholder={`e.g. ${formatLength(12500, unit)}`} onChange={(e) => setText(e.target.value)} />
            </Field>
            {now !== null && (
              <p className="hint">
                Measures {formatLength(now, unit)} on the plan now. A plain number is in {unit}; m, cm, mm, ft and in work too.
              </p>
            )}
            {hasContent && (
              <label className="check-label plan-check">
                <input type="checkbox" checked={withSketch} onChange={(e) => setWithSketch(e.target.checked)} /> Resize what&apos;s drawn on the plan with it
              </label>
            )}
            <div className="row plan-actions">
              <button type="submit" className="btn primary" disabled={!ready}>
                Apply scale
              </button>
              <button type="button" className="btn ghost" onClick={onCancel}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
      {points.length < 2 && (
        <div className="section">
          <button className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
      )}
    </aside>
  );
}

const deg = (v: number) => `${Math.round(v)}°`;

/** Coverage of a speaker or camera: angle, reach and direction, drawn on the plan. */
export function CoverageSection({ object: o, design, apply }: { object: DeviceObject; design: RoomDesign; apply: (d: RoomDesign) => void }) {
  const unit = useLengthUnit();
  const c = coverageOf(o);
  if (!c) return null;
  const set = (patch: NonNullable<DeviceObject["coverage"]>) => apply(updateObject(design, o.id, { coverage: { ...o.coverage, ...patch } }));
  const num = (v: string) => {
    const n = parseFloat(v.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  };
  const turn = (by: number) => set({ directionDeg: (((c.directionDeg + by) % 360) + 360) % 360 });
  return (
    <div className="section">
      <h3>
        <Icon name="coverage" /> Coverage
        <span className="grow" />
        <label className="check-label muted">
          <input type="checkbox" checked={!c.hidden} onChange={(e) => set({ hidden: !e.target.checked || undefined })} /> Show
        </label>
      </h3>
      <Field label={c.kind === "camera" ? "Field of view (°)" : "Dispersion (°)"}>
        <TextField
          value={String(c.angleDeg)}
          mono
          onCommit={(v) => {
            const n = num(v);
            if (n !== null) set({ angleDeg: Math.min(360, Math.max(1, n)) });
          }}
        />
      </Field>
      {c.shape === "circle" ? (
        <p className="hint">
          Covers {formatLength(ceilingSpeakerRadiusMm(c.angleDeg, o.heightAffMm) * 2, unit)} across at seated ear height ({formatLength(1200, unit)}), from{" "}
          {o.heightAffMm ? formatLength(o.heightAffMm, unit) : `a ${formatLength(2700, unit)} ceiling`}. Set Height AFF for the real ceiling.
        </p>
      ) : (
        <>
          <Field label={`${c.kind === "camera" ? "Range" : "Throw"} (${unit})`}>
            <TextField
              value={lengthFieldValue(c.rangeMm, unit)}
              mono
              onCommit={(v) => {
                const n = parseLength(v, unit);
                if (n !== null && n > 0) set({ rangeMm: Math.round(n) });
              }}
            />
          </Field>
          <Field label="Facing">
            <div className="row">
              <button className="icon-btn flip-x" title="Turn left 15°" onClick={() => turn(-15)}>
                <Icon name="rotate" size="sm" />
              </button>
              <TextField
                value={deg(c.directionDeg).replace("°", "")}
                mono
                onCommit={(v) => {
                  const n = num(v);
                  if (n !== null) set({ directionDeg: ((n % 360) + 360) % 360 });
                }}
              />
              <button className="icon-btn" title="Turn right 15°" onClick={() => turn(15)}>
                <Icon name="rotate" size="sm" />
              </button>
            </div>
          </Field>
          <p className="hint">Facing is in degrees: 0 is up the plan, 90 right, 180 down.</p>
        </>
      )}
    </div>
  );
}
