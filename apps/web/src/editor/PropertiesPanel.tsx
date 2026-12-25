import {
  AreaKind,
  OBJECT_TYPES,
  isBlankPanel,
  areaKindLabel,
  billableLength,
  moveObjectToArea,
  removeArea,
  updateArea,
  type Area,
  cablesFor,
  connectionsAt,
  disconnect,
  findPort,
  formatMoney,
  getObjectType,
  otherEnd,
  removeObject,
  removeRack,
  updateConnection,
  updateObject,
  updateRack,
  updateProduct,
  detachProduct,
  putProduct,
  type DeviceObject,
  type Issue,
  type BomItem,
  type Product,
  type Rack,
  type RoomDesign,
  designLoads,
  tidyCables,
} from "@signal/core";
import { WALL_SIDES, areaWalls, formatLength, mapLockOf, objectSurface, rackMinSize, resizeRack, setMapLocked, setObjectSurface, suppliedText, usualHeight, usualRackNeeds, usualSiteNeeds, type Surface, type WallSide } from "@signal/core";
import { LengthField } from "../ui/LengthField";
import { useLengthUnit } from "../survey/unit";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";
import { Logo } from "../ui/Logo";
import { ConnectionGlyph } from "../ui/Glyph";
import { SeverityIcon } from "./ChecksPanel";
import { TypeSymbol } from "../ui/TypeSymbol";
import { size as tokenSize } from "@signal/tokens";
import { ProductFields, productTitle } from "./ProductFields";
import { standardValues } from "./libraryItem";
import { ItemValues } from "./ItemValues";
import { LoadRows } from "./Loads";
import { DeviceSpecs } from "./DeviceSpecs";
import { DeviceTiers } from "./TierAlternatives";
import { ConnectorSection } from "./Connectors";
import { SiteWorkSection } from "./SiteWork";
import type { Anchor } from "../ui/Popover";
import { rackActions } from "./rackActions";
import { bundleCables, type MapItem, type Selection } from "./Canvas";
import type { ArrangeOp, Pricing } from "@signal/core";
import { hint } from "./shortcuts";


interface Props {
  design: RoomDesign;
  /** What can go on an object, rack or cable: the design's products, the team library, item types. */
  catalog: Product[];
  /** The team's library. */
  library: Product[];
  saveToLibrary: (p: Product) => void;
  /** Open an item in the team's catalog. Left out for people who can't change it. */
  openCatalog?: (id: string) => void;
  lookup: (id: string) => Product | undefined;
  newId: (prefix: string) => string;
  selection: Selection;
  readOnly: boolean;
  /** The project's BOM currency, for products priced for the first time. */
  currency?: string;
  /** The project's pricing: markup, minimum margin and labour rates for product fields. */
  pricing?: Pricing;
  issues: Issue[];
  /** Open the Checks panel, which lists every issue and marks them on the map. */
  openChecks?: () => void;
  /** `key`: changes with the same key in a row are one undo step. */
  apply: (d: RoomDesign, key?: string) => void;
  select: (s: Selection) => void;
  /** Say something to the person for a moment. */
  flash: (message: string) => void;
  /** `tier`: pick what the device becomes in that budget tier, not what's on the drawing. */
  openProductPicker: (objectId: string, at: Anchor, tier?: string) => void;
  openPortPicker: (objectId: string, portId: string, at: Anchor) => void;
  /** A device just started from scratch: open its values, since everything is still to fill in. */
  fillIn?: string;
  onFillIn?: () => void;
  summary: ReactNode;
  /** Several things selected at once: align, space, group and delete them together. */
  multi?: MultiActions;
}

/** Text input that commits on blur or Enter, so typing doesn't flood the undo history. */
/** Tooltip on ID fields while the flowmap's IDs are locked (core idLock.ts). */
export const ID_LOCKED = "IDs are locked because they've been issued. Unlock them in the Cables tab to change one.";

