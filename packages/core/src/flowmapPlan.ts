import { z } from "zod";
import { deriveOptionDesign } from "./flowmapStart";
import { CABLE_TYPES, ITEM_TYPES } from "./itemTypes";
import { AreaKind, PortSpec, RoomDesign, type Connection, type DeviceObject, type Port, type Product, type Rack, type SignalType } from "./model";
import { getObjectType } from "./objectTypes";
import { nextRef, portsFromProduct, type ProductLookup } from "./ops";
import { LOCAL_CABLE, RUN_CABLE, objectTypeFor, refPrefixFor } from "./starterBuilder";
import { signalLabel, signalsCompatible, validateDesign, type Issue } from "./validate";

/**
 * A flowmap written as a plan: devices, racks and cables by name, without ids,
 * ports records or drawing coordinates. It is what an AI assistant sends to
 * the create_flowmap tool (apps/api/src/mcp.ts); flowmapFromPlan turns it into
 * a design, starting from the room's sketch like every new flowmap.
 */
const name = (max = 120) => z.string().trim().min(1).max(max);

export const FlowmapPlan = z.object({
  areas: z.array(z.strictObject({ name: name(), kind: AreaKind })).max(60).default([]),
  racks: z.array(z.strictObject({ name: name(), size_u: z.number().int().min(1).max(60).optional(), location: z.string().trim().max(200).default("") })).max(20).default([]),
  devices: z
    .array(
      z.strictObject({
        key: name(60),
        /** A built-in device type ("display_65") or the id of an item in the team's library. */
        type: name(64).optional(),
        /** The reference of a device already on the room's sketch that this one is ("FP-01"). */
        sketch_ref: name(40).optional(),
        name: name().optional(),
        brand: z.string().trim().max(80).optional(),
        model: z.string().trim().max(120).optional(),
        area: name().optional(),
        rack: name().optional(),
        rack_unit: z.number().int().min(1).max(60).optional(),
        quantity: z.number().int().min(1).max(10_000).optional(),
        notes: z.string().trim().max(2000).optional(),
        ports: z.array(PortSpec.strict()).min(1).max(150).optional(),
      }),
    )
    .min(1)
    .max(300),
  cables: z
    .array(
      z.strictObject({
        from_device: name(60),
        from_port: name(80),
        to_device: name(60),
        to_port: name(80),
        /** A built-in cable type ("hdmi_aoc") or the id of a cable in the team's library. Left out: the usual one for the signal. */
        cable_type: name(64).optional(),
        length_m: z.number().positive().max(10_000).optional(),
        note: z.string().trim().max(500).optional(),
      }),
    )
    .max(1000)
    .default([]),
  /** Feed what needs mains power and has no power cable in the plan, from outlets and rack PDUs. */
  add_power: z.boolean().default(true),
});
export type FlowmapPlan = z.infer<typeof FlowmapPlan>;

