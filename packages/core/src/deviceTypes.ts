import type { DeviceSpec, DeviceTypeSettings, SpecPlace, SpecValue, TeamDeviceTypes } from "./deviceSpecs";
import { guessItemType, guessScreenInches, itemTypeOf } from "./itemTypeGuess";
import { ITEM_TYPES } from "./itemTypes";
import type { Product, ProductCategory } from "./model";

/**
 * Device types and their specs (Aditya, 2026-12-24).
 *
 * A device type is what a flowmap asks for before a budget is approved: a
 * display, a matrix switcher. Each has specs, and each spec is decided in one
 * of two places. "Set on the flowmap": the room decides it, such as the size
 * of a display, so every tier has to match it. "Left to the tier": it is what
 * changes between tiers, such as brand or resolution.
 *
 * Built-in item types that only differ by such a spec ("43-inch display",
 * "55-inch display") are one device type here, with the spec filled in. Every
 * other built-in type is a device type of its own. A team can flip a switch,
 * hide a spec or add its own (`TeamDeviceTypes`, in the team's settings).
 */

export interface DeviceType {
  id: string;
  name: string;
  category: ProductCategory;
  specs: readonly DeviceSpec[];
  /** The built-in item types it covers, with the specs each one already says. */
  covers: Readonly<Record<string, Readonly<Record<string, SpecValue>>>>;
}

type Spec = Omit<DeviceSpec, "on">;
const flowmap = (s: Spec): DeviceSpec => ({ ...s, on: "flowmap" });
const tier = (s: Spec): DeviceSpec => ({ ...s, on: "tier" });
const number = (id: string, name: string, unit?: string): Spec => ({ id, name, kind: "number", ...(unit ? { unit } : {}) });
const choice = (id: string, name: string, ...options: string[]): Spec => ({ id, name, kind: "choice", options });

const YES = "Yes";
const NO = "No";
/** What a product's own fields say already. */
export const BRAND_SPEC = "brand";
export const SIZE_SPEC = "size";

const brand = tier({ id: BRAND_SPEC, name: "Brand", kind: "text" });
const size = flowmap(number(SIZE_SPEC, "Size", '"'));
const resolution = tier(choice("resolution", "Resolution", "HD", "4K", "5K", "8K"));

/** What tells products of a category apart between tiers, for the types without a list of their own. */
const BY_CATEGORY: Partial<Record<ProductCategory, DeviceSpec[]>> = {
  display: [resolution],
  projector: [resolution],
  camera: [resolution, tier(number("zoom", "Optical zoom", "x")), tier(number("view", "Field of view", "°"))],
  microphone: [tier(choice("pattern", "Pickup pattern", "Cardioid", "Supercardioid", "Omnidirectional", "Steerable"))],
  speaker: [tier(number("power", "Power", "W"))],
  dsp: [tier(choice("aec", "Echo cancellation", YES, NO))],
  switcher: [resolution],
  extender: [resolution],
  network: [tier(choice("speed", "Port speed", "1 Gb/s", "2.5 Gb/s", "10 Gb/s"))],
  wireless_ap: [tier(choice("wifi", "Wi-Fi", "Wi-Fi 6", "Wi-Fi 6E", "Wi-Fi 7"))],
};

interface Family {
  id: string;
  name: string;
  specs: DeviceSpec[];
  /** By built-in type, without its "type_". */
  covers: Record<string, Record<string, SpecValue>>;
}

const displays = Object.fromEntries(
  ITEM_TYPES.flatMap((t) => {
    const m = /^type_(display_(\d+)(_touch)?)$/.exec(t.id);
    return m ? [[m[1]!, { size: Number(m[2]), touch: m[3] ? YES : NO, ...(/4K/.test(t.name) ? { resolution: "4K" } : {}) }]] : [];
  }),
);