export function TextField({ value, onCommit, mono, disabled, type = "text", placeholder, title }: { value: string; onCommit: (v: string) => void; mono?: boolean; disabled?: boolean; type?: string; placeholder?: string; title?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return (
    <input
      className={`input ${mono ? "mono" : ""}`}
      value={draft ?? value}
      type={type}
      placeholder={placeholder}
      disabled={disabled}
      title={title}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}

const RACK_MAX_U = 60;

/**
 * A rack's size in units, redrawn as it's typed or stepped. Every number is worked
 * out from the rack as it was when the edit began, so passing through a small one
 * leaves nothing out of place, and the whole edit is one undo step. Esc puts it back.
 */
function RackSizeField({ rack, design, lookup, disabled, apply }: { rack: Rack; design: RoomDesign; lookup: (id: string) => Product | undefined; disabled: boolean; apply: Props["apply"] }) {
  const [draft, setDraft] = useState<string | null>(null);
  const edit = useRef<{ key: string; from: RoomDesign; now: string } | null>(null);
  const min = rackMinSize(design, rack.id, lookup);
  const inRack = (d: RoomDesign) => d.objects.filter((o) => o.placement.kind === "rack" && o.placement.rackId === rack.id);
  const state = (d: RoomDesign) => JSON.stringify([d.racks.find((r) => r.id === rack.id), inRack(d).map((o) => [o.id, o.productId, o.placement])]);
  const resize = (n: number) => {
    // A new edit, or the rack was changed some other way meanwhile: start from how it is now.
    if (edit.current?.now !== state(design)) edit.current = { key: crypto.randomUUID(), from: design, now: "" };
    const e = edit.current!;
    const was = new Map(inRack(e.from).map((o) => [o.id, o.placement]));
    const start: RoomDesign = {
      ...design,
      racks: design.racks.map((r) => (r.id === rack.id ? e.from.racks.find((x) => x.id === rack.id)! : r)),
      objects: design.objects.map((o) => (was.has(o.id) ? { ...o, placement: was.get(o.id)! } : o)),
    };
    const next = n === e.from.racks.find((r) => r.id === rack.id)!.sizeU ? start : resizeRack(start, rack.id, n, lookup);
    e.now = state(next);
    if (e.now !== state(design)) apply(next, e.key);
  };
  const typed = draft === null || draft === "" ? null : Number(draft);
  const small = typed !== null && typed < min;
  // Why it can't go any smaller, shown while it's at (or typed below) its smallest.
  const holds = inRack(design).length > 0;
  const inUse = min === 1 ? "1 slot is in use" : `${min} slots are in use`;
  const capacity = rack.productId ? lookup(rack.productId)?.capacityU : undefined;
  return (
    <>
      <Field label="Size">
        <input
          className="input mono"
          type="number"
          min={min}
          max={RACK_MAX_U}
          value={draft ?? String(rack.sizeU)}
          disabled={disabled}
          onChange={(e) => {
            setDraft(e.target.value);
            const n = Number(e.target.value);
            // Too small may be the first digit of a longer number, so the rack waits.
            if (Number.isInteger(n) && n >= min && n <= RACK_MAX_U) resize(n);
          }}
          onBlur={() => {
            if (small) resize(min);
            setDraft(null);
            edit.current = null;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              if (edit.current) resize(edit.current.from.racks.find((r) => r.id === rack.id)!.sizeU);
              setDraft(null);
            }
          }}
        />
      </Field>
      {capacity !== undefined && capacity < min ? (
        <div className="hint">This rack type has {capacity}U, but {inUse}.</div>
      ) : (
        !disabled && holds && (small || rack.sizeU <= min) && <div className="hint" role="status">Minimum {min}U: {inUse}.</div>
      )}
    </>
  );
}

export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="field">
      <label>{label}</label>
      <div>{children}</div>
    </div>
  );
}

export interface MultiActions {
  items: MapItem[];
  /** The selection is exactly one group. */
  grouped: boolean;
  arrange: (op: ArrangeOp) => void;
  group: () => void;
  ungroup: () => void;
  remove: () => void;
}

const ALIGN: { op: ArrangeOp; icon: "alignLeft" | "alignHCenter" | "alignRight" | "alignTop" | "alignVCenter" | "alignBottom"; label: string; key: string }[] = [
  { op: "left", icon: "alignLeft", label: "Align left", key: "A" },
  { op: "hcenter", icon: "alignHCenter", label: "Align horizontal centers", key: "H" },
  { op: "right", icon: "alignRight", label: "Align right", key: "D" },
  { op: "top", icon: "alignTop", label: "Align top", key: "W" },
  { op: "vcenter", icon: "alignVCenter", label: "Align vertical centers", key: "V" },
  { op: "bottom", icon: "alignBottom", label: "Align bottom", key: "S" },
];

/** Several areas, racks or objects selected: line them up, space them out, group them. */
function MultiProps({ multi: m, design, readOnly }: Props & { multi: MultiActions }) {
  const count = (kind: MapItem["kind"]) => m.items.filter((i) => i.kind === kind).length;
  const parts = [
    [count("area"), "area"],
    [count("rack"), "rack"],
    [count("object"), "object"],
  ]
    .filter(([n]) => n)
    .map(([n, w]) => `${n} ${w}${n === 1 ? "" : "s"}`);
  const onMap = m.items.filter((i) => i.kind !== "object" || design.objects.find((o) => o.id === i.id)?.placement.kind !== "rack").length;
  return (
    <aside className="panel right">
      <div className="section">
        <h3>
          {m.grouped ? "Group" : "Selection"} <span className="chip">{m.items.length}</span>
        </h3>
        <div className="faint text-caption">{parts.join(" · ")}</div>
      </div>
      {!readOnly && (
        <div className="section">
          <h3>Align</h3>
          <div className="btn-row">
            {ALIGN.map((a) => (
              <button key={a.op} className="icon-btn" title={`${a.label} ${hint("Alt", a.key)}`} aria-label={a.label} disabled={onMap < 2} onClick={() => m.arrange(a.op)}>
                <Icon name={a.icon} />
              </button>
            ))}
          </div>
          <div className="btn-row">
            <button className="icon-btn" title="Space evenly across" aria-label="Space evenly across" disabled={onMap < 3} onClick={() => m.arrange("hspace")}>
              <Icon name="spaceH" />
            </button>
            <button className="icon-btn" title="Space evenly down" aria-label="Space evenly down" disabled={onMap < 3} onClick={() => m.arrange("vspace")}>
              <Icon name="spaceV" />
            </button>
          </div>
          <div className="hint">Cards stay in their own areas. Spacing evenly needs three or more.</div>
        </div>
      )}
      {!readOnly && (
        <div className="section">
          <div className="btn-row">
            {m.grouped ? (
              <button className="btn" onClick={m.ungroup} title={`Ungroup ${hint("Mod", "Shift", "G")}`}>
                <Icon name="ungroup" /> Ungroup
              </button>
            ) : (
              <button className="btn" onClick={m.group} title={`Group ${hint("Mod", "G")}`}>
                <Icon name="group" /> Group
              </button>
            )}
            <button className="btn" onClick={m.remove} title="Delete all selected">
              <Icon name="trash" /> Delete
            </button>
          </div>
          <div className="hint">Grouped things select and move together. Click a selected group's member to pick just it. Shift-click adds or removes one; drag a box on empty map to pick several.</div>
        </div>
      )}
    </aside>
  );
}

