import { SurveyMedia } from "../ui/SurveyMedia";
import {
  AreaKind,
  OBJECT_TYPES,
  areaForShape,
  areaKindLabel,
  defaultObjectName,
  deleteAnnotation,
  deleteFixture,
  deleteObject,
  deleteShape,
  shapeToObject,
  duplicateObject,
  edgeLength,
  getObjectType,
  isDefaultName,
  rotateFixture,
  flipFixture,
  setFixtureWidth,
  flipShape,
  type FlipAxis,
  rotateObject,
  rotateShape,
  ROTATION_STEP_DEG,
  setObjectRotation,
  snapRotation,
  formatRotation,
  setEdgeLength,
  shapeEdges,
  updateAnnotation,
  updateArea,
  updateObject,
  type Annotation,
  type Area,
  type DeviceObject,
  type Fixture,
  type Mount,
  type RoomDesign,
  type Shape,
} from "@signal/core";
import { lengthFieldValue, parseLength } from "@signal/core";
import { useLengthUnit } from "./unit";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { newId } from "../api";
import { Field, TextField } from "../editor/PropertiesPanel";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";
import { TechIcon, techContext } from "../ui/TechIcon";
import { CoverageSection } from "./PlanControls";
import type { SurveySelection } from "./SurveyCanvas";
import { confirmDeleteArea } from "../ui/Dialog";

/**
 * The right-hand pane of the desktop survey editor. What the Rigg Survey app
 * asks in its bottom sheets (object details, area, measured length, note) is
 * edited here, next to the plan.
 */

const MOUNTS: { value: Mount; label: string }[] = [
  { value: "wall", label: "Wall" },
  { value: "ceiling", label: "Ceiling" },
  { value: "floor", label: "Floor" },
  { value: "table", label: "Table" },
  { value: "other", label: "Other" },
];
const TYPE_OPTIONS = OBJECT_TYPES.filter((t) => t.group !== "rack");

export interface SurveyPanelProps {
  /** The room whose sketch this is (survey media is read through it). */
  roomId: string;
  design: RoomDesign;
  selection: SurveySelection;
  apply: (d: RoomDesign) => void;
  select: (s: SurveySelection) => void;
  flash: (m: string) => void;
  /** Turn a drawn outline that isn't an area yet into one. */
  makeArea: (shapeId: string) => void;
  /** The measurement to focus, after its chip was clicked on the plan. */
  focusEdge: { shapeId: string; index: number; n: number } | null;
  /** A note being placed: written here, then added to the plan. */
  pendingNote: { kind: "text" | "info" } | null;
  onNoteSave: (text: string) => void;
  onNoteCancel: () => void;
  overview: ReactNode;
  /** Shown instead of everything else (setting the plan's scale). */
  override?: ReactNode;
}