const FAMILIES: readonly Family[] = [
  {
    id: "display",
    name: "Display",
    specs: [size, flowmap(choice("touch", "Touch", YES, NO)), resolution, tier(number("brightness", "Brightness", "nits")), tier(choice("duty", "Hours of use", "16/7", "24/7"))],
    covers: displays,
  },
  {
    id: "projector",
    name: "Projector",
    specs: [flowmap(number("brightness", "Brightness", "lm")), flowmap(choice("throw", "Throw", "Standard", "Ultra short")), resolution, tier(choice("light", "Light source", "Laser", "LED", "Lamp"))],
    covers: {
      projector_5k: { brightness: 5000, throw: "Standard", light: "Laser" },
      projector_8k: { brightness: 8000, throw: "Standard", light: "Laser" },
      projector_ust: { throw: "Ultra short" },
    },
  },
  {
    id: "projection_screen",
    name: "Projection screen",
    specs: [size, flowmap(choice("frame", "Frame", "Fixed", "Motorized")), tier(number("gain", "Gain"))],
    covers: { screen_fixed_120: { size: 120, frame: "Fixed" }, screen_motorized_120: { size: 120, frame: "Motorized" } },
  },
  {
    id: "touch_panel",
    name: "Touch panel",
    specs: [size],
    covers: { touch_panel_7: { size: 7 }, touch_panel_10: { size: 10 } },
  },
  {
    id: "ptz_camera",
    name: "PTZ camera",
    specs: [flowmap(choice("output", "Output", "HDMI", "SDI", "NDI")), ...BY_CATEGORY.camera!],
    covers: { ptz_camera_hdmi: { output: "HDMI", zoom: 12 }, ptz_camera_sdi: { output: "SDI", zoom: 20 }, ptz_camera_ndi: { output: "NDI" } },
  },
  {
    id: "wireless_mic",
    name: "Wireless mic system",
    specs: [flowmap(choice("transmitter", "Transmitter", "Handheld", "Lavalier")), ...BY_CATEGORY.microphone!],
    covers: { handheld_wireless_mic: { transmitter: "Handheld" }, lavalier_wireless_mic: { transmitter: "Lavalier" } },
  },
  {
    id: "amplifier",
    name: "Power amplifier",
    specs: [flowmap(number("channels", "Channels")), flowmap(choice("dante", "Dante", YES, NO)), ...BY_CATEGORY.speaker!],
    covers: {
      amplifier_2ch: { channels: 2, dante: NO },
      amplifier_4ch: { channels: 4, dante: NO },
      amplifier_4ch_dante: { channels: 4, dante: YES },
      amplifier_8ch: { channels: 8, dante: NO },
    },
  },
  {
    id: "conferencing_dsp",
    name: "Conferencing DSP",
    specs: [flowmap(number("inputs", "Inputs")), flowmap(number("outputs", "Outputs")), ...BY_CATEGORY.dsp!],
    covers: { dsp_small: { inputs: 4, outputs: 4 }, dsp_medium: { inputs: 12, outputs: 8 } },
  },
  {
    id: "matrix_switcher",
    name: "Matrix switcher",
    specs: [flowmap(number("inputs", "Inputs")), flowmap(number("outputs", "Outputs")), flowmap(choice("output", "Output type", "HDMI", "HDBaseT")), resolution],
    covers: {
      matrix_4x4: { inputs: 4, outputs: 4, output: "HDMI", resolution: "4K" },
      matrix_8x8: { inputs: 8, outputs: 8, output: "HDMI", resolution: "4K" },
      matrix_16x16: { inputs: 16, outputs: 16, output: "HDMI", resolution: "4K" },
      matrix_switcher_8x8: { inputs: 8, outputs: 8, output: "HDMI" },
      matrix_switcher_hdbt_8x8: { inputs: 8, outputs: 8, output: "HDBaseT" },
    },
  },
  {
    id: "poe_switch",
    name: "PoE network switch",
    specs: [flowmap(number("ports", "Ports")), ...BY_CATEGORY.network!],
    covers: { poe_switch_8: { ports: 8 }, poe_switch_16: { ports: 16 }, poe_switch_24: { ports: 24 }, poe_switch_48: { ports: 48 } },
  },
  {
    id: "floor_box",
    name: "Floor box",
    specs: [flowmap(number("compartments", "Compartments"))],
    covers: { floor_box_4: { compartments: 4 }, floor_box_8: { compartments: 8 } },
  },
  {
    id: "rack",
    name: "Rack",
    specs: [flowmap(number("height", "Height", "U")), flowmap(choice("mounting", "Mounting", "Floor", "Wall", "Portable"))],
    covers: {
      rack_6u_wall: { height: 6, mounting: "Wall" },
      rack_12u_wall: { height: 12, mounting: "Wall" },
      rack_18u_portable: { height: 18, mounting: "Portable" },
      rack_24u_floor: { height: 24, mounting: "Floor" },
      rack_42u_floor: { height: 42, mounting: "Floor" },
    },
  },
];

