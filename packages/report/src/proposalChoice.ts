import {
  BASE_TIER,
  needsPick,
  newIssues,
  productLabel,
  shownTiers,
  teamTiers,
  tierDesign,
  tierGroups,
  withoutTiers,
  type ChoiceItem,
  type ChoiceOffer,
  type ChoicePicks,
  type ChoiceRoom,
  type Issue,
  type RoomDesign,
  type TierGroup,
  type TierPicks,
} from "@signal/core";
import { countedBoms, countedSources, pricedSources, proposalSums, type PricedInput, type ProposalSums } from "./proposalDoc";

const itemId = (flowmapId: string, group: TierGroup) => `${flowmapId}:${group.id}`;
const groupPicks = (group: TierGroup, tier: string): TierPicks => Object.fromEntries(group.productIds.map((id) => [id, tier]));

/** The flowmaps in the proposal's total. */
const countedFlowmaps = (input: PricedInput) =>
  countedSources(pricedSources(input.doc, input.flowmaps, input.bomSheets), input).flatMap((s) => (s.kind === "flowmap" ? [{ id: s.id, ...input.flowmaps[s.id]! }] : []));

/** A flowmap with some picks made, and no tiers left to choose from. */
const settled = (design: RoomDesign, picks: TierPicks) => {
  const r = tierDesign(design, picks);
  // An empty record rather than none: a missing one means an app that doesn't know tiers saved it.
  return { design: { ...withoutTiers(r.design), tiers: {} }, problems: r.problems };
};

/**
 * What the client can choose from, priced as the proposal is now, in the tiers
 * the proposal shows. A tier where a device still needs a pick isn't offered,
 * nor is an alternative with no price or that leaves a cable with nowhere to
 * go. Null when that leaves nothing to choose.
 */
export function proposalChoiceOffer(input: PricedInput): ChoiceOffer | null {
  const boms = countedBoms(input, BASE_TIER);
  const currency = boms.find((b) => b.bom.lines.length)?.bom.subtotal?.currency;
  if (!currency || boms.some((b) => b.bom.lines.length && b.bom.subtotal?.currency !== currency)) return null;
  const flowmaps = new Map(countedFlowmaps(input).map((f) => [f.id, f]));
  const decided = teamTiers(input.pricing).filter((t) => ![...flowmaps.values()].some((f) => needsPick(f.design, t.id, input.pricing).length));
  const differs = decided.filter((t) => t.id === BASE_TIER || [...flowmaps.values()].some((f) => tierGroups(f.design, input.pricing).some((g) => g.tiers.includes(t.id))));
  const shown = new Set(shownTiers(input.doc, differs.map((t) => t.id)));
  const rooms = boms.map((b): ChoiceRoom => {
    const subtotal = b.bom.subtotal?.amount ?? 0;
    const f = flowmaps.get(b.optionId);
    if (!f) return { id: b.optionId, name: b.name, flowmap: "", subtotal, items: [], fixed: [] };
    const label = (id: string) => {
      const p = f.design.products[id] ?? input.lookup(id);
      return p ? productLabel(p) : "";
    };
    const chosen = new Set<string>();
    const items = tierGroups(f.design, input.pricing).flatMap((g): ChoiceItem[] => {
      const quantity = (id: string) => g.objects.reduce((n, o) => n + (o.productId === id ? o.bomQuantity : 0), 0);
      const title = [...new Set(g.productIds.map((id) => (f.design.products[id] ?? input.lookup(id))?.name || g.objects.find((o) => o.productId === id)!.name))].join(" and ");
      const options = teamTiers(input.pricing).flatMap((t) => {
        const products = g.productIds.map((id) => ({ product: label(t.id === BASE_TIER ? id : (f.design.tiers?.[id]?.alternatives[t.id]?.productId ?? id)), quantity: quantity(id) }));
        if (t.id === BASE_TIER) return [{ tier: t.id, products, delta: 0 }];
        if (!shown.has(t.id) || !g.tiers.includes(t.id)) return [];
        const unpriced = g.productIds.some((id) => {
          const alt = f.design.tiers?.[id]?.alternatives[t.id];
          return alt && !f.design.products[alt.productId]?.unitPrice.amount;
        });
        const swapped = tierDesign(f.design, groupPicks(g, t.id));
        if (unpriced || swapped.problems.length) return [];
        const next = countedBoms({ ...input, flowmaps: { ...input.flowmaps, [f.id]: { ...f, design: swapped.design } } }, BASE_TIER).find((x) => x.optionId === f.id)?.bom.subtotal;
        return next?.currency === currency ? [{ tier: t.id, products, delta: next.amount - subtotal }] : [];
      });
      if (options.length < 2) return [];
      g.productIds.forEach((id) => chosen.add(id));
      return [{ id: itemId(f.id, g), title, options }];
    });
    const fixed = new Map<string, number>();
    for (const o of f.design.objects) if (o.productId && o.bomQuantity && (o.suppliedBy || !chosen.has(o.productId))) fixed.set(o.productId, (fixed.get(o.productId) ?? 0) + o.bomQuantity);
    return {
      id: f.id,
      name: input.rooms[f.roomId]?.name ?? "Room",
      flowmap: f.name,
      subtotal,
      items,
      fixed: [...fixed].flatMap(([id, quantity]) => (label(id) ? [{ product: label(id), quantity }] : [])),
    };
  });
  const used = new Set(rooms.flatMap((r) => r.items.flatMap((i) => i.options.map((o) => o.tier))));
  if (!used.size) return null;
  const recommended = input.doc.budgetTiers?.recommended;
  return {
    currency,
    tiers: teamTiers(input.pricing).filter((t) => used.has(t.id)).map(({ id, name, description }) => ({ id, name, ...(description ? { description } : {}) })),
    ...(recommended && used.has(recommended) ? { recommended } : {}),
    rooms,
    ...(input.doc.discount?.value ? { discount: input.doc.discount } : {}),
    taxes: (input.pricing?.taxes ?? []).map(({ id, name, percent }) => ({ id, name, percent })),
  };
}