/** A multi-line field that commits on blur (⌘/Ctrl + Enter too), like TextField. */
function NotesField({ value, onCommit, placeholder, autoFocus }: { value: string; onCommit: (v: string) => void; placeholder?: string; autoFocus?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return (
    <textarea
      className="textarea multi"
      rows={3}
      value={draft ?? value}
      placeholder={placeholder}
      autoFocus={autoFocus}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.target as HTMLTextAreaElement).blur();
        if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}

export function SurveyPanel(p: SurveyPanelProps) {
  const { design, selection } = p;
  if (p.override) return <>{p.override}</>;
  if (p.pendingNote) return <NewNote {...p} kind={p.pendingNote.kind} />;
  if (selection?.kind === "object") {
    const o = design.objects.find((x) => x.id === selection.id);
    if (o) return <ObjectPane {...p} object={o} />;
  }
  if (selection?.kind === "shape") {
    const s = design.sketch.shapes.find((x) => x.id === selection.id);
    if (s) return <ShapePane {...p} shape={s} area={areaForShape(design, s.id)} />;
  }
  if (selection?.kind === "fixture") {
    const f = design.sketch.fixtures.find((x) => x.id === selection.id);
    if (f) return <FixturePane {...p} fixture={f} />;
  }
  if (selection?.kind === "annotation") {
    const a = design.sketch.annotations.find((x) => x.id === selection.id);
    if (a) return <NotePane {...p} note={a} />;
  }
  return <aside className="panel right">{p.overview}</aside>;
}

function ObjectPane(p: SurveyPanelProps & { object: DeviceObject }) {
  const unit = useLengthUnit();
  const { object: o, design, apply } = p;
  const set = (patch: Partial<DeviceObject>) => apply(updateObject(design, o.id, patch));
  const type = getObjectType(o.objectType);
  const area = o.placement.kind === "area" ? design.areas.find((a) => a.id === (o.placement as { areaId: string }).areaId) : undefined;
  const photos = o.media.filter((m) => m.kind === "photo").length;
  const audio = o.media.filter((m) => m.kind === "audio").length;
  const videos = o.media.filter((m) => m.kind === "video").length;
  const ctx = techContext(o.mount ?? "floor");
  return (
    <aside className="panel right">
      <div className="section">
        <div className="survey-obj-head">
          <TechIcon context={ctx} mark="object" size="lg" />
          <div className="grow">
            <div className="w-semibold ellipsis">{type?.label ?? o.name}</div>
            <div className="text-mono-xs muted">
              {o.ref}
              {area ? ` · ${area.name}` : o.placement.kind === "rack" ? "" : " · Room (no area)"}
            </div>
          </div>
        </div>
      </div>
      <div className="section">
        <h3>Details</h3>
        <Field label="Label">
          <TextField value={o.name} placeholder={defaultObjectName(design, o.objectType, o.id)} onCommit={(v) => set({ name: v.trim() || defaultObjectName(design, o.objectType, o.id) })} />
        </Field>
        <Field label="Type">
          <Select
            value={o.objectType}
            onChange={(e) => {
              const objectType = e.target.value;
              // Keep a name someone typed; rename one the app made up ("Wall object 2" → "Projector 1").
              const auto = !o.name.trim() || isDefaultName(o.name, type?.label ?? "Object");
              set({ objectType, name: auto ? defaultObjectName(design, objectType, o.id) : o.name });
            }}
          >
            {!type && <option value={o.objectType}>{o.objectType}</option>}
            {TYPE_OPTIONS.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Mount">
          <Select value={o.mount ?? ""} onChange={(e) => set({ mount: e.target.value as Mount })}>
            {!o.mount && <option value="">—</option>}
            {MOUNTS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Rotation">
          <TextField
            key={`rot-${o.id}-${o.rotationDeg ?? 0}`}
            value={formatRotation(o.rotationDeg ?? 0)}
            mono
            onCommit={(v) => {
              const n = parseFloat(v.replace("°", "").replace(",", "."));
              if (Number.isFinite(n)) apply(setObjectRotation(design, o.id, snapRotation(n)));
            }}
          />
        </Field>
        <Field label={`Height AFF (${unit})`}>
          <TextField
            value={o.heightAffMm ? lengthFieldValue(o.heightAffMm, unit) : ""}
            placeholder={`e.g. ${lengthFieldValue(1200, unit)}`}
            mono
            onCommit={(v) => {
              const m = parseLength(v, unit);
              set({ heightAffMm: m !== null && m > 0 ? Math.round(m) : undefined });
            }}
          />
        </Field>
        <div className="field stacked">
          <label>Notes</label>
          <NotesField key={o.id} value={o.notes} placeholder="Mounting, cabling, anything engineering should know" onCommit={(notes) => set({ notes })} />
        </div>
      </div>
      <CoverageSection object={o} design={design} apply={apply} />
      <div className="section">
        <h3>Media</h3>
        <div className="kv">
          <span>Photos</span>
          <span>{photos}</span>
        </div>
        <div className="kv">
          <span>Voice notes</span>
          <span>{audio}</span>
        </div>
        <div className="kv">
          <span>Video</span>
          <span>{videos}</span>
        </div>
        <SurveyMedia on="rooms" id={p.roomId} media={o.media} objectName={o.name} />
        <p className="hint">Photos, voice notes and video are captured on site with the Rigg Survey app.</p>
      </div>
      <div className="section">
        <div className="col gap-sm">
          <button className="btn" disabled={!!o.locked} onClick={() => apply(rotateObject(design, o.id))}>
            <Icon name="rotate" /> Rotate 90°
          </button>
          <button className={`btn ${o.locked ? "on" : ""}`} onClick={() => (set({ locked: !o.locked || undefined }), p.flash(o.locked ? "Unlocked: drag to move" : "Locked in place"))}>
            <Icon name={o.locked ? "lock" : "unlock"} /> {o.locked ? "Unlock" : "Lock in place"}
          </button>
          <button
            className="btn"
            onClick={() => {
              const next = duplicateObject(design, o.id, () => newId("ob"));
              apply(next);
              const copy = next.objects[next.objects.length - 1];
              if (copy && copy.id !== o.id) p.select({ kind: "object", id: copy.id });
            }}
          >
            <Icon name="copy" /> Duplicate
          </button>
          <button className="btn danger ghost" onClick={() => (apply(deleteObject(design, o.id)), p.select(null))}>
            <Icon name="trash" /> Delete object
          </button>
        </div>
      </div>
    </aside>
  );
}

function EdgeField({ shape, index, apply, design, focus }: { shape: Shape; index: number; apply: (d: RoomDesign) => void; design: RoomDesign; focus: number | null }) {
  const len = edgeLength(shape, index);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focus !== null) {
      ref.current?.focus();
      ref.current?.select();
    }
  }, [focus]);
  const [draft, setDraft] = useState<string | null>(null);
  const unit = useLengthUnit();
  const value = len.measured ? lengthFieldValue(len.mm, unit) : "";
  const commit = () => {
    if (draft !== null && draft !== value) {
      const m = parseLength(draft, unit);
      apply(setEdgeLength(design, shape.id, index, m !== null && m > 0 ? Math.round(m) : null));
    }
    setDraft(null);
  };
  return (
    <div className="field">
      <label>Side {index + 1}</label>
      <div className="edge-input">
        <input
          ref={ref}
          className="input mono"
          value={draft ?? value}
          placeholder={`${lengthFieldValue(len.mm, unit)}~`}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setDraft(null);
          }}
        />
        <span className="faint text-caption">{unit}</span>
      </div>
    </div>
  );
}