export interface PlannedFlowmap {
  design: RoomDesign;
  /** Which reference each device of the plan got. */
  refs: { key: string; ref: string }[];
  /** Outlets and PDUs added to feed the devices. */
  addedForPower: string[];
  /** What the design checks still find, as in the flowmap's Checks panel. */
  checks: Issue[];
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const list = (names: string[], max = 40) => (names.length ? names.slice(0, max).join(", ") + (names.length > max ? `, and ${names.length - max} more` : "") : "none");
const byTypeKey = (types: readonly Product[], prefix: string) => new Map(types.map((t) => [t.id.slice(prefix.length), t]));
const DEVICE_TYPE = byTypeKey(ITEM_TYPES, "type_");
const CABLE_TYPE = byTypeKey(CABLE_TYPES, "type_cbl_");

/** "HDMI IN 1-4 (HDMI in)": a type's ports, numbered runs folded together. */
export function portsText(ports: readonly PortSpec[]): string[] {
  const out: { base: string; from: number | null; to: number | null; kind: string }[] = [];
  for (const p of ports) {
    const m = /^(.*\S) (\d+)$/.exec(p.name);
    const kind = `${signalLabel(p.signal)} ${p.direction === "bidirectional" ? "both ways" : p.direction}`;
    const n = m ? Number(m[2]) : null;
    const last = out[out.length - 1];
    if (m && last && last.base === m[1] && last.kind === kind && last.to !== null && n === last.to + 1) last.to = n;
    else out.push({ base: m ? m[1]! : p.name, from: n, to: n, kind });
  }
  return out.map((o) => `${o.base}${o.from === null ? "" : o.from === o.to ? ` ${o.from}` : ` ${o.from}-${o.to}`} (${o.kind})`);
}

/**
 * The design a plan describes, or every problem that stops it, each written so
 * whoever wrote the plan can fix it. Nothing on the sketch is dropped: devices
 * the plan doesn't mention stay as a new flowmap would have them.
 */
export function flowmapFromPlan(
  plan: FlowmapPlan,
  { survey, library, newId, catalog = () => undefined }: { survey: RoomDesign; library: readonly Product[]; newId: (prefix: string) => string; catalog?: ProductLookup },
): { ok: true; flowmap: PlannedFlowmap } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const base = deriveOptionDesign(survey, newId);
  const d: RoomDesign = structuredClone(base);
  const own = (id: string) => d.products[id];
  const libraryById = new Map(library.map((p) => [p.id, p]));

  // ---- areas and racks
  const areaByName = new Map(d.areas.map((a) => [norm(a.name), a]));
  for (const a of plan.areas) {
    if (areaByName.has(norm(a.name))) continue; // already on the sketch, or listed twice
    const area = { id: newId("ar"), name: a.name, kind: a.kind, notes: "" };
    d.areas.push(area);
    areaByName.set(norm(a.name), area);
  }
  // Only racks that were surveyed or planned: the empty one a new flowmap
  // starts with would be a line on the bill of materials nobody asked for.
  if (!survey.racks.length) {
    for (const r of d.racks) if (r.productId) delete d.products[r.productId];
    d.racks = [];
  }
  const rackByName = new Map<string, Rack>();
  for (const r of d.racks) (rackByName.set(norm(r.name), r), rackByName.set(norm(r.ref), r));
  const autoSize = new Set<string>();
  for (const r of plan.racks) {
    if (rackByName.has(norm(r.name))) continue;
    const rack: Rack = { id: newId("rk"), ref: nextRef(d, "RK"), name: r.name, sizeU: r.size_u ?? 1, location: r.location, splitUs: [] };
    if (r.size_u === undefined) autoSize.add(rack.id);
    d.racks.push(rack);
    rackByName.set(norm(r.name), rack);
  }

  // ---- devices
  const copies = new Map<string, string>(); // same source, brand, model and ports: one shared product
  const useProduct = (source: Product, p: FlowmapPlan["devices"][number]): Product => {
    const builtIn = source.id.startsWith("type_") && !libraryById.has(source.id);
    const plain = p.brand === undefined && p.model === undefined && !p.ports;
    if ((builtIn || d.products[source.id] === source) && plain) return (d.products[source.id] ??= structuredClone(source));
    const same = JSON.stringify([source.id, p.brand, p.model, p.ports]);
    let id = copies.get(same);
    if (!id) {
      id = newId("prd");
      copies.set(same, id);
      d.products[id] = {
        ...structuredClone(source),
        id,
        ...(source.itemType || builtIn ? { itemType: source.itemType ?? source.id } : {}),
        ...(p.brand !== undefined ? { brand: p.brand } : {}),
        ...(p.model !== undefined ? { model: p.model } : {}),
        ...(p.ports ? { ports: p.ports } : {}),
        // "Table microphone array, Dante" with other ports isn't the Dante one.
        ...(p.ports && builtIn ? { name: source.name.replace(/,[^()]*$/, "") } : {}),
      };
    }
    return d.products[id]!;
  };

