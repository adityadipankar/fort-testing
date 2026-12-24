import type { DeviceObject, Product, RoomDesign } from "./model";
import { isBlankPanel } from "./objectTypes";
import { designLookup, rackUsage, type ProductLookup } from "./ops";

/** 1 W of electrical load becomes 3.412 BTU/h of heat. */
export const BTU_PER_WATT = 3.412142;

/**
 * What a rack or a whole room adds up to: rack space, mains power, the heat
 * that power turns into, weight, and PoE supply against PoE demand.
 */
export interface LoadTotals {
  /** Rack units holding a device, and the racks' total size (0 for a room with no racks). */
  usedU: number;
  totalU: number;
  /** Mains power in watts. Devices powered over Ethernet are counted in their switch, not here. */
  powerW: number;
  heatBtuH: number;
  weightKg: number;
  /** PoE the switches can supply, and what the devices fed by them draw. */
  poeBudgetW: number;
  poeDrawW: number;
  /** Devices counted (by BOM quantity). */
  devices: number;
  /** Devices that need power but have no power figure, or no weight; the totals leave them out. */
  missingPower: number;
  missingWeight: number;
}

export interface RackLoad extends LoadTotals {
  rackId: string;
  ref: string;
  name: string;
}

/** A switch whose PoE draw is over its budget. */
export interface PoeOverload {
  objectId: string;
  budgetW: number;
  drawW: number;
}

export interface DesignLoads {
  racks: RackLoad[];
  room: LoadTotals;
  poeOverloads: PoeOverload[];
}

const empty = (): LoadTotals => ({
  usedU: 0,
  totalU: 0,
  powerW: 0,
  heatBtuH: 0,
  weightKg: 0,
  poeBudgetW: 0,
  poeDrawW: 0,
  devices: 0,
  missingPower: 0,
  missingWeight: 0,
});

/** Takes mains power: has a power inlet, or a power figure, and isn't fed over Ethernet. */
function needsMains(o: DeviceObject, p: Product | undefined): boolean {
  if (p?.poeDrawW) return false;
  return !!p?.powerW || o.ports.some((x) => x.signal === "power" && x.direction !== "out");
}

function addDevice(t: LoadTotals, o: DeviceObject, p: Product | undefined) {
  const qty = o.bomQuantity || 1;
  if (isBlankPanel(o)) {
    t.weightKg += (p?.weightKg ?? 0) * qty;
    return;
  }
  t.devices += qty;
  if (needsMains(o, p)) {
    if (p?.powerW) t.powerW += p.powerW * qty;
    else t.missingPower += qty;
  }
  if (p?.weightKg) t.weightKg += p.weightKg * qty;
  else if (p) t.missingWeight += qty;
  if (p?.poeBudgetW) t.poeBudgetW += p.poeBudgetW * qty;
}

/**
 * Totals per rack and for the whole room (one flowmap option), from the
 * figures typed in on each product. A PoE-powered device's draw goes to the
 * rack of the switch it is cabled to; the room counts every PoE device.
 */
export function designLoads(design: RoomDesign, fallback: ProductLookup): DesignLoads {
  const lookup = designLookup(design, fallback);
  const productOf = (o: DeviceObject) => (o.productId ? lookup(o.productId) : undefined);
  const byId = new Map(design.objects.map((o) => [o.id, o]));

  // Which PoE switch feeds each PoE device: the first one it is cabled to.
  const feeder = new Map<string, string>();
  for (const c of design.connections) {
    for (const [dev, sw] of [
      [c.from.objectId, c.to.objectId],
      [c.to.objectId, c.from.objectId],
    ] as const) {
      const d = byId.get(dev);
      const s = byId.get(sw);
      if (!d || !s || feeder.has(dev)) continue;
      if (productOf(d)?.poeDrawW && productOf(s)?.poeBudgetW) feeder.set(dev, sw);
    }
  }
  const drawOn = new Map<string, number>();
  for (const [dev, sw] of feeder) {
    const d = byId.get(dev)!;
    drawOn.set(sw, (drawOn.get(sw) ?? 0) + (productOf(d)?.poeDrawW ?? 0) * (d.bomQuantity || 1));
  }

  const room = empty();
  for (const o of design.objects) {
    const p = productOf(o);
    addDevice(room, o, p);
    if (p?.poeDrawW) room.poeDrawW += p.poeDrawW * (o.bomQuantity || 1);
  }

  const racks: RackLoad[] = design.racks.map((rack) => {
    const t: RackLoad = { ...empty(), rackId: rack.id, ref: rack.ref, name: rack.name };
    const usage = rackUsage(design, rack.id, lookup);
    t.usedU = usage.usedU;
    t.totalU = rack.sizeU;
    const rp = rack.productId ? lookup(rack.productId) : undefined;
    if (rp?.weightKg) t.weightKg += rp.weightKg;
    if (rp?.powerW) t.powerW += rp.powerW;
    for (const o of design.objects) {
      if (o.placement.kind !== "rack" || o.placement.rackId !== rack.id) continue;
      addDevice(t, o, productOf(o));
      t.poeDrawW += drawOn.get(o.id) ?? 0;
    }
    t.heatBtuH = t.powerW * BTU_PER_WATT;
    room.usedU += t.usedU;
    room.totalU += t.totalU;
    room.weightKg += rp?.weightKg ?? 0;
    room.powerW += rp?.powerW ?? 0;
    return t;
  });
  room.heatBtuH = room.powerW * BTU_PER_WATT;

  const poeOverloads: PoeOverload[] = [];
  for (const [sw, drawW] of drawOn) {
    const s = byId.get(sw)!;
    const budgetW = (productOf(s)?.poeBudgetW ?? 0) * (s.bomQuantity || 1);
    if (drawW > budgetW) poeOverloads.push({ objectId: sw, budgetW, drawW });
  }
  return { racks, room, poeOverloads };
}

/** "1,240 W", "0.5 kg": whole numbers above 10, one decimal below. */
export function formatLoad(value: number, unit: "W" | "BTU/h" | "kg"): string {
  const n = unit === "BTU/h" || value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${n.toLocaleString("en-US")} ${unit}`;
}
