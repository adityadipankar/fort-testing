import { generateBom, type Bom } from "./bom";
import type { BomItem, DeviceObject, Port, PortSpec, Product, ProductTiers, RoomDesign, TierAlternative } from "./model";
import { productLabel, type ProductLookup } from "./ops";
import { BASE_TIER, DEFAULT_TIERS, type Pricing, type TeamTier } from "./pricing";
import { signalsCompatible, validateDesign, type Issue } from "./validate";

/**
 * Budget tiers: one flowmap priced several ways.
 *
 * The products on the drawing are the base tier ("Standard" unless the team
 * renamed it). A product can name what it becomes in each of the team's other
 * tiers; one without alternatives is the same in every tier. Alternatives
 * belong to the product, so the devices that share it always change together.
 * Nothing here edits the drawing: `tierDesign` works out the design a set of
 * picks would give, to price and check it.
 *
 * Alternatives in a tier the team has since removed stay in the design,
 * unused, so putting the tier back brings them back.
 */

/** The team's tiers, lowest budget first. */
export const teamTiers = (pricing?: Pick<Pricing, "tiers">): readonly TeamTier[] => pricing?.tiers ?? DEFAULT_TIERS;

/** The team's tiers besides the one on the drawing. */
export const alternativeTiers = (pricing?: Pick<Pricing, "tiers">): TeamTier[] => teamTiers(pricing).filter((t) => t.id !== BASE_TIER);

/** The tier id picked for each product that has alternatives, by the drawing's product id. Missing = the base tier. */
export type TierPicks = Record<string, string>;

/** Products that change as one: the devices sharing a product, or several products chosen together. */
export interface TierGroup {
  /** The set's id, or the product's when it is chosen on its own. */
  id: string;
  productIds: string[];
  /** The devices it covers. */
  objects: DeviceObject[];
  /** Ids of the tiers it differs in. */
  tiers: string[];
}

/** A product's alternative in a tier, when the design has its details. */
function alternativeOf(design: RoomDesign, productId: string, tier: string): { alt: TierAlternative; product: Product } | undefined {
  const alt = tier === BASE_TIER ? undefined : design.tiers?.[productId]?.alternatives[tier];
  const product = alt && design.products[alt.productId];
  return alt && product ? { alt, product } : undefined;
}

/** What can be chosen on a flowmap, in the order the devices are on it. Products no device uses any more are left out. */
export function tierGroups(design: RoomDesign, pricing?: Pick<Pricing, "tiers">): TierGroup[] {
  const known = alternativeTiers(pricing).map((t) => t.id);
  const groups = new Map<string, TierGroup>();
  for (const o of design.objects) {
    if (!o.productId) continue;
    const productId = o.productId;
    const tiers = known.filter((t) => alternativeOf(design, productId, t));
    if (!tiers.length) continue;
    const set = design.tiers![o.productId]!.set;
    const key = set ? `set:${set}` : o.productId;
    const g = groups.get(key) ?? { id: set ?? o.productId, productIds: [], objects: [], tiers: [] };
    if (!g.productIds.includes(o.productId)) g.productIds.push(o.productId);
    g.objects.push(o);
    g.tiers = known.filter((t) => g.tiers.includes(t) || tiers.includes(t));
    groups.set(key, g);
  }
  return [...groups.values()];
}

/** The whole flowmap in one tier. */
export function picksForTier(design: RoomDesign, tier: string, pricing?: Pick<Pricing, "tiers">): TierPicks {
  return Object.fromEntries(tierGroups(design, pricing).flatMap((g) => g.productIds.map((id) => [id, tier])));
}

/** A cable that has nowhere to go when a device is swapped. */
export interface TierProblem {
  objectId: string;
  /** The drawing's product, whose alternative it is about. */
  productId: string;
  tier: string;
  message: string;
}

const flows = (have: Port["direction"], want: Port["direction"]) => have === want || have === "bidirectional";

/**
 * Give an alternative's ports the ids of the ports they stand in for, so the
 * cables stay on. Ports in use are placed first: by name, then the same
 * signal, then one of the same family. A port in use that nothing replaces is
 * kept, so its cable is still counted, and returned in `lost`. A product that
 * lists no ports keeps the device's own.
 */