export function PropertiesPanel(p: Props) {
  const { design, selection } = p;
  if (p.multi && p.multi.items.length > 1) return <MultiProps {...p} multi={p.multi} />;
  if (selection?.kind === "object") {
    const o = design.objects.find((x) => x.id === selection.id);
    if (o) return <ObjectProps {...p} object={o} />;
  }
  if (selection?.kind === "connection") {
    const c = design.connections.find((x) => x.id === selection.id);
    if (c) return <ConnectionProps {...p} connectionId={c.id} />;
  }
  if (selection?.kind === "bundle") return <BundleProps {...p} cables={bundleCables(selection.id)} />;
  if (selection?.kind === "rack") {
    const r = design.racks.find((x) => x.id === selection.id);
    if (r) return <RackProps {...p} rack={r} />;
  }
  if (selection?.kind === "area") {
    const a = design.areas.find((x) => x.id === selection.id);
    if (a) return <AreaProps {...p} area={a} />;
  }
  return (
    <aside className="panel right">
      {p.summary}
    </aside>
  );
}

const SURFACES: { id: Surface["kind"]; label: string }[] = [
  { id: "ceiling", label: "Ceiling" },
  { id: "floor", label: "Floor" },
  { id: "table", label: "Table" },
  { id: "other", label: "Somewhere else" },
];