/** A client's choice worked out on the flowmaps as they are now. */
export interface ChoiceOutcome {
  /** The flowmaps it changes, with the chosen products on them. */
  flowmaps: Record<string, RoomDesign>;
  /** The tier each of those flowmaps ends up in. Missing: a mix. */
  tiers: Record<string, string>;
  sums: ProposalSums | null;
  /** Items that can't be made as chosen: the device or the alternative is gone since. */
  missing: string[];
  /** Cables with nowhere to go, and checks the flowmap passes today but wouldn't after. */
  issues: { flowmap: string; severity: Issue["severity"]; message: string }[];
}

/** The one tier a flowmap is in after a choice. Devices that are the same as Standard in it count too. Undefined for a mix. */
function wholeTier(groups: readonly { offered: readonly string[]; picked: string }[]): string | undefined {
  const tier = groups.find((g) => g.picked !== BASE_TIER)?.picked ?? BASE_TIER;
  return groups.every((g) => g.picked === tier || (g.picked === BASE_TIER && !g.offered.includes(tier))) ? tier : undefined;
}

export function applyChoice(input: PricedInput, picks: ChoicePicks): ChoiceOutcome {
  const out: ChoiceOutcome = { flowmaps: {}, tiers: {}, sums: null, missing: [], issues: [] };
  const left = new Set(Object.keys(picks).filter((id) => picks[id] !== BASE_TIER));
  const touched = new Set(Object.keys(picks).map((id) => id.slice(0, id.indexOf(":"))));
  const flowmaps = { ...input.flowmaps };
  for (const f of countedFlowmaps(input)) {
    if (!touched.has(f.id)) continue;
    const chosen: TierPicks = {};
    for (const g of tierGroups(f.design, input.pricing)) {
      const id = itemId(f.id, g);
      const tier = picks[id];
      if (!tier || tier === BASE_TIER || !g.tiers.includes(tier)) continue;
      Object.assign(chosen, groupPicks(g, tier));
      left.delete(id);
    }
    const next = settled(f.design, chosen);
    out.flowmaps[f.id] = next.design;
    const tier = wholeTier(tierGroups(f.design, input.pricing).map((g) => ({ offered: g.tiers, picked: picks[itemId(f.id, g)] ?? BASE_TIER })));
    if (tier) out.tiers[f.id] = tier;
    flowmaps[f.id] = { ...f, design: next.design };
    out.issues.push(
      ...next.problems.map((p) => ({ flowmap: f.name, severity: "error" as const, message: p.message })),
      ...newIssues(f.design, next.design, input.lookup).map((i) => ({ flowmap: f.name, severity: i.severity, message: i.message })),
    );
  }
  out.missing = [...left];
  out.sums = proposalSums({ ...input, flowmaps });
  return out;
}
