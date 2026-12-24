import {
  CATEGORY_LABEL,
  DEVICE_TYPES,
  MAX_ADDED_SPECS,
  SIZE_FIELDS,
  formatSize,
  setTypeSize,
  shippedTypeSize,
  addSpec,
  changeSpec,
  deviceTypeOf,
  setTypeConnector,
  setTypeHeight,
  setTypeNeeds,
  signalName,
  specValue,
  typePorts,
  typeSpecs,
  usualTypeConnector,
  usualTypeHeight,
  usualTypeNeeds,
  formatLength,
  type DeviceSpec,
  type DeviceType,
  type Product,
  type SpecPlace,
  type TeamDeviceTypes,
} from "@signal/core";
import { useMemo, useState } from "react";
import { newId } from "../api";
import { ConnectorSelect, directionName } from "../editor/Connectors";
import { Field } from "../editor/PropertiesPanel";
import { NeedsFields } from "../editor/SiteWork";
import { useLengthUnit } from "../survey/unit";
import { Icon } from "../ui/Icon";
import { LengthField } from "../ui/LengthField";
import { Select } from "../ui/Select";
import { SizeInput } from "../ui/SizeInput";

const PLACES: { id: SpecPlace; label: string; title: string }[] = [
  { id: "flowmap", label: "Set on the flowmap", title: "The room decides it. Every tier has to match it, like the size of a display." },
  { id: "tier", label: "Left to the tier", title: "It can differ between tiers, like the brand." },
];

/** What never hangs on a wall by itself, so has no usual height. */
const NOT_ON_WALLS = new Set<Product["category"]>(["rack", "dsp", "switcher", "network", "extender", "floor_box", "mount"]);

/** What a spec takes, in words. */
const takes = (s: DeviceSpec) => (s.kind === "choice" ? (s.options ?? []).join(", ") : s.kind === "number" ? (s.unit ? `Number, ${s.unit === '"' ? "inches" : s.unit}` : "Number") : "Text");

/**
 * The catalog's device types: what each one is specified by, and whether the
 * room or the budget tier decides it. Rigg ships them filled in; a team flips
 * a switch, hides a spec or adds its own.
 */
export function DeviceTypes({ items, team, onChange }: { items: readonly Product[]; team?: TeamDeviceTypes; onChange: (next: TeamDeviceTypes) => void }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string>();
  /** The team's items of each type. */
  const mine = useMemo(() => {
    const out = new Map<string, Product[]>();
    for (const p of items) {
      const t = deviceTypeOf(p);
      if (t) out.set(t.id, [...(out.get(t.id) ?? []), p]);
    }
    return out;
  }, [items]);
  const groups = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = DEVICE_TYPES.filter((t) => words.every((w) => `${t.name} ${CATEGORY_LABEL[t.category]}`.toLowerCase().includes(w)));
    const used = list.filter((t) => mine.has(t.id));
    const rest = new Map<string, DeviceType[]>();
    for (const t of list) if (!mine.has(t.id)) rest.set(CATEGORY_LABEL[t.category], [...(rest.get(CATEGORY_LABEL[t.category]) ?? []), t]);
    return [...(used.length ? [{ label: "In your catalog", types: used }] : []), ...[...rest].map(([label, types]) => ({ label, types }))];
  }, [q, mine]);
  const shown = groups.flatMap((g) => g.types);
  const type = shown.find((t) => t.id === picked) ?? shown[0];
  return (
    <div className="device-types">
      <div className="device-types-list">
        <div className="search">
          <span className="search-icon">
            <Icon name="search" />
          </span>
          <input className="input" placeholder="Search device types…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search device types" />
        </div>
        <div className="device-types-scroll">
          {groups.map((g) => (
            <div key={g.label}>
              <div className="faint text-caption device-types-group">{g.label}</div>
              {g.types.map((t) => (
                <button key={t.id} type="button" className={`nav-item${t === type ? " on" : ""}`} aria-current={t === type || undefined} onClick={() => setPicked(t.id)}>
                  <span className="grow ellipsis" title={t.name}>
                    {t.name}
                  </span>
                  {mine.has(t.id) && <span className="faint">{mine.get(t.id)!.length}</span>}
                </button>
              ))}
            </div>
          ))}
          {!shown.length && <p className="muted device-types-group">Nothing matches.</p>}
        </div>
      </div>
      {type && <TypeSpecs key={type.id} type={type} items={mine.get(type.id) ?? []} team={team} onChange={onChange} />}
    </div>
  );
}

