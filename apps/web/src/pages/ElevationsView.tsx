import { ADVANCED_EXPORT_FORMATS, ASSUMED_WALL_MM, drawnDesign, formatLength, getObjectType, setCeilingHeight, setObjectSurface, setWallLength, snapToWall, unitKey, unitOf, updateObject, WALL_SIDES, wallElevations, withCatalogSizes, withUnitPlace, type DeviceObject, type RoomDesign, type WallElevation, type WallSide } from "@signal/core";
import { elevationFrame, elevationHeight, elevationSvg } from "@signal/report";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { PAID_HINT } from "../billing/plan";
import { exportElevations } from "../editor/exports";
import { modKey } from "../editor/shortcuts";
import { Field } from "../editor/PropertiesPanel";
import type { Editor } from "../editor/useEditor";
import { useLengthUnit } from "../survey/unit";
import { Icon } from "../ui/Icon";
import { LengthField } from "../ui/LengthField";
import { Select } from "../ui/Select";
import { toast } from "../ui/Toast";

/** The drawing's own size, in millimetres of paper: how big its text is on screen follows from it. */
const DRAWN_W = 260;
const DRAWN_MAX_H = 95;
/** Closer than this on screen, a drag keeps the height or distance it started from. */
const HOLD_PX = 6;

/**
 * Wall elevations: each wall that has devices, drawn from the front. Drag a
 * device to move it, or type its height and distance in the list below. It is
 * the flowmap's own data, so both show the same.
 */