/** Where a device is in the room: what it is mounted on, how high, and how far along its wall. */
function PlaceFields({ object: o, surface, design, product, lookup, pricing, readOnly, apply }: { object: DeviceObject; surface: Surface; design: RoomDesign; product?: Product; lookup: Props["lookup"]; pricing?: Pricing; readOnly: boolean; apply: Props["apply"] }) {
  const unit = useLengthUnit();
  const set = (patch: Partial<DeviceObject>) => apply(updateObject(design, o.id, patch));
  const onWall = surface.kind === "wall";
  const usual = usualHeight(design, o, product, surface, pricing?.deviceTypes);
  return (
    <>
      <Field label="Mounted on">
        <Select
          disabled={readOnly}
          value={onWall ? (surface.side ?? "wall") : surface.kind}
          title={onWall ? "Left and right are as you face the front wall." : undefined}
          onChange={(e) => apply(setObjectSurface(design, o.id, e.target.value as WallSide | Surface["kind"], lookup))}
        >
          {onWall && !surface.side && <option value="wall">Wall, not said which</option>}
          {WALL_SIDES.map((w) => (
            <option key={w.id} value={w.id}>
              {w.label}
            </option>
          ))}
          {SURFACES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </Select>
      </Field>
      {(onWall || surface.kind === "ceiling" || o.heightAffMm !== undefined) && (
        <Field label="Height AFF">
          <LengthField
            value={o.heightAffMm}
            placeholder={usual === undefined ? "Not set" : `${formatLength(usual, unit)} ${onWall ? "usual" : "ceiling"}`}
            title="From the finished floor to the device's center"
            disabled={readOnly}
            onCommit={(heightAffMm) => set({ heightAffMm })}
          />
        </Field>
      )}
      {onWall && (
        <Field label="From left">
          <LengthField value={o.alongWallMm} placeholder="Not set" title="From the wall's left corner to the device's center, as you face the wall" disabled={readOnly} zero onCommit={(alongWallMm) => set({ alongWallMm })} />
        </Field>
      )}
    </>
  );
}

function ObjectProps(p: Props & { object: DeviceObject }) {
  const { object: o, design, apply, readOnly, lookup } = p;
  const product = o.productId ? lookup(o.productId) : undefined;
  const surface = objectSurface(design, o, lookup);
  const set = (patch: Partial<DeviceObject>) => apply(updateObject(design, o.id, patch));
  const type = getObjectType(o.objectType);
  const groups: Record<string, typeof OBJECT_TYPES[number][]> = {};
  for (const t of OBJECT_TYPES) (groups[t.group] ??= []).push(t);
  const ins = o.ports.filter((x) => x.direction !== "out");
  const outs = o.ports.filter((x) => x.direction === "out");
  const objIssues = p.issues.filter((i) => i.refs.includes(o.id));

  const portList = (label: string, ports: typeof o.ports) => (
    <>
      <div className="port-group">
        {label}
      </div>
      {ports.length === 0 && <div className="faint text-caption">None</div>}
      {ports.map((port) => {
        const conns = connectionsAt(design, { objectId: o.id, portId: port.id });
        if (conns.length === 0)
          return (
            <div
              key={port.id}
              className="conn-row"
              onClick={(e) => !readOnly && p.openPortPicker(o.id, port.id, { x: e.clientX - 380, y: e.clientY })}
              title={readOnly ? undefined : "Connect this port"}
            >
              <span className="ellipsis" title={port.name}>{port.name}</span>
              <span className="faint row gap-xs">{readOnly ? "open" : <><Icon name="plus" size="xs" /> connect</>}</span>
              <span className="dot" />
            </div>
          );
        return conns.map((c) => {
          const other = otherEnd(c, { objectId: o.id, portId: port.id });
          const op = findPort(design, other);
          const cable = c.cable.productId ? lookup(c.cable.productId) : undefined;
          return (
            <div key={c.id} className="conn-row" onClick={() => p.select({ kind: "connection", id: c.id })}>
              <span className="ellipsis" title={port.name}>{port.name}</span>
              <span className={`cable ellipsis ${cable ? "" : "missing"}`} title={cable ? productTitle(cable) : undefined}>
                {cable ? productTitle(cable).toUpperCase() : "NO CABLE"}
              </span>
              <span className="muted ellipsis peer" title={op ? `${op.object.ref} · ${op.port.name}` : undefined}>
                {op ? `${op.object.ref} · ${op.port.name}` : "?"}
              </span>
            </div>
          );
        });
      })}
    </>
  );

  const pickButton = (
    <button
      className="product-btn"
      disabled={readOnly}
      title={readOnly ? undefined : "Pick from this flowmap, your team catalog or the item types"}
      onClick={(e) => p.openProductPicker(o.id, { x: e.clientX - 380, y: e.clientY - 40 })}
    >
      {product ? (
        <>
          <Logo brand={product.brand} name={product.name} size="md" />
          <span className="grow">
            <div className="sku ellipsis">{productTitle(product)}</div>
            <div className={`sub ellipsis ${product.brand || product.model ? "" : "unset"}`}>{product.brand || product.model ? product.name : "Brand and model not set"}</div>
          </span>
          {!readOnly && <Icon name="chevron" />}
        </>
      ) : (
        <span className="muted row gap-xs">{readOnly ? "No device details yet" : <><Icon name="plus" size="xs" /> Choose a device type</>}</span>
      )}
    </button>
  );
  const quantity = (
    <Field label="BOM quantity">
      <TextField
        value={String(o.bomQuantity)}
        type="number"
        mono
        disabled={readOnly}
        onCommit={(v) => {
          const n = Math.round(Number(v));
          if (n >= 1) set({ bomQuantity: n });
        }}
      />
    </Field>
  );
  /** How many the BOM counts and what they come to, for the product and what comes with it. */
  const lineTotal = (x: Product, extras: BomItem[] = []) => {
    const each = x.unitPrice.amount + extras.reduce((sum, e) => sum + (e.unitPrice.currency === x.unitPrice.currency ? Math.round(e.unitPrice.amount * e.quantity) : 0), 0);
    return (
      <>
        {quantity}
        <Field label={x.priceBasis === "estimate" && !o.suppliedBy ? "Line total (estimate)" : "Line total"}>
          {o.suppliedBy ? <span className="muted">{suppliedText(o)}</span> : <span className="mono">{formatMoney({ ...x.unitPrice, amount: each * o.bomQuantity })}</span>}
        </Field>
      </>
    );
  };
  return (
    <aside className="panel right">
      <div className="section">
        <h3>Object</h3>
        <Field label="Name">
          <TextField value={o.name} disabled={readOnly} onCommit={(name) => name.trim() && set({ name: name.trim() })} />
        </Field>
        <Field label="Reference">
          <TextField value={o.ref} mono disabled={readOnly || !!design.idLock} title={design.idLock ? ID_LOCKED : undefined} onCommit={(ref) => ref.trim() && set({ ref: ref.trim().toUpperCase() })} />
        </Field>
        <Field label="Type">
          <Select disabled={readOnly} value={o.objectType} onChange={(e) => set({ objectType: e.target.value })}>
            {!type && <option value={o.objectType}>{o.objectType}</option>}
            {Object.entries(groups).map(([g, list]) => (
              <optgroup key={g} label={g[0]!.toUpperCase() + g.slice(1)}>
                {list.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </Field>
        {o.placement.kind !== "rack" ? (
          <Field label="Area">
            <Select
              
              disabled={readOnly}
              value={o.placement.kind === "area" ? o.placement.areaId : ""}
              onChange={(e) => apply(moveObjectToArea(design, o.id, e.target.value || null))}
            >
              <option value="">No area (in the room)</option>
              {design.areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label="Rack">
            <div className="row">
              <span className="mono nowrap">{design.racks.find((r) => o.placement.kind === "rack" && r.id === o.placement.rackId)?.ref}</span>
              <span className="muted nowrap">bottom U</span>
              <TextField
                value={String(o.placement.startU)}
                mono
                type="number"
                disabled={readOnly}
                onCommit={(v) => {
                  const startU = Math.max(1, Math.round(Number(v)));
                  if (o.placement.kind === "rack" && Number.isFinite(startU)) set({ placement: { ...o.placement, startU } });
                }}
              />
            </div>
          </Field>
        )}
        {surface && <PlaceFields object={o} surface={surface} design={design} product={product} lookup={lookup} pricing={p.pricing} readOnly={readOnly} apply={apply} />}
        {o.notes && (
          <Field label="Site notes">
            <span className="muted text-caption">
              {o.notes}
            </span>
          </Field>
        )}
        {o.media.length > 0 && (
          <Field label="Media">
            <span className="muted text-caption">
              {o.media.length} item{o.media.length > 1 ? "s" : ""} on the survey device
            </span>
          </Field>
        )}
      </div>
      {product && !design.budgetLock && <DeviceSpecs object={o} product={product} design={design} library={p.library} lookup={lookup} pricing={p.pricing} readOnly={readOnly} newId={p.newId} apply={apply} flash={p.flash} />}
      <div className="section">
        {product ? (
          <DeviceTiers
            key={o.id}
            object={o}
            product={product}
            design={design}
            readOnly={readOnly}
            currency={p.currency}
            pricing={p.pricing}
            library={p.library}
            lookup={lookup}
            newId={p.newId}
            apply={apply}
            pick={(tier, at) => p.openProductPicker(o.id, at, tier)}
            saveToLibrary={p.saveToLibrary}
            lineTotal={lineTotal}
            fillIn={p.fillIn}
            onFillIn={p.onFillIn}
          >
            <div className="item-pick">
              {pickButton}
              <ItemValues startOpen={p.fillIn === product.id} onStarted={p.onFillIn}>
                <ProductFields
                  product={product}
                  design={design}
                  readOnly={readOnly}
                  currency={p.currency}
                  pricing={p.pricing}
                  rackUnits={o.placement.kind === "rack"}
                  loads={product.poeBudgetW || product.category === "network" ? "poe-supply" : product.poeDrawW || o.ports.some((x) => x.signal === "poe" && x.direction === "in") ? "poe-draw" : "device"}
                  onChange={(patch) => apply(updateProduct(design, product.id, patch, lookup))}
                  library={p.library}
                  quantity={o.bomQuantity}
                  onUseStandard={(item) => apply(updateObject(updateProduct(design, product.id, standardValues(item), lookup), o.id, { bomQuantity: item.defaultQuantity ?? 1 }))}
                  onSaveToLibrary={() => p.saveToLibrary({ ...product, ports: o.ports.map(({ id: _id, ...spec }) => spec) })}
                  onDetach={() => apply(detachProduct(design, o.id, p.newId("pd"), lookup))}
                />
                {lineTotal(product)}
              </ItemValues>
            </div>
          </DeviceTiers>
        ) : (
          <>
            <h3>Device</h3>
            {pickButton}
            {quantity}
          </>
        )}
        {product?.source && !design.products[product.id] && (
          <Field label="Specs">
            <a className="spec-source" href={product.source.url} target="_blank" rel="noreferrer noopener">
              Manufacturer page, checked {product.source.checked}
            </a>
          </Field>
        )}
      </div>
      {!isBlankPanel(o) && <SiteWorkSection key={o.id} value={o} usual={o.placement.kind === "rack" ? undefined : usualSiteNeeds(design, o, lookup, p.pricing?.deviceTypes)} readOnly={readOnly} onChange={set} />}
      {!isBlankPanel(o) && (
        <div className="section">
          <h3>Connections</h3>
          {o.ports.length === 0 ? (
            <div className="muted text-caption">
              Choose a device type to get its typical ports, or add ports with + on the card.
            </div>
          ) : (
            <div className="port-conns">
              {portList("IN", ins)}
              {portList("OUT", outs)}
            </div>
          )}
        </div>
      )}
      <ConnectorSection key={`c${o.id}`} ports={o.ports} product={product} team={p.pricing?.deviceTypes} readOnly={readOnly} onChange={(ports) => set({ ports })} />
      {objIssues.length > 0 && <IssuesList issues={objIssues} design={design} select={p.select} title="Issues" />}
      {!readOnly && mapLockOf(design, o.id) && <LockedNote design={design} id={o.id} apply={apply} />}
      {!readOnly && !mapLockOf(design, o.id) && (
        <div className="section">
          <button className="btn danger ghost" onClick={() => (apply(removeObject(design, o.id)), p.select(null))}>
            <Icon name="trash" /> Delete {o.ref}
          </button>
        </div>
      )}
    </aside>
  );
}

function ConnectionProps(p: Props & { connectionId: string }) {
  const { design, apply, readOnly, lookup, catalog } = p;
  const c = design.connections.find((x) => x.id === p.connectionId)!;
  const a = findPort(design, c.from);
  const b = findPort(design, c.to);
  const cables = cablesFor(catalog, a?.port.signal);
  const cable = c.cable.productId ? lookup(c.cable.productId) : undefined;
  const set = (patch: Partial<typeof c>) => apply(updateConnection(design, c.id, patch));
  // Figma "Section: Connection" (8628:13926): a flow rail on the left (source
  // dot, made-connection glyph, target dot) beside the two endpoint rows and
  // the cable chip between them.
  const end = (dir: "OUT" | "IN", info: typeof a) =>
    info && (
      <button className="flow-end" onClick={() => p.select({ kind: "object", id: info.object.id })}>
        <span className="dir-label">{dir}</span>
        <span className="ellipsis">
          {info.object.ref} · {info.port.name}
        </span>
        <span className="grow" />
        <span className="sku ellipsis">{info.object.productId ? lookup(info.object.productId)?.model || "" : ""}</span>
        <TypeSymbol object={info.object} px={tokenSize["icon-lg"]} />
      </button>
    );
  return (
    <aside className="panel right">
      <div className="section">
        <div className="section-head">
          <h3>Connection</h3>
          <span className="grow" />
          <button className="icon-btn" title="Close" onClick={() => p.select(null)}>
            <Icon name="close" />
          </button>
        </div>
        <div className="flow">
          <div className="flow-rail" aria-hidden>
            <span className="end-dot" />
            <span className="rail" />
            <ConnectionGlyph state="made" direction="down" />
            <span className="rail" />
            <span className="end-dot" />
          </div>
          <div className="flow-rows">
            {end("OUT", a)}
            <div>
              <span className={`cable-chip ${cable ? "" : "none"}`}>{(cable ? cable.model || cable.name : "No cable").toUpperCase()}</span>
            </div>
            {end("IN", b)}
          </div>
        </div>
      </div>
      <div className="section">
        <Field label="Cable ID">
          <TextField
            value={c.cable.tag ?? ""}
            mono
            placeholder="Numbered automatically"
            disabled={readOnly || !!design.idLock}
            title={design.idLock ? ID_LOCKED : undefined}
            onCommit={(v) => set({ cable: { ...c.cable, tag: v.trim().slice(0, 40) || undefined } })}
          />
        </Field>
        <Field label="Cable">
          <div className="item-pick">
            <Select
              disabled={readOnly}
              value={c.cable.productId ?? ""}
              onChange={(e) => {
                const k = cables.find((x) => x.id === e.target.value) ?? (e.target.value ? lookup(e.target.value) : undefined);
                const next = k && !design.products[k.id] ? putProduct(design, k) : design;
                apply(updateConnection(next, c.id, { cable: { ...c.cable, productId: k?.id } }));
              }}
            >
              <option value="">No cable chosen</option>
              {cable && !cables.some((k) => k.id === cable.id) && <option value={cable.id}>{productTitle(cable)}</option>}
              {cables.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.brand || k.model ? `${productTitle(k)} · ${k.name}` : k.name}
                </option>
              ))}
            </Select>
            {cable && (
              <ItemValues>
                <ProductFields
                  product={cable}
                  design={design}
                  readOnly={readOnly}
                  currency={p.currency}
                  pricing={p.pricing}
                  priceUnit
                  onChange={(patch) => apply(updateProduct(design, cable.id, patch, lookup))}
                  library={p.library}
                  onOpenCatalog={p.openCatalog}
                  onSaveToLibrary={() => p.saveToLibrary(cable)}
                />
              </ItemValues>
            )}
          </div>
        </Field>
        <Field label="Length">
          <TextField
            value={c.cable.lengthM !== undefined ? String(c.cable.lengthM) : ""}
            type="number"
            placeholder={cable?.priceUnit === "meter" ? "meters (needed for the BOM)" : "meters"}
            disabled={readOnly}
            onCommit={(v) => {
              const n = Number(v);
              set({ cable: { ...c.cable, lengthM: v === "" || !(n > 0) ? undefined : n } });
            }}
          />
        </Field>
        {cable?.priceUnit === "meter" && c.cable.lengthM && (
          <Field label="Billed">
            <span className="mono muted">{billableLength(c.cable.lengthM)} m</span>
          </Field>
        )}
        <Field label="Route">
          {c.via ? (
            <span className="row gap-sm">
              <span className="muted">Pinned</span>
              {!readOnly && (
                <button className="btn ghost small" title="Let this cable find its own path again" onClick={() => apply(tidyCables(design, c.id))}>
                  <Icon name="tidy" size="xs" /> Auto-route
                </button>
              )}
            </span>
          ) : (
            <span className="muted" title="Drag a handle on the selected cable to pin its path">Automatic</span>
          )}
        </Field>
        <Field label="Label">
          <TextField value={c.cable.label ?? ""} mono placeholder={cable?.model || "Printed cable label"} disabled={readOnly} onCommit={(v) => set({ cable: { ...c.cable, label: v.trim() || undefined } })} />
        </Field>
        <textarea className="textarea" placeholder="Add a note…" disabled={readOnly} defaultValue={c.note} onBlur={(e) => e.target.value !== c.note && set({ note: e.target.value })} />
      </div>
      {p.issues.some((i) => i.refs.includes(c.id)) && <IssuesList issues={p.issues.filter((i) => i.refs.includes(c.id))} design={design} select={p.select} title="Issues" />}
      {!readOnly && (
        <div className="section">
          <button className="btn danger ghost" onClick={() => (apply(disconnect(design, c.id)), p.select(null))}>
            <Icon name="trash" /> Remove connection
          </button>
        </div>
      )}
    </aside>
  );
}

/** A trunk's cables: pick one to edit it. */
function BundleProps(p: Props & { cables: string[] }) {
  const { design, lookup } = p;
  const list = p.cables.flatMap((id) => design.connections.find((c) => c.id === id) ?? []);
  const metres = list.reduce((t, c) => t + (c.cable.lengthM ?? 0), 0);
  const unmeasured = list.filter((c) => !c.cable.lengthM).length;
  return (
    <aside className="panel right">
      <div className="section">
        <h3>Cable bundle</h3>
        <Field label="Cables">
          <span className="mono">{list.length}</span>
        </Field>
        <Field label="Total length">
          <span className="mono">
            {metres ? `${Math.round(metres * 10) / 10} m` : "Not set"}
            {metres > 0 && unmeasured > 0 && <span className="muted"> · {unmeasured} not measured</span>}
          </span>
        </Field>
      </div>
      <div className="section">
        {list.map((c) => {
          const [a, b] = [findPort(design, c.from), findPort(design, c.to)];
          const cable = c.cable.productId ? lookup(c.cable.productId) : undefined;
          return (
            <div key={c.id} className="conn-row" title={cable ? productTitle(cable) : "No cable chosen"} onClick={() => p.select({ kind: "connection", id: c.id })}>
              <span className="mono">{c.cable.tag ?? "Cable"}</span>
              <span className={`cable ellipsis ${cable ? "" : "missing"}`}>{cable ? productTitle(cable).toUpperCase() : "NO CABLE"}</span>
              <span className="muted">
                {a?.object.ref ?? "?"} · {b?.object.ref ?? "?"}
              </span>
            </div>
          );
        })}
        <div className="hint">Cables between the same places share a line. Click empty map to close the bundle. Drag a handle on one cable to pull it out; Tidy cables puts it back.</div>
      </div>
    </aside>
  );
}

function RackProps(p: Props & { rack: Rack }) {
  const { rack, design, apply, readOnly, catalog, lookup } = p;
  const racks = catalog.filter((x) => x.category === "rack");
  const product = rack.productId ? lookup(rack.productId) : undefined;
  const set = (patch: Partial<Rack>) => apply(updateRack(design, rack.id, patch));
  const count = design.objects.filter((o) => o.placement.kind === "rack" && o.placement.rackId === rack.id && !isBlankPanel(o)).length;
  const loads = useMemo(() => designLoads(design, lookup).racks.find((r) => r.rackId === rack.id), [design, lookup, rack.id]);
  const act = rackActions(rack.id, p);
  return (
    <aside className="panel right">
      <div className="section">
        <h3>Equipment rack</h3>
        <Field label="Name">
          <TextField value={rack.name} disabled={readOnly} onCommit={(v) => v.trim() && set({ name: v.trim() })} />
        </Field>
        <Field label="Reference">
          <TextField value={rack.ref} mono disabled={readOnly || !!design.idLock} title={design.idLock ? ID_LOCKED : undefined} onCommit={(v) => v.trim() && set({ ref: v.trim().toUpperCase() })} />
        </Field>
        <Field label="Rack type">
          <div className="item-pick">
            <Select
              disabled={readOnly}
              value={rack.productId ?? ""}
              onChange={(e) => {
                const prod = racks.find((r) => r.id === e.target.value);
                const next = prod && !design.products[prod.id] ? putProduct(design, prod) : design;
                apply(resizeRack(updateRack(next, rack.id, { productId: prod?.id }), rack.id, prod?.capacityU ?? rack.sizeU, lookup));
              }}
            >
              <option value="">Not on the BOM</option>
              {product && !racks.some((r) => r.id === product.id) && <option value={product.id}>{productTitle(product)}</option>}
              {racks.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.brand || r.model ? `${productTitle(r)} · ${r.name}` : r.name}
                </option>
              ))}
            </Select>
            {product && (
              <ItemValues>
                <ProductFields
                  product={product}
                  design={design}
                  readOnly={readOnly}
                  currency={p.currency}
                  pricing={p.pricing}
                  loads="rack"
                  onChange={(patch) => apply(updateProduct(design, product.id, patch, lookup))}
                  library={p.library}
                  onOpenCatalog={p.openCatalog}
                  onSaveToLibrary={() => p.saveToLibrary(product)}
                />
              </ItemValues>
            )}
          </div>
        </Field>
        <RackSizeField key={rack.id} rack={rack} design={design} lookup={lookup} disabled={readOnly} apply={apply} />
        <Field label="Location">
          <TextField value={rack.location} disabled={readOnly} placeholder="e.g. AV closet" onCommit={(v) => set({ location: v })} />
        </Field>
      </div>
      {!readOnly && !rack.mapLocked && (act.devices > 0 || act.blanks > 0 || act.empty > 0) && (
        <div className="section">
          <h3>Layout</h3>
          {act.devices > 0 && (
            <>
              <button className="btn" onClick={act.arrange}>
                Arrange devices
              </button>
              <p className="hint">Power at the bottom, heavy devices low and network at the top, with a blank panel between devices that run hot. Locked devices stay where they are.</p>
            </>
          )}
          <div className="btn-row">
            {act.empty > 0 && (
              <button className="btn" onClick={act.fill}>
                Fill {act.empty}U with blank panels
              </button>
            )}
            {act.blanks > 0 && (
              <button className="btn" onClick={act.clear}>
                Remove {act.blanks} blank panel{act.blanks === 1 ? "" : "s"}
              </button>
            )}
          </div>
        </div>
      )}
      <SiteWorkSection key={`site-${rack.id}`} value={rack} usual={usualRackNeeds(p.pricing?.deviceTypes)} readOnly={readOnly} onChange={set} />
      {loads && <LoadRows totals={loads} title="Totals" />}
      {!readOnly && rack.mapLocked && <LockedNote design={design} id={rack.id} apply={apply} />}
      {!readOnly && !rack.mapLocked && (
        <div className="section">
          <button className="btn danger ghost" onClick={() => (apply(removeRack(design, rack.id)), p.select(null))}>
            <Icon name="trash" /> Delete rack{count ? ` and its ${count} device${count > 1 ? "s" : ""}` : ""}
          </button>
        </div>
      )}
    </aside>
  );
}