function TypeSpecs({ type, items, team, onChange }: { type: DeviceType; items: readonly Product[]; team?: TeamDeviceTypes; onChange: (next: TeamDeviceTypes) => void }) {
  const [adding, setAdding] = useState(false);
  const unit = useLengthUnit();
  const rigg = usualTypeHeight(type.id);
  const specs = typeSpecs(type, team, true);
  const ports = typePorts(type);
  const isHidden = (s: DeviceSpec) => !!team?.[type.id]?.specs?.[s.id]?.hidden;
  const builtIn = (s: DeviceSpec) => type.specs.some((x) => x.id === s.id);
  const shown = specs.filter((s) => !isHidden(s));
  const hidden = specs.filter(isHidden);
  const change = (s: DeviceSpec, x: { on?: SpecPlace; hidden?: boolean }) => onChange(changeSpec(team, type.id, s.id, x));
  return (
    <div className="device-type">
      <div className="row">
        <h2 className="text-h4 grow">{type.name}</h2>
        {team?.[type.id] && (
          <button
            type="button"
            className="btn ghost"
            title="Put back the specs and switches Rigg ships. Your own specs on this type are removed."
            onClick={() => {
              const { [type.id]: _mine, ...others } = team;
              onChange(others);
            }}
          >
            Reset
          </button>
        )}
      </div>
      <p className="muted">Every tier has to match what is set on the flowmap. What is left to the tier can change with the budget.</p>
      <ul className="device-specs">
        {shown.map((s) => {
          const unset = s.on === "flowmap" ? items.filter((p) => specValue(p, type, s) === undefined).length : 0;
          return (
            <li key={s.id}>
              <div className="grow">
                <div>{s.name}</div>
                <div className="muted text-caption">
                  {takes(s)}
                  {unset > 0 && <span className="device-spec-unset"> · {unset === 1 ? "1 item doesn't say" : `${unset} items don't say`}</span>}
                </div>
              </div>
              <div className="seg" role="group" aria-label={`Who decides the ${s.name.toLowerCase()}`}>
                {PLACES.map((x) => (
                  <button key={x.id} type="button" className={s.on === x.id ? "on" : ""} aria-pressed={s.on === x.id} title={x.title} onClick={() => s.on !== x.id && change(s, { on: x.id })}>
                    {x.label}
                  </button>
                ))}
              </div>
              <button type="button" className="icon-btn" title={builtIn(s) ? "Hide this spec" : "Remove this spec"} aria-label={`${builtIn(s) ? "Hide" : "Remove"} ${s.name}`} onClick={() => change(s, { hidden: true })}>
                <Icon name={builtIn(s) ? "close" : "trash"} size="sm" />
              </button>
            </li>
          );
        })}
      </ul>
      {!NOT_ON_WALLS.has(type.category) && (
        <Field label="Usual height">
          <LengthField
            value={team?.[type.id]?.heightMm}
            placeholder={rigg === undefined ? "Not set" : formatLength(rigg, unit)}
            title="From the finished floor to its center, when it is on a wall. A flowmap uses it until someone sets the device's own height."
            onCommit={(mm) => onChange(setTypeHeight(team, type.id, mm))}
          />
        </Field>
      )}
      {type.category !== "mount" && (
        <Field label="Usual size">
          <div className="size-fields">
            {SIZE_FIELDS.filter((f) => type.id !== "rack" || f !== "heightMm").map((f) => {
              const shipped = shippedTypeSize(type.id)?.[f];
              return <SizeInput key={f} field={f} value={team?.[type.id]?.size?.[f]} placeholder={shipped === undefined ? undefined : formatSize(shipped, unit)} onCommit={(mm) => onChange(setTypeSize(team, type.id, f, mm))} />;
            })}
          </div>
        </Field>
      )}
      {adding ? (
        <NewSpec
          taken={specs.map((s) => s.name.toLowerCase())}
          onCancel={() => setAdding(false)}
          onAdd={(s) => {
            onChange(addSpec(team, type.id, s));
            setAdding(false);
          }}
        />
      ) : (
        <div className="row">
          {(team?.[type.id]?.added?.length ?? 0) < MAX_ADDED_SPECS && (
            <button type="button" className="btn" onClick={() => setAdding(true)}>
              <Icon name="plus" size="sm" /> Add a spec
            </button>
          )}
          {hidden.map((s) => (
            <button key={s.id} type="button" className="btn ghost" title="Show this spec again" onClick={() => change(s, { hidden: false })}>
              <Icon name="eye" size="sm" /> {s.name}
            </button>
          ))}
        </div>
      )}
      {type.category !== "mount" && (
        <div className="device-type-site">
          <h3 className="text-body">Needs on site</h3>
          <p className="muted">What the building has to have ready. The box and backing only apply on a wall, and a device in a rack gets its power and data there.</p>
          <NeedsFields own={team?.[type.id]?.needs} usual={usualTypeNeeds(type.id)} onChange={(patch) => onChange(setTypeNeeds(team, type.id, patch))} />
        </div>
      )}
      {ports.length > 0 && (
        <div className="device-type-site">
          <h3 className="text-body">Connectors</h3>
          <p className="muted">What its ports usually have. A product or a device can differ, and a port named after its connector, like USB-C, goes by its name.</p>
          {ports.map((x) => (
            <Field key={x.way} label={`${signalName(x.signal)} ${directionName(x.direction)}`.trim()}>
              <ConnectorSelect
                label={`Connector for ${x.names.join(", ")}`}
                value={team?.[type.id]?.connectors?.[x.way]}
                usual={usualTypeConnector(type.id, x.way)}
                onChange={(v) => onChange(setTypeConnector(team, type.id, x.way, v))}
              />
            </Field>
          ))}
        </div>
      )}
    </div>
  );
}