function Measurements({ shape, design, apply, focusEdge }: { shape: Shape; design: RoomDesign; apply: (d: RoomDesign) => void; focusEdge: SurveyPanelProps["focusEdge"] }) {
  if (shape.kind === "circle") return null;
  const edges = shapeEdges(shape);
  return (
    <div className="section">
      <h3>Measured lengths</h3>
      {edges.map((_, i) => (
        <EdgeField key={`${shape.id}-${i}`} shape={shape} index={i} design={design} apply={apply} focus={focusEdge?.shapeId === shape.id && focusEdge.index === i ? focusEdge.n : null} />
      ))}
      <p className="hint">Lengths ending in ~ are read off the drawing. Type a measured length to replace it, or clear it to go back.</p>
    </div>
  );
}

/** Whether a drawn outline is an area (named, holds devices, starts a flowmap area) or just an object such as a table or a pillar. */
function AreaOrObject(p: SurveyPanelProps & { shape: Shape; area: Area | undefined }) {
  const { shape, area, design, apply } = p;
  const inside = area ? design.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === area.id).length : 0;
  const hint = area
    ? "An area: it has a name, holds devices and becomes an area on the flowmap"
    : inside
      ? `Just a shape on the plan. The ${inside} device${inside === 1 ? "" : "s"} in it move to the area underneath.`
      : "Just a shape on the plan, such as a table or a pillar";
  return (
    <Field label="Type">
      <Select
        value={area ? "area" : "object"}
        title={hint}
        onChange={(e) => {
          if (e.target.value === "area" && !area) p.makeArea(shape.id);
          else if (e.target.value === "object" && area) apply(shapeToObject(design, shape.id));
        }}
      >
        <option value="area">Area</option>
        <option value="object">Object</option>
      </Select>
    </Field>
  );
}