  const sketchRefs = new Map(d.objects.map((o) => [norm(o.ref), o]));
  const byKey = new Map<string, DeviceObject>(sketchRefs);
  const planned: { key: string; obj: DeviceObject }[] = [];
  const pinnedU = new Set<string>();
  const taken = new Set<string>();
  for (const p of plan.devices) {
    const at = `Device "${p.key}"`;
    const onSketch = p.sketch_ref ? sketchRefs.get(norm(p.sketch_ref)) : undefined;
    if (p.sketch_ref && !onSketch) {
      problems.push(`${at}: sketch_ref "${p.sketch_ref}" isn't on the room's sketch. Devices there: ${list([...sketchRefs.values()].map((o) => o.ref))}.`);
      continue;
    }
    const clash = byKey.get(norm(p.key));
    if (planned.some((x) => norm(x.key) === norm(p.key))) {
      problems.push(`${at}: the key is used by more than one device.`);
      continue;
    }
    if (clash && clash !== onSketch) {
      problems.push(`${at}: ${p.key} is a device on the room's sketch. Set sketch_ref to "${clash.ref}" to use that one, or pick another key.`);
      continue;
    }
    if (onSketch && taken.has(onSketch.id)) {
      problems.push(`${at}: sketch_ref "${p.sketch_ref}" is used by more than one device.`);
      continue;
    }
    if (onSketch) taken.add(onSketch.id);

    const source = p.type ? (libraryById.get(p.type) ?? DEVICE_TYPE.get(p.type.replace(/^type_/, ""))) : onSketch?.productId ? own(onSketch.productId) : undefined;
    if (source && (source.category === "cable" || source.category === "rack")) {
      problems.push(`${at}: ${p.type ?? source.name} is a ${source.category}, not a device. ${source.category === "rack" ? "List racks under racks" : "Name cables in cable_type"}.`);
      continue;
    }
    if (!source) {
      problems.push(p.type ? `${at}: there is no device type or library item "${p.type}". list_device_types gives the types, search_library the team's own items.` : `${at}: give a type.`);
      continue;
    }
    const product = useProduct(source, p);

    const area = p.area ? areaByName.get(norm(p.area)) : undefined;
    const rack = p.rack ? rackByName.get(norm(p.rack)) : undefined;
    if (p.area && p.rack) problems.push(`${at}: give an area or a rack, not both.`);
    if (p.area && !area) problems.push(`${at}: there is no area "${p.area}". Add it to areas, or use one of: ${list([...areaByName.values()].map((a) => a.name))}.`);
    if (p.rack && !rack) problems.push(`${at}: there is no rack "${p.rack}". Add it to racks, or use one of: ${list(d.racks.map((r) => r.name))}.`);
    if (p.rack_unit && !p.rack) problems.push(`${at}: rack_unit needs a rack.`);
    const place = rack ? "rack" : (area?.kind ?? "other");
    const objectType = onSketch?.objectType ?? objectTypeFor(product.category, place);
    const placement: DeviceObject["placement"] | undefined = rack ? { kind: "rack", rackId: rack.id, startU: p.rack_unit ?? 1 } : area ? { kind: "area", areaId: area.id } : undefined;

    let obj: DeviceObject;
    if (onSketch) {
      obj = onSketch;
      if (p.name) obj.name = p.name;
      if (p.notes) obj.notes = obj.notes ? `${obj.notes}\n${p.notes}` : p.notes;
      if (p.quantity) obj.bomQuantity = p.quantity;
      if (product.id !== obj.productId || !obj.ports.length) {
        obj.productId = product.id;
        obj.ports = portsFromProduct(product, obj.ports, () => newId("pt"));
      }
      // Naming the area it is already in keeps its spot on the sketch.
      if (placement && !(placement.kind === "area" && obj.placement.kind === "area" && obj.placement.areaId === placement.areaId)) {
        obj.placement = placement;
        obj.mount = place;
      }
    } else {
      obj = {
        id: newId("ob"),
        ref: nextRef(d, refPrefixFor(product.category, objectType)),
        name: p.name ?? product.name,
        objectType,
        placement: placement ?? { kind: "room" },
        mount: place,
        notes: p.notes ?? "",
        media: [],
        productId: product.id,
        bomQuantity: p.quantity ?? 1,
        ports: portsFromProduct(product, [], () => newId("pt")),
      };
      d.objects.push(obj);
    }
    if (rack && p.rack_unit) pinnedU.add(obj.id);
    byKey.set(norm(p.key), obj);
    planned.push({ key: p.key, obj });
  }
  // Cables and rack slots say nothing useful while devices are missing.
  if (problems.length) return { ok: false, problems };