export function matchPorts(existing: readonly Port[], specs: readonly PortSpec[], used: ReadonlySet<string>): { ports: Port[]; lost: Port[] } {
  if (!specs.length) return { ports: [...existing], lost: [] };
  const taken: (Port | undefined)[] = specs.map(() => undefined);
  const lost: Port[] = [];
  const tests: ((p: Port, s: PortSpec) => boolean)[] = [
    (p, s) => s.name === p.name && signalsCompatible(p.signal, s.signal) && flows(s.direction, p.direction),
    (p, s) => s.signal === p.signal && flows(s.direction, p.direction),
    (p, s) => signalsCompatible(p.signal, s.signal) && flows(s.direction, p.direction),
  ];
  const place = (ports: Port[]) => {
    let left = ports;
    for (const test of tests)
      left = left.filter((p) => {
        const i = specs.findIndex((s, k) => !taken[k] && test(p, s));
        if (i < 0) return true;
        taken[i] = p;
        return false;
      });
    return left;
  };
  lost.push(...place(existing.filter((p) => used.has(p.id))));
  place(existing.filter((p) => !used.has(p.id)));
  const ids = new Set(existing.map((p) => p.id));
  let n = 0;
  const fresh = () => {
    do n++;
    while (ids.has(`tp${n}`));
    return `tp${n}`;
  };
  return { ports: [...specs.map((s, i) => ({ name: s.name, signal: s.signal, direction: s.direction, id: taken[i]?.id ?? fresh() })), ...lost], lost };
}

/**
 * The design with a set of picks made: devices take their tier's product, its
 * ports and the lines that come with it. The input is left alone. `problems`
 * lists the cables that wouldn't fit.
 */
export function tierDesign(design: RoomDesign, picks: TierPicks): { design: RoomDesign; problems: TierProblem[] } {
  const problems: TierProblem[] = [];
  const swaps = new Map<string, { tier: string; alt: TierAlternative; product: Product; count: number }>();
  for (const [productId, tier] of Object.entries(picks)) {
    const a = alternativeOf(design, productId, tier);
    if (a) swaps.set(productId, { ...a, tier, count: 0 });
  }
  if (!swaps.size) return { design, problems };
  const used = new Map<string, Set<string>>();
  for (const c of design.connections)
    for (const end of [c.from, c.to]) used.set(end.objectId, (used.get(end.objectId) ?? new Set<string>()).add(end.portId));
  const objects = design.objects.map((o) => {
    const s = o.productId ? swaps.get(o.productId) : undefined;
    if (!s) return o;
    s.count += o.bomQuantity;
    const { ports, lost } = matchPorts(o.ports, s.product.ports, used.get(o.id) ?? new Set());
    for (const p of lost)
      problems.push({ objectId: o.id, productId: o.productId!, tier: s.tier, message: `${o.ref} uses ${p.name}, and ${productLabel(s.product)} has no port for that cable` });
    return { ...o, productId: s.product.id, ports };
  });
  const extras: BomItem[] = [];
  for (const [productId, s] of swaps)
    if (s.count) for (const e of s.alt.extras ?? []) extras.push({ ...e, id: `${e.id}.${productId}`.slice(0, 64), quantity: e.quantity * s.count });
  return {
    design: {
      ...design,
      objects,
      ...(extras.length
        ? {
            bomExtras: [...(design.bomExtras ?? []), ...extras],
            ...(design.moreBoms ? { moreBoms: design.moreBoms.map((b) => ({ ...b, extras: [...(b.extras ?? []), ...extras] })) } : {}),
          }
        : {}),
    },
    problems,
  };
}

/** A flowmap priced and checked in one tier. */
export interface TierResult {
  tier: TeamTier;
  design: RoomDesign;
  bom: Bom;
  problems: TierProblem[];
  /** Checks this tier fails that the drawing as it is doesn't (rack space, PoE, discontinued products…). */
  issues: Issue[];
}

/** Checks a design fails that `base` doesn't. */
export function newIssues(base: RoomDesign, next: RoomDesign, fallback: ProductLookup): Issue[] {
  if (next === base) return [];
  const key = (i: Issue) => `${i.code}|${i.message}`;
  const had = new Set(validateDesign(base, fallback).map(key));
  return validateDesign(next, fallback).filter((i) => !had.has(key(i)));
}

/** The flowmap in every tier it has: just the base tier when nothing has an alternative. */
export function tierResults(design: RoomDesign, fallback: ProductLookup, pricing?: Pricing): TierResult[] {
  const has = new Set(tierGroups(design, pricing).flatMap((g) => g.tiers));
  return teamTiers(pricing).filter((t) => t.id === BASE_TIER || has.has(t.id)).map((tier) => {
    const r = tierDesign(design, picksForTier(design, tier.id, pricing));
    return { tier, design: r.design, bom: generateBom(r.design, fallback, pricing), problems: r.problems, issues: newIssues(design, r.design, fallback) };
  });
}