function ShapePane(p: SurveyPanelProps & { shape: Shape; area: Area | undefined }) {
  const { shape, area, design, apply } = p;
  if (!area)
    return (
      <aside className="panel right">
        <div className="section">
          <h3>{shape.kind === "line" ? "Line" : "Object"}</h3>
          {shape.kind !== "line" && <AreaOrObject {...p} shape={shape} area={area} />}
        </div>
        <Measurements shape={shape} design={design} apply={apply} focusEdge={p.focusEdge} />
        <div className="section col gap-sm">
          <div className="row gap-sm">
          <button className="btn" onClick={() => apply(rotateShape(design, shape.id, -ROTATION_STEP_DEG))} title="Turn anticlockwise">
            <Icon name="rotate" /> −{ROTATION_STEP_DEG}°
          </button>
          <button className="btn" onClick={() => apply(rotateShape(design, shape.id, ROTATION_STEP_DEG))} title="Turn clockwise">
            <Icon name="rotate" /> +{ROTATION_STEP_DEG}°
          </button>
          <button className="btn" onClick={() => apply(rotateShape(design, shape.id, 90))}>
            <Icon name="rotate" /> 90°
          </button>
        </div>
        <FlipButtons onFlip={(axis) => apply(flipShape(design, shape.id, axis))} />
        <button className="btn danger ghost" onClick={() => (apply(deleteShape(design, shape.id)), p.select(null))}>
            <Icon name="trash" /> Delete
          </button>
        </div>
      </aside>
    );
  const set = (patch: Partial<Area>) => apply(updateArea(design, area.id, patch));
  const objects = design.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === area.id);
  return (
    <aside className="panel right">
      <div className="section">
        <h3>Area</h3>
        <AreaOrObject {...p} shape={shape} area={area} />
        <Field label="Name">
          <TextField value={area.name} onCommit={(v) => v.trim() && set({ name: v.trim() })} />
        </Field>
        <Field label="Surface">
          <Select value={area.kind} onChange={(e) => set({ kind: e.target.value as AreaKind })}>
            {AreaKind.options.map((k) => (
              <option key={k} value={k}>
                {areaKindLabel(k)}
              </option>
            ))}
          </Select>
        </Field>
        <div className="field stacked">
          <label>Notes</label>
          <NotesField key={area.id} value={area.notes} placeholder="Optional" onCommit={(notes) => set({ notes })} />
        </div>
      </div>
      <Measurements shape={shape} design={design} apply={apply} focusEdge={p.focusEdge} />
      <div className="section">
        <h3>
          Objects <span className="chip">{objects.length}</span>
        </h3>
        {objects.length === 0 && <div className="faint text-caption">No objects in this area yet. Pick one from the toolbar and click inside the area.</div>}
        {objects.map((o) => (
          <button key={o.id} className="nav-item" onClick={() => p.select({ kind: "object", id: o.id })}>
            <span className="text-mono-xs muted">{o.ref}</span> <span className="ellipsis">{o.name}</span>
          </button>
        ))}
      </div>
      <div className="section col gap-sm">
        <div className="row gap-sm">
          <button className="btn" onClick={() => apply(rotateShape(design, shape.id, -ROTATION_STEP_DEG))} title="Turn anticlockwise">
            <Icon name="rotate" /> −{ROTATION_STEP_DEG}°
          </button>
          <button className="btn" onClick={() => apply(rotateShape(design, shape.id, ROTATION_STEP_DEG))} title="Turn clockwise">
            <Icon name="rotate" /> +{ROTATION_STEP_DEG}°
          </button>
          <button className="btn" onClick={() => apply(rotateShape(design, shape.id, 90))}>
            <Icon name="rotate" /> 90°
          </button>
        </div>
        <FlipButtons onFlip={(axis) => apply(flipShape(design, shape.id, axis))} />
        <button
          className="btn danger ghost"
          onClick={async () => {
            if (objects.length && !(await confirmDeleteArea(area.name, objects.length))) return;
            apply(deleteShape(design, shape.id));
            p.select(null);
          }}
        >
          <Icon name="trash" /> Delete area
        </button>
      </div>
    </aside>
  );
}