  // ---- cables
  const used = new Set(d.connections.flatMap((c) => [c.from.portId, c.to.portId]));
  const label = (o: DeviceObject) => `${o.ref} ${o.name}`;
  const placeOf = (o: DeviceObject) => (o.placement.kind === "area" ? o.placement.areaId : o.placement.kind === "rack" ? o.placement.rackId : "room");
  const findPort = (o: DeviceObject, wanted: string, at: string): Port | null => {
    const w = norm(wanted);
    const exact = o.ports.filter((p) => norm(p.name) === w);
    // "HDMI IN" takes the first free one of "HDMI IN 1", "HDMI IN 2"…
    const matches = exact.length ? exact : o.ports.filter((p) => /^\d+$/.test(norm(p.name).slice(w.length + 1)) && norm(p.name).startsWith(`${w} `));
    const free = matches.find((p) => !used.has(p.id));
    if (free) return free;
    const open = o.ports.filter((p) => !used.has(p.id));
    problems.push(`${at}: ${label(o)} ${matches.length ? `has no free port "${wanted}", every one has a cable` : `has no port "${wanted}"`}. Free ports: ${list(portsText(open))}.`);
    return null;
  };
  const connect = (a: DeviceObject, pa: Port, b: DeviceObject, pb: Port, cable: Product | undefined, lengthM?: number, note = "") => {
    const reversed = pa.direction === "in" || pb.direction === "out";
    const [from, fromPort, to, toPort] = reversed ? [b, pb, a, pa] : [a, pa, b, pb];
    const signal: SignalType = fromPort.signal === "other" ? toPort.signal : fromPort.signal;
    const product = cable ?? CABLE_TYPE.get((placeOf(a) === placeOf(b) ? LOCAL_CABLE : RUN_CABLE)[signal])!;
    if (!d.products[product.id]) d.products[product.id] = structuredClone(product);
    used.add(pa.id);
    used.add(pb.id);
    const c: Connection = { id: newId("cn"), from: { objectId: from.id, portId: fromPort.id }, to: { objectId: to.id, portId: toPort.id }, cable: { productId: product.id, ...(lengthM ? { lengthM } : {}) }, note };
    d.connections.push(c);
  };
  const libraryCables = new Map<string, Product>();
  plan.cables.forEach((c, i) => {
    const at = `Cable ${i + 1} (${c.from_device} ${c.from_port} to ${c.to_device} ${c.to_port})`;
    const a = byKey.get(norm(c.from_device));
    const b = byKey.get(norm(c.to_device));
    for (const [o, key] of [[a, c.from_device], [b, c.to_device]] as const) if (!o) problems.push(`${at}: there is no device "${key}" in the plan or on the sketch.`);
    let cable: Product | undefined;
    if (c.cable_type) {
      const theirs = libraryById.get(c.cable_type);
      if (theirs?.category === "cable" && !libraryCables.has(theirs.id)) libraryCables.set(theirs.id, { ...structuredClone(theirs), id: newId("prd") });
      cable = theirs ? libraryCables.get(theirs.id) : CABLE_TYPE.get(c.cable_type.replace(/^type_cbl_/, ""));
      if (!cable) problems.push(`${at}: there is no cable type "${c.cable_type}". Cable types: ${list([...CABLE_TYPE.keys()], 60)}.`);
    }
    if (!a || !b || (c.cable_type && !cable)) return;
    const pa = findPort(a, c.from_port, at);
    if (pa) used.add(pa.id); // so a cable never lands on the port it starts from
    const pb = findPort(b, c.to_port, at);
    if (!pa || !pb) return;
    if (pa.direction === pb.direction && pa.direction !== "bidirectional") return void problems.push(`${at}: both ports are ${pa.direction === "in" ? "inputs" : "outputs"}.`);
    if (!signalsCompatible(pa.signal, pb.signal)) return void problems.push(`${at}: a ${signalLabel(pa.signal)} port can't connect to a ${signalLabel(pb.signal)} port. Put a converter or extender between them.`);
    connect(a, pa, b, pb, cable, c.length_m, c.note);
  });

