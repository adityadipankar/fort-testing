import { cableSchedule, cableScheduleTable, duplicateCableIds, signalName, updateConnection, type CableRow, type RoomDesign } from "@signal/core";
import { LABEL_STOCKS, labelSheetCount, labelSheetHtml } from "@signal/report";
import { useMemo, useState } from "react";
import { TextField } from "../editor/PropertiesPanel";
import type { Editor } from "../editor/useEditor";
import { Icon } from "../ui/Icon";
import { Popover, type Anchor } from "../ui/Popover";
import { Select } from "../ui/Select";
import { downloadCsv, downloadXlsx, fileName, printHtml } from "../ui/download";
import { logged } from "../editor/exports";

const STOCK_KEY = "rigg.labels.stock";

/**
 * The cable schedule: every cable on the flowmap with its ID, both ends,
 * signal, cable type and length. Exports to CSV and Excel, and prints label
 * sheets (one label per cable end) for the installers.
 */
export function CablesView({ editor: ed, design, onShow }: { editor: Editor; design: RoomDesign; onShow: (connectionId: string) => void }) {
  const rows = useMemo(() => cableSchedule(design, ed.lookup, ed.cableIdPattern), [design, ed.lookup, ed.cableIdPattern]);
  const dups = useMemo(() => duplicateCableIds(design), [design]);
  const [labels, setLabels] = useState<Anchor | null>(null);
  const option = ed.option!;
  const baseName = [ed.room?.code || ed.room?.name, option.name];
  const table = () => ({ name: "Cables", ...cableScheduleTable(rows) });
  const set = (id: string, cable: Partial<RoomDesign["connections"][number]["cable"]>) => {
    const c = design.connections.find((x) => x.id === id);
    if (c) ed.apply(updateConnection(design, id, { cable: { ...c.cable, ...cable } }));
  };
  const noCable = rows.filter((r) => !r.productId).length;
  const noLength = rows.filter((r) => r.lengthM === undefined).length;
  const totalM = rows.reduce((n, r) => n + (r.lengthM ?? 0), 0);

  return (
    <div className="bom cable-schedule">
      <div className="row">
        <div className="grow">
          <h1 className="text-h3">Cable schedule</h1>
          <div className="muted mt-xs">
            {ed.room?.name} · {option.name} · {rows.length} cable{rows.length === 1 ? "" : "s"}
          </div>
        </div>
        <button className="btn" onClick={() => (downloadCsv(fileName([...baseName, "Cables"], "csv"), table()), logged("option", option.id, "csv", "cables"))} disabled={!rows.length} title="Download the schedule as CSV">
          <Icon name="download" /> CSV
        </button>
        <button className="btn" onClick={() => (downloadXlsx(fileName([...baseName, "Cables"], "xlsx"), table()), logged("option", option.id, "xlsx", "cables"))} disabled={!rows.length} title="Download the schedule as an Excel workbook">
          <Icon name="download" /> Excel
        </button>
        <button
          className="btn primary"
          disabled={!rows.length}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setLabels({ x: r.right - 300, y: r.bottom + 6 });
          }}
          title="Print a sheet of cable labels, one for each end"
        >
          <Icon name="pdf" /> Labels
        </button>
      </div>
      {(dups.size > 0 || noCable > 0 || noLength > 0) && (
        <div className="gaps">
          <strong>Before you print</strong>
          <ul>
            {dups.size > 0 && <li>Used twice: {[...dups].join(", ")}. Give one of each pair a new ID.</li>}
            {noCable > 0 && (
              <li>
                {noCable} cable{noCable === 1 ? " has" : "s have"} no cable type chosen
              </li>
            )}
            {noLength > 0 && (
              <li>
                {noLength} cable{noLength === 1 ? " has" : "s have"} no length
              </li>
            )}
          </ul>
        </div>
      )}
      <table>
        <thead>
          <tr>
            <th className="cable-id">ID</th>
            <th>From</th>
            <th>To</th>
            <th>Signal</th>
            <th>Cable</th>
            <th className="num cable-len">Length (m)</th>
            <th>Note</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <Row key={r.connectionId} row={r} dup={dups.has(r.id)} readOnly={ed.readOnly} set={set} onShow={onShow} />
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="empty">
                No cables yet. Connect two ports on the flowmap and each cable gets an ID here.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="bom-foot">
        <span className="muted text-caption">
          IDs follow the team pattern <span className="mono">{ed.cableIdPattern}</span>
        </span>
        <div className="grow" />
        <div className="bom-total">
          <small>Total length</small>
          <strong>{totalM ? `${Number(totalM.toFixed(1))} m` : "–"}</strong>
        </div>
      </div>
      {labels && <LabelsPopover anchor={labels} rows={rows} caption={ed.room?.code ?? ""} title={fileName([...baseName, "Cable labels"], "pdf").replace(/\.pdf$/, "")} optionId={option.id} onClose={() => setLabels(null)} />}
    </div>
  );
}