function AreaProps(p: Props & { area: Area }) {
  const { area, design, apply, readOnly } = p;
  const set = (patch: Partial<Area>) => apply(updateArea(design, area.id, patch));
  const objects = design.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === area.id);
  const box = design.layout?.[area.id];
  /** The side it would have if nobody picked one. */
  const worked = areaWalls({ ...design, areas: design.areas.map((a) => (a.id === area.id ? { ...a, wall: undefined } : a)) }, p.lookup).get(area.id);
  return (
    <aside className="panel right">
      <div className="section">
        <h3>Area</h3>
        <Field label="Name">
          <TextField value={area.name} disabled={readOnly} onCommit={(v) => v.trim() && set({ name: v.trim() })} />
        </Field>
        <Field label="Kind">
          <Select disabled={readOnly} value={area.kind} onChange={(e) => set({ kind: e.target.value as AreaKind })}>
            {AreaKind.options.map((k) => (
              <option key={k} value={k}>
                {areaKindLabel(k)}
              </option>
            ))}
          </Select>
        </Field>
        {area.kind === "wall" && (
          <Field label="Side">
            <Select disabled={readOnly} value={area.wall ?? ""} title="Left and right are as you face the front wall, the one with the display." onChange={(e) => set({ wall: (e.target.value || undefined) as WallSide | undefined })}>
              <option value="">{worked ? `Automatic (${WALL_SIDES.find((w) => w.id === worked)!.label.toLowerCase()})` : "Not set"}</option>
              {WALL_SIDES.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.label}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Notes">
          <TextField value={area.notes} disabled={readOnly} placeholder="e.g. plasterboard, 2.7 m high" onCommit={(v) => set({ notes: v })} />
        </Field>
        {!readOnly && !area.mapLocked && (
          <div className="hint">
            Drag the area by any empty spot to move it, and by any edge or corner to resize it (double-click an edge to tidy what's in it). Drag an object out of it to take it out of the area.
            {box?.w || box?.h ? (
              <>
                {" "}
                <button className="link-btn" onClick={() => apply({ ...design, layout: { ...design.layout, [area.id]: { x: box.x, y: box.y } } })}>
                  Fit to contents
                </button>
              </>
            ) : null}
          </div>
        )}
      </div>
      <div className="section">
        <h3>
          Objects <span className="chip">{objects.length}</span>
        </h3>
        {objects.length === 0 && <div className="faint text-caption">No objects in this area yet.</div>}
        {objects.map((o) => (
          <button key={o.id} className="nav-item" onClick={() => p.select({ kind: "object", id: o.id })}>
            <span className="text-mono-xs muted">{o.ref}</span> <span className="ellipsis">{o.name}</span>
          </button>
        ))}
      </div>
      {!readOnly && area.mapLocked && <LockedNote design={design} id={area.id} apply={apply} />}
      {!readOnly && !area.mapLocked && (
        <div className="section">
          <button className="btn danger ghost" onClick={() => (apply(removeArea(design, area.id)), p.select(null))}>
            <Icon name="trash" /> Delete area
          </button>
          {objects.length > 0 && (
            <div className="hint">
              Its {objects.length} object{objects.length > 1 ? "s stay" : " stays"} in the room, outside any area.
            </div>
          )}
        </div>
      )}
    </aside>
  );
}

/** With nothing selected: how the checks stand, and the way into the Checks panel. */

export function IssuesList({ issues, design, select, title = "Checks" }: { issues: Issue[]; design: RoomDesign; select: (s: Selection) => void; title?: string }) {
  const errors = issues.filter((i) => i.severity === "error").length;
  return (
    <div className="section">
      <h3>
        {title}{" "}
        <span className="muted w-regular">
          {issues.length === 0 ? "· all good" : `· ${errors} error${errors === 1 ? "" : "s"}, ${issues.length - errors} to do`}
        </span>
      </h3>
      <ul className="issues">
        {issues.slice(0, 40).map((i, n) => (
          <li
            key={n}
            className={i.severity}
            onClick={() => {
              const id = i.refs[0];
              if (!id) return;
              if (design.objects.some((o) => o.id === id)) select({ kind: "object", id });
              else if (design.connections.some((c) => c.id === id)) select({ kind: "connection", id });
              else if (design.racks.some((r) => r.id === id)) select({ kind: "rack", id });
            }}
          >
            <SeverityIcon severity={i.severity} />
            <span className="grow">{i.message}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * In place of Delete while something is locked on the map: say so, with an Unlock button (for an
 * object in a locked area or rack, it unlocks that area or rack).
 */
function LockedNote({ design, id, apply }: { design: RoomDesign; id: string; apply: (d: RoomDesign) => void }) {
  const lock = mapLockOf(design, id);
  if (!lock) return null;
  const pl = design.objects.find((o) => o.id === id)?.placement;
  const parentId = lock === "parent" ? (pl?.kind === "area" ? pl.areaId : pl?.kind === "rack" ? pl.rackId : undefined) : undefined;
  const parent = parentId ? (design.areas.find((a) => a.id === parentId)?.name ?? design.racks.find((r) => r.id === parentId)?.name) : undefined;
  return (
    <div className="section">
      <button className="btn ghost" onClick={() => apply(setMapLocked(design, [parentId ?? id], false))}>
        <Icon name="unlock" /> {parent ? `Unlock ${parent}` : "Unlock"}
      </button>
      <div className="hint">{parent ? `Locked with ${parent}: it can't be moved or deleted until that's unlocked.` : "Locked: it can't be moved, resized or deleted on the map until it's unlocked."}</div>
    </div>
  );
}