const built = (): DeviceType[] => {
  const families = FAMILIES.map(
    (f): DeviceType => ({
      id: f.id,
      name: f.name,
      category: itemTypeOf(`type_${Object.keys(f.covers)[0]}`)!.category,
      specs: [...f.specs, brand],
      covers: Object.fromEntries(Object.entries(f.covers).map(([key, preset]) => [`type_${key}`, preset])),
    }),
  );
  const covered = new Set(families.flatMap((f) => Object.keys(f.covers)));
  const own = ITEM_TYPES.filter((t) => !covered.has(t.id)).map((t): DeviceType => ({ id: t.id, name: t.name, category: t.category, specs: [...(BY_CATEGORY[t.category] ?? []), brand], covers: { [t.id]: {} } }));
  return [...families, ...own];
};

/** Every device type as Rigg ships it: the ones that cover several sizes or versions first. */
export const DEVICE_TYPES: readonly DeviceType[] = built();
const BY_ID = new Map(DEVICE_TYPES.map((t) => [t.id, t]));
const BY_ITEM_TYPE = new Map(DEVICE_TYPES.flatMap((t) => Object.keys(t.covers).map((id) => [id, t] as const)));
const DISPLAY = BY_ID.get("display")!;
const SCREEN = BY_ID.get("projection_screen")!;

/** A type's specs as a team has them, its own last. Hidden ones are left out unless asked for. */
export function typeSpecs(type: DeviceType, team?: TeamDeviceTypes, withHidden = false): DeviceSpec[] {
  const mine = team?.[type.id];
  if (!mine) return [...type.specs];
  const own = type.specs.flatMap((s) => {
    const m = mine.specs?.[s.id];
    return m?.hidden && !withHidden ? [] : [m?.on ? { ...s, on: m.on } : s];
  });
  return [...own, ...(mine.added ?? []).filter((s) => !type.specs.some((x) => x.id === s.id))];
}

/** The device type with this id. */
export const deviceType = (id: string): DeviceType | undefined => BY_ID.get(id);

/** The device type a product is, when that can be told. Cables have none. */
export function deviceTypeOf(p: Product): DeviceType | undefined {
  const type = BY_ITEM_TYPE.get(guessItemType(p) ?? "");
  if (type) return type;
  // A size no built-in type has: still a display or a screen.
  if (p.category === "display" && guessScreenInches(p)) return DISPLAY;
  if (p.category === "screen" && guessScreenInches(p)) return SCREEN;
  return undefined;
}

const sizeIsField = (p: Pick<Product, "category">) => p.category === "display" || p.category === "screen";

/** What a product says for a spec: its own value, else what its built-in type says, else what its name gives away. */
export function specValue(p: Product, type: DeviceType, spec: Pick<DeviceSpec, "id">): SpecValue | undefined {
  if (spec.id === BRAND_SPEC) return p.brand || undefined;
  const own = spec.id === SIZE_SPEC && sizeIsField(p) ? p.screenInches : p.specs?.[spec.id];
  if (own !== undefined && own !== "") return own;
  const preset = type.covers[guessItemType(p) ?? ""]?.[spec.id];
  if (preset !== undefined) return preset;
  if (spec.id === SIZE_SPEC) return guessScreenInches(p);
  if (type === DISPLAY && spec.id === "touch") return /touch|interactive/i.test(p.name) ? YES : NO;
  return undefined;
}

/** A product with a spec set, or cleared. */
export function withSpec(p: Product, spec: Pick<DeviceSpec, "id">, value: SpecValue | undefined): Product {
  const v = value === "" ? undefined : value;
  if (spec.id === BRAND_SPEC) return { ...p, brand: v === undefined ? "" : String(v) };
  if (spec.id === SIZE_SPEC && sizeIsField(p)) return { ...p, screenInches: typeof v === "number" && v > 0 ? v : undefined };
  const { [spec.id]: _was, ...rest } = p.specs ?? {};
  const specs = v === undefined ? rest : { ...rest, [spec.id]: v };
  return { ...p, specs: Object.keys(specs).length ? specs : undefined };
}