function Row({ row: r, dup, readOnly, set, onShow }: { row: CableRow; dup: boolean; readOnly: boolean; set: (id: string, cable: { tag?: string; lengthM?: number }) => void; onShow: (id: string) => void }) {
  const end = (e: CableRow["from"]) => (
    <div className="cable-end">
      <div>
        <span className="mono">{e.ref}</span> {e.device}
      </div>
      <div className="muted text-caption">
        {e.port}
        {e.location ? ` · ${e.location}` : ""}
      </div>
    </div>
  );
  return (
    <tr className={dup ? "dup" : ""}>
      <td>
        <TextField value={r.id} mono disabled={readOnly} placeholder="Auto" onCommit={(v) => set(r.connectionId, { tag: v.trim().slice(0, 40) || undefined })} />
      </td>
      <td>{end(r.from)}</td>
      <td>{end(r.to)}</td>
      <td>{signalName(r.signal)}</td>
      <td className={r.cableType ? "" : "muted"}>{r.cableType || "Not chosen"}</td>
      <td className="num">
        <TextField
          value={r.lengthM !== undefined ? String(r.lengthM) : ""}
          mono
          disabled={readOnly}
          placeholder="–"
          onCommit={(v) => {
            const n = Number(v);
            set(r.connectionId, { lengthM: v === "" || !(n > 0) ? undefined : n });
          }}
        />
      </td>
      <td className="notes">
        <div className="row">
          <span className="grow ellipsis">{[r.label, r.note].filter(Boolean).join(" · ")}</span>
          <button className="icon-btn" title="Show on the flowmap" aria-label={`Show ${r.id} on the flowmap`} onClick={() => onShow(r.connectionId)}>
            <Icon name="flow" size="sm" />
          </button>
        </div>
      </td>
    </tr>
  );
}

function LabelsPopover({ anchor, rows, caption, title, optionId, onClose }: { anchor: Anchor; rows: CableRow[]; caption: string; title: string; optionId: string; onClose: () => void }) {
  const [stock, setStockState] = useState(() => localStorage.getItem(STOCK_KEY) ?? LABEL_STOCKS[0]!.id);
  const setStock = (id: string) => (setStockState(id), localStorage.setItem(STOCK_KEY, id));
  const [perCable, setPerCable] = useState<1 | 2>(2);
  const [skip, setSkip] = useState(0);
  const input = { cables: rows, stock, perCable, skip, caption };
  const count = labelSheetCount(input);
  return (
    <Popover anchor={anchor} onClose={onClose} width="md">
      <div className="popover-head">
        <div className="eyebrow">Print cable labels</div>
      </div>
      <div className="popover-tools labels-form">
        <label className="field stacked">
          <span>Label sheet</span>
          <Select value={stock} onChange={(e) => setStock(e.target.value)}>
            {LABEL_STOCKS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </label>
        <div className="seg" role="group" aria-label="Labels per cable">
          <button className={perCable === 2 ? "on" : ""} aria-pressed={perCable === 2} onClick={() => setPerCable(2)}>
            Both ends
          </button>
          <button className={perCable === 1 ? "on" : ""} aria-pressed={perCable === 1} onClick={() => setPerCable(1)}>
            One per cable
          </button>
        </div>
        <label className="field stacked">
          <span>Skip labels already used on the first sheet</span>
          <input className="input mono" type="number" min={0} max={count.perPage - 1} value={skip} onChange={(e) => setSkip(Math.max(0, Math.min(count.perPage - 1, Number(e.target.value) || 0)))} />
        </label>
        <div className="muted text-caption">
          {count.labels} labels on {count.pages} sheet{count.pages === 1 ? "" : "s"}. Print at 100% (actual size), not “fit to page”.
        </div>
        <button
          className="btn primary"
          onClick={() => {
            printHtml(labelSheetHtml(input), title);
            logged("option", optionId, "pdf", "cable-labels");
            onClose();
          }}
        >
          <Icon name="pdf" /> Print or save as PDF
        </button>
      </div>
    </Popover>
  );
}