/** Set, change or (with undefined) remove a product's alternative in one tier. The alternative's details go into the design. */
export function setAlternative(design: RoomDesign, productId: string, tier: string, product: Product | undefined): RoomDesign {
  if (tier === BASE_TIER) return design;
  const current: ProductTiers = design.tiers?.[productId] ?? { alternatives: {} };
  const { [tier]: old, ...others } = current.alternatives;
  const alternatives = product ? { ...others, [tier]: old?.productId === product.id ? old : { productId: product.id } } : others;
  const { [productId]: _drop, ...rest } = design.tiers ?? {};
  // Without alternatives it can't be chosen, so it leaves its set too.
  const base = Object.keys(alternatives).length || !current.set ? design : chooseWith(design, productId, undefined);
  const { [productId]: _gone, ...left } = base.tiers ?? {};
  return {
    ...base,
    // An empty record rather than none: a missing one means an app that doesn't know tiers saved it.
    tiers: Object.keys(alternatives).length ? { ...rest, [productId]: { ...current, alternatives } } : left,
    // The design's own copy wins: it may carry edits the picked one doesn't.
    products: product && !design.products[product.id] ? { ...design.products, [product.id]: product } : design.products,
  };
}

/** The lines that come with an alternative. */
export function setAlternativeExtras(design: RoomDesign, productId: string, tier: string, extras: BomItem[]): RoomDesign {
  const current = design.tiers?.[productId];
  const alt = current?.alternatives[tier];
  if (!current || !alt) return design;
  return { ...design, tiers: { ...design.tiers, [productId]: { ...current, alternatives: { ...current.alternatives, [tier]: { ...alt, extras } } } } };
}

/** Choose a product together with another one that has tiers, or (with undefined) on its own. A set left with one product is undone. */
export function chooseWith(design: RoomDesign, productId: string, otherId: string | undefined): RoomDesign {
  const tiers = { ...design.tiers };
  const mine = tiers[productId];
  const other = otherId ? tiers[otherId] : undefined;
  if (!mine || otherId === productId || (otherId && !other)) return design;
  const { set: before, ...alone } = mine;
  const set = other && otherId ? (other.set ?? otherId) : undefined;
  tiers[productId] = set ? { ...alone, set } : alone;
  if (set && other && otherId) tiers[otherId] = { ...other, set };
  if (before && before !== set) {
    const left = Object.entries(tiers).filter(([, t]) => t.set === before);
    if (left.length === 1) {
      const { set: _set, ...t } = left[0]![1];
      tiers[left[0]![0]] = t;
    }
  }
  return { ...design, tiers };
}

/** A new alternative to type in: the same kind of device with the same ports, and no brand, model or price yet. */
export function blankAlternative(base: Product, id: string, ports: readonly PortSpec[] = base.ports): Product {
  return {
    id,
    sku: "",
    brand: "",
    model: "",
    name: base.name,
    category: base.category,
    unitPrice: { amount: 0, currency: base.unitPrice.currency },
    priceUnit: base.priceUnit,
    ports: ports.map(({ name, signal, direction }) => ({ name, signal, direction })),
    ...(base.rackUnits ? { rackUnits: base.rackUnits } : {}),
    ...(base.labourHours ? { labourHours: base.labourHours } : {}),
    ...(base.labourRateId ? { labourRateId: base.labourRateId } : {}),
  };
}

/** Products only the tiers point at, not anything on the drawing. */
function tierOnlyProducts(design: RoomDesign): Set<string> {
  const ids = new Set(Object.values(design.tiers ?? {}).flatMap((t) => Object.values(t.alternatives).map((a) => a.productId)));
  for (const o of design.objects) if (o.productId) ids.delete(o.productId);
  for (const r of design.racks) if (r.productId) ids.delete(r.productId);
  for (const c of design.connections) if (c.cable.productId) ids.delete(c.cable.productId);
  return ids;
}

/** Keep the tiers an older app dropped when it saved, with the products they point at. */
export function keepTiers(stored: RoomDesign, incoming: RoomDesign): RoomDesign {
  const tiers = incoming.tiers ?? stored.tiers;
  if (!tiers) return incoming;
  const products = { ...incoming.products };
  for (const t of Object.values(tiers))
    for (const { productId: id } of Object.values(t.alternatives)) {
      if (!products[id] && stored.products[id]) products[id] = stored.products[id];
    }
  return { ...incoming, tiers, products };
}

/** A design without its tiers or the products only they use: what a client sees of a flowmap that isn't offering a choice. */
export function withoutTiers(design: RoomDesign): RoomDesign {
  if (!design.tiers) return design;
  const hide = tierOnlyProducts(design);
  const { tiers: _tiers, ...rest } = design;
  return { ...rest, products: Object.fromEntries(Object.entries(design.products ?? {}).filter(([id]) => !hide.has(id))) };
}

/** What stops a tier being offered to a client: alternatives with no price, and cables with nowhere to go. */
export function tierBlockers(design: RoomDesign, tier: string, pricing?: Pick<Pricing, "tiers">): { unpriced: string[]; problems: TierProblem[] } {
  const unpriced = tierGroups(design, pricing)
    .flatMap((g) => g.productIds)
    .flatMap((id) => {
      const a = alternativeOf(design, id, tier);
      return a && !a.product.unitPrice.amount ? [productLabel(a.product)] : [];
    });
  return { unpriced, problems: tierDesign(design, picksForTier(design, tier, pricing)).problems };
}