export function ElevationsView({ editor: ed, design, status, onShow }: { editor: Editor; design: RoomDesign; /** For the title block: "Approved". */ status: string; onShow: (objectId: string) => void }) {
  const unit = useLengthUnit();
  const [picked, setPicked] = useState<string | null>(null);
  const [moving, setMoving] = useState<{ key: string; to: Spot } | null>(null);
  // At the sizes the catalog has for its products now.
  const sized = useMemo(() => withCatalogSizes(design, ed.library), [design, ed.library]);
  const shown = useMemo(() => (moving ? moveUnit(sized, moving.key, moving.to) : sized), [sized, moving]);
  const { walls, unplaced } = useMemo(() => wallElevations(shown, ed.lookup, ed.pricing.deviceTypes), [shown, ed.lookup, ed.pricing.deviceTypes]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (e.defaultPrevented || !modKey(e) || e.altKey || (t instanceof HTMLElement && ["INPUT", "TEXTAREA"].includes(t.tagName))) return;
      const key = e.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      e.preventDefault();
      if (key === "y" || e.shiftKey) ed.redo();
      else ed.undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ed.undo, ed.redo]);
  const option = ed.option!;
  const locked = option.advancedExport === false && ADVANCED_EXPORT_FORMATS.has("dxf");
  const count = walls.reduce((n, w) => n + w.devices.length, 0);
  const save = (format: "pdf" | "dxf") => () =>
    void exportElevations(format, wallElevations(drawnDesign(sized, ed.lookup, ed.pricing), ed.lookup, ed.pricing.deviceTypes).walls, design, {
      optionId: option.id,
      project: ed.tree?.name,
      room: ed.room ? { name: ed.room.name, code: ed.room.code } : undefined,
      name: option.name,
      revision: status,
      unit,
    }).catch((e: unknown) => (console.error(e), toast("Couldn't make that file. Try again, or pick another format.")));

  return (
    <div className="bom cable-schedule elevations">
      <div className="row">
        <div className="grow">
          <h1 className="text-h3">Wall elevations</h1>
          <div className="muted mt-xs">
            {ed.room?.name} · {option.name} · {count} device{count === 1 ? "" : "s"} on {walls.length} wall{walls.length === 1 ? "" : "s"}
          </div>
        </div>
        <button className="btn" onClick={save("dxf")} disabled={!walls.length} title={`All walls at full size, for AutoCAD and other CAD${locked ? ` (${PAID_HINT})` : ""}`}>
          <Icon name="download" /> DXF
        </button>
        <button className="btn primary" onClick={save("pdf")} disabled={!walls.length} title="An A3 sheet for each wall, to scale">
          <Icon name="pdf" /> PDF
        </button>
      </div>
      {unplaced.length > 0 && (
        <section className="elevation">
          <h2 className="text-h4">Not on a wall yet</h2>
          <table>
            <thead>
              <tr>
                <th className="tag">Tag</th>
                <th>Device</th>
                <th className="wall">Wall</th>
              </tr>
            </thead>
            <tbody>
              {unplaced.map((o) => (
                <tr key={o.id}>
                  <td className="mono">{o.ref}</td>
                  <td>{o.name}</td>
                  <td>
                    <WallSelect object={o} design={design} editor={ed} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {walls.map((w) => (
        <section className="elevation" key={w.side} aria-label={w.label}>
          <div className="elevation-head">
            <h2 className="text-h4 grow">
              {w.label}
              {w.areaName && <span className="muted"> · {w.areaName}</span>}
            </h2>
            <Field label="Length">
              <LengthField
                value={design.sketch.wallLengthsMm?.[w.side]}
                placeholder={w.length === "none" ? "Not set" : formatLength(w.lengthMm, unit)}
                title={w.length === "opposite" ? "Taken from the wall across. Type this wall's own length to change it." : "How long the wall is. Left empty, it is measured from the sketch."}
                disabled={ed.viewOnly}
                onCommit={(mm) => ed.applyPlaces(setWallLength(design, w.side, mm))}
              />
            </Field>
            <Field label="Ceiling">
              <LengthField value={design.sketch.ceilingHeightMm} placeholder="Not set" title="Finished floor to ceiling, for the whole room" disabled={ed.viewOnly} onCommit={(mm) => ed.applyPlaces(setCeilingHeight(design, mm))} />
            </Field>
          </div>
          <Drawing
            wall={w}
            picked={picked}
            onPick={setPicked}
            readOnly={ed.viewOnly}
            onMove={(key, to) => setMoving({ key, to })}
            onDrop={(key, to) => {
              setMoving(null);
              if (to) ed.applyPlaces(moveUnit(design, key, to));
            }}
          />
          <table>
            <thead>
              <tr>
                <th className="tag">Tag</th>
                <th>Device</th>
                <th className="wall">Wall</th>
                <th className="place">Height AFF</th>
                <th className="place">From left</th>
                <th className="show" aria-label="Show on the flowmap" />
              </tr>
            </thead>
            <tbody>
              {w.devices.map((d) => {
                const o = shown.objects.find((x) => x.id === d.id)!;
                const key = unitKey(d.id, d.unit);
                return (
                  <tr key={key} className={picked === key ? "on" : ""} onClick={() => setPicked(key)}>
                    <td className="mono">
                      {d.ref}
                      {d.quantity > 1 && ` ×${d.quantity}`}
                    </td>
                    <td>{d.name || getObjectType(o.objectType)?.label}</td>
                    <td>
                      <WallSelect object={o} unit={d.unit} design={design} side={w.side} editor={ed} />
                    </td>
                    <td>
                      <LengthField
                        value={o.heightAffMm}
                        placeholder={d.height === "usual" ? `${formatLength(d.heightMm, unit)} usual` : "Not set"}
                        title="From the finished floor to the device's center"
                        disabled={ed.viewOnly}
                        onCommit={(heightAffMm) => ed.applyPlaces(updateObject(design, d.id, { heightAffMm }))}
                      />
                    </td>
                    <td>
                      <LengthField value={d.xSet ? d.xMm : undefined} placeholder="Not set" title="From the wall's left corner to the device's center, as you face the wall" disabled={ed.viewOnly} zero onCommit={(alongWallMm) => ed.applyPlaces(moveUnit(design, key, { alongWallMm }))} />
                    </td>
                    <td className="notes">
                      <button className="icon-btn" title="Show on the flowmap" aria-label={`Show ${d.ref} on the flowmap`} onClick={() => onShow(d.id)}>
                        <Icon name="flow" size="sm" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
      {walls.length > 0 && <p className="hint">Dashed means not set yet, shown in a likely place. {!ed.viewOnly && "Drag a device to move it. Hold Shift to move it in one direction only."}</p>}
      {!walls.length && !unplaced.length && <p className="empty">No devices on a wall yet. Select a device on the flowmap and pick its wall under Mounted on.</p>}
    </div>
  );
}

type Spot = { alongWallMm?: number; heightAffMm?: number };
/** A design with one unit of a device moved. Its units share a height, and each has its own distance along the wall. */
function moveUnit(design: RoomDesign, key: string, to: Spot): RoomDesign {
  const { id, unit } = unitOf(key);
  return {
    ...design,
    objects: design.objects.map((o) => {
      if (o.id !== id) return o;
      const next = "alongWallMm" in to ? withUnitPlace(o, unit, { wall: unit === 1 ? o.wall : o.moreUnits?.[unit - 2]?.wall, alongWallMm: to.alongWallMm }) : o;
      return "heightAffMm" in to ? { ...next, heightAffMm: to.heightAffMm } : next;
    }),
  };
}

function WallSelect({ object: o, unit = 1, side, design, editor: ed }: { object: DeviceObject; /** Which of its units, once they are apart. */ unit?: number; side?: WallSide; design: RoomDesign; editor: Editor }) {
  return (
    <Select value={side ?? ""} disabled={ed.viewOnly} aria-label={`Wall for ${o.ref}`} onChange={(e) => {
        const wall = e.target.value as WallSide;
        // Without a distance it would go back in with the others, so it starts halfway along the other wall.
        if (unit > 1) ed.applyPlaces({ ...design, objects: design.objects.map((x) => (x.id === o.id ? withUnitPlace(x, unit, { wall, alongWallMm: Math.round((wallElevations(design, ed.lookup).walls.find((w) => w.side === wall)?.lengthMm ?? ASSUMED_WALL_MM) / 2) }) : x)) });
        else ed.applyPlaces(setObjectSurface(design, o.id, wall, ed.lookup));
      }}>
      {!side && <option value="">Pick a wall</option>}
      {WALL_SIDES.map((w) => (
        <option key={w.id} value={w.id}>
          {w.label}
        </option>
      ))}
    </Select>
  );
}

interface Drag {
  /** Which unit of which device: "ob_1#2". */
  key: string;
  /** Where it was taken hold of, on screen. */
  x: number;
  y: number;
  /** Where the device was, and millimetres of wall for one pixel. */
  xMm: number;
  heightMm: number;
  mmPerPx: number;
  to?: Spot;
}

const keyOf = (g: SVGGElement) => unitKey(g.dataset.id ?? "", Number(g.dataset.unit ?? 1));

/** The wall, with devices that can be dragged about on it. */
function Drawing({ wall, picked, onPick, readOnly, onMove, onDrop }: { wall: WallElevation; picked: string | null; onPick: (key: string) => void; readOnly: boolean; onMove: (key: string, to: Spot) => void; onDrop: (key: string, to?: Spot) => void }) {
  const unit = useLengthUnit();
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const opts = { unit, width: DRAWN_W, height: elevationHeight(wall, DRAWN_W, DRAWN_MAX_H) };
  const svg = elevationSvg(wall, opts);
  useEffect(() => {
    box.current?.querySelectorAll<SVGGElement>(".el-device").forEach((g) => g.classList.toggle("on", keyOf(g) === picked));
  }, [picked, svg]);

  const start = (e: PointerEvent) => {
    const g = (e.target as Element).closest<SVGGElement>(".el-device");
    const key = g && keyOf(g);
    const d = wall.devices.find((x) => unitKey(x.id, x.unit) === key);
    if (!key || !d || e.button !== 0) return;
    onPick(key);
    if (readOnly) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pxPerPaper = box.current!.getBoundingClientRect().width / DRAWN_W;
    drag.current = { key, x: e.clientX, y: e.clientY, xMm: d.xMm, heightMm: d.heightMm, mmPerPx: 1 / (pxPerPaper * elevationFrame(wall, opts).scale) };
  };
  const move = (e: PointerEvent) => {
    const g = drag.current;
    if (!g) return;
    let [dx, dy] = [e.clientX - g.x, e.clientY - g.y];
    if (e.shiftKey) Math.abs(dx) >= Math.abs(dy) ? (dy = 0) : (dx = 0);
    const at = snapToWall(wall, g.xMm + dx * g.mmPerPx, g.heightMm - dy * g.mmPerPx, unit);
    // What it wasn't moved in stays as it was, so a usual height isn't written down as a chosen one.
    g.to = {
      ...(Math.abs(dx) < HOLD_PX ? {} : { alongWallMm: at.alongWallMm }),
      ...(Math.abs(dy) < HOLD_PX ? {} : { heightAffMm: at.heightAffMm }),
    };
    onMove(g.key, g.to);
  };
  const end = (keep: boolean) => () => {
    const g = drag.current;
    drag.current = null;
    if (!g) return;
    onDrop(g.key, keep && g.to && Object.keys(g.to).length ? g.to : undefined);
  };
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && drag.current && end(false)();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  });

  return <div ref={box} className={`elevation-drawing${readOnly ? "" : " editable"}`} onPointerDown={start} onPointerMove={move} onPointerUp={end(true)} onPointerCancel={end(false)} dangerouslySetInnerHTML={{ __html: svg }} />;
}