/** Typed text as a value for a spec: undefined when empty, null when it can't be one. */
export function parseSpecValue(spec: DeviceSpec, text: string): SpecValue | undefined | null {
  const t = text.trim();
  if (!t) return undefined;
  if (spec.kind !== "number") return t.slice(0, 120);
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) && n > 0 && n < 1e9 ? n : null;
}

/** A value with its unit or name, where it stands on its own: `43"`, "8 inputs", "HDBaseT". Empty for a plain "No". */
export function specText(spec: DeviceSpec, value: SpecValue): string {
  if (value === NO) return "";
  if (value === YES) return spec.name;
  if (spec.kind !== "number") return String(value);
  if (spec.unit) return /^["°x%]/.test(spec.unit) || spec.unit === "U" ? `${value}${spec.unit}` : `${value} ${spec.unit}`;
  const name = spec.name.toLowerCase();
  return `${value} ${value === 1 ? name.replace(/s$/, "") : name}`;
}

/** Sizes makers sell a class of display in; a real panel is a little off ("64.5"). */
const DISPLAY_SIZES = [32, 43, 55, 65, 75, 86, 98, 110];
const round = (n: number, step: number) => Math.max(step, Math.round(n / step) * step);

/** A value as it is compared: displays and screens of about the same size are alike. */
function comparableValue(type: DeviceType, spec: DeviceSpec, value: SpecValue): SpecValue {
  if (spec.id === SIZE_SPEC && typeof value === "number") {
    if (type === DISPLAY) return DISPLAY_SIZES.find((s) => Math.abs(s - value) <= 1.5) ?? round(value, 5);
    if (type === SCREEN) return round(value, 10);
  }
  return typeof value === "string" ? value.trim().toLowerCase() : value;
}

/** What a product is on a flowmap: its device type, and the specs set there. */
export interface DeviceKind {
  key: string;
  label: string;
  type: DeviceType;
  /** What has to match, by spec id. A spec nobody has set is left out. */
  values: Readonly<Record<string, SpecValue>>;
}

const NO_CHANGES: TeamDeviceTypes = {};
// Reading a kind from a name takes a few dozen patterns, and a catalog can hold thousands of items that rarely change.
const kinds = new WeakMap<TeamDeviceTypes, WeakMap<Product, DeviceKind | null>>();

/** The kind of device a product is under a team's switches, or undefined when its type can't be told. */
export function deviceKind(p: Product, team: TeamDeviceTypes = NO_CHANGES): DeviceKind | undefined {
  let known = kinds.get(team);
  if (!known) kinds.set(team, (known = new WeakMap()));
  let k = known.get(p);
  if (k === undefined) known.set(p, (k = findKind(p, team) ?? null));
  return k ?? undefined;
}

function findKind(p: Product, team: TeamDeviceTypes): DeviceKind | undefined {
  const type = deviceTypeOf(p);
  if (!type) return undefined;
  const set = typeSpecs(type, team).filter((s) => s.on === "flowmap");
  const values: Record<string, SpecValue> = {};
  for (const s of set) {
    const v = specValue(p, type, s);
    if (v !== undefined) values[s.id] = comparableValue(type, s, v);
  }
  const key = [type.id, ...Object.keys(values).sort().map((id) => `${id}=${values[id]}`)].join("|");
  return { key, label: kindLabel(p, type, set, values), type, values };
}

/** The built-in name when it says just what is set ("43" 4K commercial display"), else the type and its specs. */
function kindLabel(p: Product, type: DeviceType, set: readonly DeviceSpec[], values: DeviceKind["values"]): string {
  const same = (id: string) =>
    Object.entries(type.covers[id]!).every(([spec, v]) => {
      const s = type.specs.find((x) => x.id === spec)!;
      if (set.some((x) => x.id === spec)) return values[spec] === comparableValue(type, s, v);
      // A spec it names that is now left to the tier: the name would say too much.
      return s.on === "tier";
    });
  const mine = guessItemType(p);
  const name = mine && type.covers[mine] && same(mine) ? mine : Object.keys(type.covers).find(same);
  const extra = set.filter((s) => values[s.id] !== undefined && !(name && s.id in type.covers[name]!)).map((s) => specText(s, displayed(s, values[s.id]!))).filter(Boolean);
  return [name ? itemTypeOf(name)!.name : type.name, ...extra].join(", ");
}

/** A compared value as it is written: choices keep their capitals. */
const displayed = (s: DeviceSpec, v: SpecValue): SpecValue => s.options?.find((o) => o.toLowerCase() === v) ?? v;

/** Whether something of one kind can stand where another is asked for: the same type, and every spec asked for the same. */
export const kindMatches = (asked: DeviceKind, have: DeviceKind): boolean => asked.type.id === have.type.id && Object.entries(asked.values).every(([id, v]) => have.values[id] === v);

const KIND_ID = "kind_";

/** A product id that stands for a kind of device nobody has chosen a product for. */
export const isKindId = (id: string): boolean => id.startsWith(KIND_ID);

/** The same for the same kind, so devices of one kind share it. */
function kindId(key: string): string {
  let hash = 0;
  for (const c of key) hash = (Math.imul(hash, 31) + c.codePointAt(0)!) >>> 0;
  return `${KIND_ID}${key.replace(/[^a-z0-9]+/gi, "_").slice(0, 48)}_${hash.toString(36)}`;
}

/** The device type itself, as something to put on a flowmap: a kind with these specs, no brand, model or price. Built-in types are used as they are when one says the same. */
export function kindProduct(p: Product, team?: TeamDeviceTypes): Product {
  const kind = deviceKind(p, team);
  if (!kind) return p;
  const mine = guessItemType(p);
  const ids = Object.keys(kind.type.covers);
  const exact = [...ids].sort((a, b) => Number(b === mine) - Number(a === mine)).find((id) => deviceKind(itemTypeOf(id)!, team)?.key === kind.key);
  if (exact) return itemTypeOf(exact)!;
  const base = itemTypeOf(mine && kind.type.covers[mine] ? mine : ids[0])!;
  const { [BRAND_SPEC]: _brand, ...values } = Object.fromEntries(typeSpecs(kind.type, team).flatMap((s) => (kind.values[s.id] === undefined ? [] : [[s.id, displayed(s, kind.values[s.id]!)]])));
  let out: Product = { ...base, id: kindId(kind.key), name: kind.label, itemType: base.id };
  for (const [id, v] of Object.entries(values)) out = withSpec(out, { id }, v);
  return out;
}

/** The team's changes with one spec switched, hidden, shown, added or removed; what is back to how Rigg ships it is dropped. */
export function changeSpec(team: TeamDeviceTypes | undefined, typeId: string, specId: string, change: { on?: SpecPlace; hidden?: boolean }): TeamDeviceTypes {
  const type = BY_ID.get(typeId);
  if (!type) return team ?? {};
  const mine = team?.[typeId] ?? {};
  const builtIn = type.specs.find((s) => s.id === specId);
  if (!builtIn) return withSettings(team, typeId, { ...mine, added: mine.added?.flatMap((s) => (s.id !== specId ? [s] : change.hidden ? [] : [{ ...s, on: change.on ?? s.on }])) });
  const next = { ...mine.specs?.[specId], ...change };
  const kept = { ...(next.on && next.on !== builtIn.on ? { on: next.on } : {}), ...(next.hidden ? { hidden: true } : {}) };
  const { [specId]: _was, ...others } = mine.specs ?? {};
  return withSettings(team, typeId, { ...mine, specs: Object.keys(kept).length ? { ...others, [specId]: kept } : others });
}

export function addSpec(team: TeamDeviceTypes | undefined, typeId: string, spec: DeviceSpec): TeamDeviceTypes {
  const mine = team?.[typeId] ?? {};
  return withSettings(team, typeId, { ...mine, added: [...(mine.added ?? []), spec] });
}

function withSettings(team: TeamDeviceTypes | undefined, typeId: string, s: DeviceTypeSettings): TeamDeviceTypes {
  const { [typeId]: _was, ...others } = team ?? {};
  const kept: DeviceTypeSettings = { ...(s.specs && Object.keys(s.specs).length ? { specs: s.specs } : {}), ...(s.added?.length ? { added: s.added } : {}), ...(s.heightMm ? { heightMm: s.heightMm } : {}), ...(s.needs ? { needs: s.needs } : {}), ...(s.connectors ? { connectors: s.connectors } : {}) };
  return Object.keys(kept).length ? { ...others, [typeId]: kept } : others;
}
