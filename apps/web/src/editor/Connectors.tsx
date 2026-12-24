import { CONNECTORS, PortDirection, SignalType, guessItemType, itemTypeOf, portGroups, signalName, usualConnector, withConnector, type PortSpec, type Product, type TeamDeviceTypes } from "@signal/core";
import { useState } from "react";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";
import { Field, TextField } from "./PropertiesPanel";

const LISTED = new Set<string>(CONNECTORS.flatMap((g) => [...g.options]));
const OTHER = "\u0000other";

export const directionName = (d: PortDirection) => (d === "bidirectional" ? "" : d);

/** Pick a connector, or type one that isn't listed. Left alone, it is the usual one. */
export function ConnectorSelect({ value, usual, disabled, label, onChange }: { value?: string; usual?: string; disabled?: boolean; label: string; onChange: (v: string | undefined) => void }) {
  const [typing, setTyping] = useState(false);
  if (typing)
    return (
      <input
        className="input"
        autoFocus
        maxLength={40}
        defaultValue={value ?? ""}
        placeholder="Connector"
        aria-label={label}
        onBlur={(e) => {
          const v = e.target.value.trim();
          setTyping(false);
          if (v && v !== value) onChange(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") setTyping(false);
        }}
      />
    );
  return (
    <Select value={value ?? ""} disabled={disabled} aria-label={label} title={label} onChange={(e) => (e.target.value === OTHER ? setTyping(true) : onChange(e.target.value || undefined))}>
      <option value="">{usual ? `${usual}, usual` : "Not set"}</option>
      {value && !LISTED.has(value) && <option value={value}>{value}</option>}
      {CONNECTORS.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.options.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </optgroup>
      ))}
      <option value={OTHER}>Other…</option>
    </Select>
  );
}

/** A device's connectors, as a section of its card. Ports that are alike ("HDMI IN 1–4") are set together. */
export function ConnectorSection<P extends PortSpec & { id: string }>({ ports, product, team, readOnly, onChange }: { ports: P[]; product?: Product; team?: TeamDeviceTypes; readOnly: boolean; onChange: (ports: P[]) => void }) {
  if (!ports.length) return null;
  return (
    <div className="section">
      <h3>Connectors</h3>
      {portGroups(ports).map((g) => {
        const ids = new Set(g.ports.map((p) => p.id));
        return (
          <Field key={g.ports[0]!.id} label={g.label}>
            <ConnectorSelect
              label={`Connector for ${g.label}`}
              value={g.ports[0]!.connector}
              usual={usualConnector(g.ports[0]!, product, team)}
              disabled={readOnly}
              onChange={(v) => onChange(ports.map((p) => (ids.has(p.id) ? withConnector(p, v) : p)))}
            />
          </Field>
        );
      })}
    </div>
  );
}

/** Every port of a catalog item: rename, change, add, or take away what this product doesn't have. */
export function PortList({ product, team, readOnly, onChange }: { product: Product; team?: TeamDeviceTypes; readOnly: boolean; onChange: (ports: PortSpec[]) => void }) {
  const { ports } = product;
  const set = (i: number, next: PortSpec) => onChange(ports.map((p, k) => (k === i ? next : p)));
  const add = () => {
    const names = new Set(ports.map((p) => p.name));
    let n = ports.length + 1;
    while (names.has(`Port ${n}`)) n++;
    onChange([...ports, { name: `Port ${n}`, signal: "hdmi", direction: "in" }]);
  };
  const typical = itemTypeOf(guessItemType(product) ?? "")?.ports ?? [];
  return (
    <div className="port-list">
      {ports.length ? (
        <div className="port-list-rows">
          {ports.map((p, i) => (
            <div key={i} className="port-list-row">
              <TextField value={p.name} title="Name, as printed on the device" disabled={readOnly} onCommit={(v) => v.trim() && set(i, { ...p, name: v.trim() })} />
              <Select value={p.signal} disabled={readOnly} aria-label={`Signal of ${p.name}`} onChange={(e) => set(i, { ...p, signal: e.target.value as SignalType })}>
                {SignalType.options.map((s) => (
                  <option key={s} value={s}>
                    {signalName(s)}
                  </option>
                ))}
              </Select>
              <Select value={p.direction} disabled={readOnly} aria-label={`Direction of ${p.name}`} onChange={(e) => set(i, { ...p, direction: e.target.value as PortDirection })}>
                <option value="in">Input</option>
                <option value="out">Output</option>
                <option value="bidirectional">Both ways</option>
              </Select>
              <ConnectorSelect label={`Connector for ${p.name}`} value={p.connector} usual={usualConnector(p, product, team)} disabled={readOnly} onChange={(v) => set(i, withConnector(p, v))} />
              {!readOnly && (
                <button type="button" className="icon-btn" title="Remove this port" aria-label={`Remove ${p.name}`} onClick={() => onChange(ports.filter((_, k) => k !== i))}>
                  <Icon name="close" size="sm" />
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">No ports listed. A device that takes this product keeps the ports it has.</p>
      )}
      {!readOnly && (
        <div className="row gap-xs">
          <button type="button" className="btn" onClick={add}>
            <Icon name="plus" size="sm" /> Add a port
          </button>
          {!ports.length && typical.length > 0 && (
            <button type="button" className="btn ghost" onClick={() => onChange(typical.map((p) => ({ ...p })))}>
              Use the type's ports
            </button>
          )}
        </div>
      )}
    </div>
  );
}