  // ---- power
  const addedForPower: string[] = [];
  if (plan.add_power && !problems.length) {
    const outletsOf = (o: DeviceObject) => o.ports.filter((p) => p.signal === "power" && p.direction === "out");
    const isSource = (o: DeviceObject) => outletsOf(o).length > 0;
    const pdu = DEVICE_TYPE.get("pdu_basic")!;
    const outlet = DEVICE_TYPE.get("power_outlet_quad")!;
    for (const { obj } of planned) {
      if (isSource(obj)) continue;
      for (const p of obj.ports.filter((x) => x.signal === "power" && x.direction === "in" && !used.has(x.id))) {
        const inRack = obj.placement.kind === "rack";
        const place = placeOf(obj);
        let source = d.objects.find((o) => isSource(o) && placeOf(o) === place && outletsOf(o).some((x) => !used.has(x.id)));
        if (!source) {
          const type = inRack ? pdu : outlet;
          const mount = obj.placement.kind === "area" ? d.areas.find((a) => a.id === place)!.kind : inRack ? "rack" : "other";
          const objectType = inRack ? objectTypeFor(type.category, "rack") : "power_quad";
          d.products[type.id] ??= structuredClone(type);
          source = {
            id: newId("ob"),
            ref: nextRef(d, inRack ? "PDU" : refPrefixFor(type.category, objectType)),
            name: inRack ? "Rack PDU" : "Quad power outlet",
            objectType,
            placement: obj.placement.kind === "area" ? { kind: "area", areaId: place } : obj.placement.kind === "rack" ? { kind: "rack", rackId: place, startU: 1 } : { kind: "room" },
            mount,
            notes: "",
            media: [],
            productId: type.id,
            bomQuantity: 1,
            ports: portsFromProduct(type, [], () => newId("pt")),
          };
          d.objects.push(source);
          addedForPower.push(source.ref);
        }
        connect(source, outletsOf(source).find((x) => !used.has(x.id))!, obj, p, undefined);
      }
    }
  }