/** A spec of the team's own. */
function NewSpec({ taken, onAdd, onCancel }: { taken: readonly string[]; onAdd: (s: DeviceSpec) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<DeviceSpec["kind"]>("choice");
  const [detail, setDetail] = useState("");
  const [on, setOn] = useState<SpecPlace>("flowmap");
  const options = [...new Set(detail.split(",").map((x) => x.trim().slice(0, 40)).filter(Boolean))].slice(0, 30);
  const twice = taken.includes(name.trim().toLowerCase());
  const ok = !!name.trim() && !twice && (kind !== "choice" || options.length > 1);
  const add = () => ok && onAdd({ id: newId("sp"), name: name.trim(), kind, on, ...(kind === "choice" ? { options } : kind === "number" && detail.trim() ? { unit: detail.trim().slice(0, 12) } : {}) });
  return (
    <form className="device-spec-new" onSubmit={(e) => (e.preventDefault(), add())}>
      <input className="input" autoFocus value={name} maxLength={40} placeholder="Name, e.g. Mounting" aria-label="Spec name" onChange={(e) => setName(e.target.value)} />
      <Select value={kind} aria-label="What it takes" onChange={(e) => (setKind(e.target.value as DeviceSpec["kind"]), setDetail(""))}>
        <option value="choice">A choice</option>
        <option value="number">A number</option>
        <option value="text">Text</option>
      </Select>
      {kind !== "text" && <input className="input" value={detail} placeholder={kind === "choice" ? "Choices, e.g. Wall, Ceiling" : "Unit, e.g. W"} aria-label={kind === "choice" ? "Choices, separated by commas" : "Unit"} onChange={(e) => setDetail(e.target.value)} />}
      <Select value={on} aria-label="Who decides it" onChange={(e) => setOn(e.target.value as SpecPlace)}>
        {PLACES.map((x) => (
          <option key={x.id} value={x.id}>
            {x.label}
          </option>
        ))}
      </Select>
      <button type="submit" className="btn primary" disabled={!ok} title={twice ? "This type already has a spec with that name" : undefined}>
        Add
      </button>
      <button type="button" className="btn ghost" onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}