function FixturePane(p: SurveyPanelProps & { fixture: Fixture }) {
  const { fixture: f, design, apply } = p;
  const unit = useLengthUnit();
  return (
    <aside className="panel right">
      <div className="section">
        <h3>{f.kind === "door" ? "Door" : "Window"}</h3>
        <Field label={`Width (${unit})`}>
          <TextField
            key={`w-${f.id}-${f.widthMm ?? 900}`}
            value={lengthFieldValue(f.widthMm ?? 900, unit)}
            mono
            onCommit={(v) => {
              const m = parseLength(v, unit);
              if (m !== null && m > 0) apply(setFixtureWidth(design, f.id, m));
            }}
          />
        </Field>
        <div className="kv">
          <span>Rotation</span>
          <span>{f.rotationDeg}°</span>
        </div>
      </div>
      <div className="section">
        <div className="col gap-sm">
          <button className="btn" onClick={() => apply(rotateFixture(design, f.id))}>
            <Icon name="rotate" /> Rotate
          </button>
          <FlipButtons onFlip={(axis) => apply(flipFixture(design, f.id, axis))} />
          <button className="btn danger ghost" onClick={() => (apply(deleteFixture(design, f.id)), p.select(null))}>
            <Icon name="trash" /> Delete
          </button>
        </div>
      </div>
    </aside>
  );
}

function NotePane(p: SurveyPanelProps & { note: Annotation }) {
  const { note: a, design, apply } = p;
  return (
    <aside className="panel right">
      <div className="section">
        <h3>{a.kind === "info" ? "Info marker" : "Text note"}</h3>
        <div className="field stacked">
          <label>Note</label>
          <NotesField key={a.id} value={a.text} placeholder="e.g. Existing conduit behind wall" onCommit={(text) => apply(updateAnnotation(design, a.id, { text }))} />
        </div>
      </div>
      <div className="section">
        <button className="btn danger ghost" onClick={() => (apply(deleteAnnotation(design, a.id)), p.select(null))}>
          <Icon name="trash" /> Delete
        </button>
      </div>
    </aside>
  );
}

function NewNote(p: SurveyPanelProps & { kind: "text" | "info" }) {
  const [text, setText] = useState("");
  return (
    <aside className="panel right">
      <div className="section">
        <h3>{p.kind === "info" ? "Info marker" : "Text note"}</h3>
        <div className="field stacked">
          <label>Note</label>
          <textarea
            className="textarea multi"
            rows={3}
            autoFocus
            value={text}
            placeholder="e.g. Existing conduit behind wall"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && text.trim()) p.onNoteSave(text.trim());
              if (e.key === "Escape") p.onNoteCancel();
            }}
          />
        </div>
        <div className="btn-row">
          <button className="btn" onClick={p.onNoteCancel}>
            Cancel
          </button>
          <button className="btn primary" disabled={!text.trim()} onClick={() => p.onNoteSave(text.trim())}>
            Add note
          </button>
        </div>
      </div>
    </aside>
  );
}

/** Flip horizontal / vertical (also Shift+H / Shift+V on the canvas). */
function FlipButtons({ onFlip }: { onFlip: (axis: FlipAxis) => void }) {
  return (
    <div className="row gap-sm">
      <button className="btn" onClick={() => onFlip("x")} title="Flip horizontal (Shift+H)">
        <Icon name="flipH" /> Flip horizontal
      </button>
      <button className="btn" onClick={() => onFlip("y")} title="Flip vertical (Shift+V)">
        <Icon name="flipV" /> Flip vertical
      </button>
    </div>
  );
}