  // ---- rack slots: given ones first, then PDUs from the bottom and the rest from the top
  const height = (o: DeviceObject) => (o.productId && own(o.productId)?.rackUnits) || 1;
  const surveyed = new Set(survey.objects.filter((o) => o.placement.kind === "rack").map((o) => o.id));
  for (const rack of d.racks) {
    const inside = d.objects.filter((o) => o.placement.kind === "rack" && o.placement.rackId === rack.id);
    if (autoSize.has(rack.id)) {
      const total = inside.reduce((n, o) => n + height(o), 0);
      const highest = Math.max(0, ...inside.filter((o) => pinnedU.has(o.id)).map((o) => (o.placement as { startU: number }).startU + height(o) - 1));
      const need = Math.max(highest, total + Math.max(2, Math.ceil(total / 4)));
      rack.sizeU = [6, 12, 24, 42].find((u) => u >= need) ?? 42;
    }
    if (!rack.productId) {
      const type = ITEM_TYPES.filter((t) => t.category === "rack" && t.capacityU === rack.sizeU).sort((a, b) => Number(b.id.endsWith("_wall") === rack.sizeU <= 12) - Number(a.id.endsWith("_wall") === rack.sizeU <= 12))[0];
      if (type) {
        d.products[type.id] ??= structuredClone(type);
        rack.productId = type.id;
      }
    }
    const filled = new Map<number, DeviceObject>();
    const fits = (o: DeviceObject, u: number) => u >= 1 && u + height(o) - 1 <= rack.sizeU && !Array.from({ length: height(o) }, (_, i) => filled.has(u + i)).some(Boolean);
    const put = (o: DeviceObject, u: number) => {
      const p = o.placement as Extract<DeviceObject["placement"], { kind: "rack" }>;
      o.placement = { ...p, startU: u };
      for (let i = 0; i < height(o); i++) filled.set(u + i, o);
    };
    const fixed = inside.filter((o) => pinnedU.has(o.id) || (surveyed.has(o.id) && !planned.some((x) => x.obj === o)));
    for (const o of fixed) {
      const u = (o.placement as { startU: number }).startU;
      if (pinnedU.has(o.id) && !fits(o, u)) {
        const other = [...Array(height(o)).keys()].map((i) => filled.get(u + i)).find(Boolean);
        problems.push(`${label(o)} doesn't fit at U${u} in ${rack.name} (${rack.sizeU}U, this device takes ${height(o)}U)${other ? `: ${label(other)} is there` : ""}. rack_unit is the lowest unit it takes.`);
      } else put(o, u);
    }
    for (const o of inside.filter((x) => !fixed.includes(x))) {
      const units = Array.from({ length: rack.sizeU }, (_, i) => i + 1);
      const u = (o.productId === "type_pdu_basic" ? units : units.reverse()).find((x) => fits(o, x));
      if (u) put(o, u);
      else problems.push(`${label(o)} doesn't fit in ${rack.name}: its ${rack.sizeU}U are full. Give the rack a larger size_u or move devices out.`);
    }
  }

  if (problems.length) return { ok: false, problems };
  const design = RoomDesign.parse(d);
  const before = new Set(validateDesign(base, catalog).filter((i) => i.severity === "error").map((i) => i.message));
  const checks = validateDesign(design, catalog);
  // A last guard: a plan never saves an inconsistency of its own (the sketch may bring one).
  const broken = checks.filter((i) => i.severity === "error" && !before.has(i.message));
  if (broken.length) return { ok: false, problems: broken.map((i) => i.message) };
  return { ok: true, flowmap: { design, refs: planned.map((p) => ({ key: p.key, ref: p.obj.ref })), addedForPower, checks } };
}

/** The built-in device types a plan can use, for the list_device_types tool. The whole list comes without ports, which would make it four times as long. */
export function deviceTypeList(query = "", category?: string) {
  const words = norm(query).split(" ").filter(Boolean);
  const withPorts = words.length > 0 || !!category;
  return ITEM_TYPES.filter((t) => t.category !== "rack" && (!category || t.category === category))
    .map((t) => ({ type: t.id.replace(/^type_/, ""), name: t.name, category: t.category, ...(t.rackUnits ? { rackUnits: t.rackUnits } : {}), ...(withPorts ? { ports: portsText(t.ports) } : {}) }))
    .filter((t) => words.every((w) => `${t.type.replace(/_/g, " ")} ${t.name} ${t.category}`.toLowerCase().includes(w)));
}
/** The built-in cable types, by the signal they carry. */
export const cableTypeList = () => CABLE_TYPES.map((c) => ({ cable_type: c.id.replace(/^type_cbl_/, ""), name: c.name, signal: signalLabel(c.cableSignal ?? "other") }));
