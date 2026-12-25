import { CONNECTORS } from "./connectors";
import { z } from "zod";
import { CATEGORY_LABEL } from "./bom";
import { findBrand } from "./brands";
import { guessItemType, guessScreenInches, itemTypeOf } from "./itemTypeGuess";
import { CABLE_TYPES, ITEM_TYPES } from "./itemTypes";
import { PortSpec, PriceUnit, Product, ProductCategory, ProductSource, SignalType, type PortDirection } from "./model";

/**
 * The Rigg catalog: product facts that teams choose to share, for every team
 * to use (decided by Aditya, 2026-12-23). It starts with the products that
 * come with Rigg (baseCatalog.ts), which every team has, sharing or not.
 *
 *  - Sharing is off until a team's owner or admin turns it on.
 *  - Only the fields in `CatalogFacts` leave a team. It is an allow-list: a
 *    field added to Product later stays private until it is added here.
 *    Prices, costs, labour, part numbers (often the supplier's own), item
 *    names, descriptions and price-list names are never in it.
 *  - What a team typed freely is cleaned or dropped: brand and model must look
 *    like a brand and model, port names must be made of port words, and a data
 *    sheet link must be on the maker's own site.
 *  - A brand Rigg doesn't know is listed only once two teams have it, so
 *    one-off and custom-made items never show.
 *  - Several teams' facts for one product are merged field by field
 *    (`mergeCatalogFacts`), and each fact says whether two teams agree on it.
 *
 * Storage and withdrawal are in packages/db/src/sharedCatalog.ts.
 */

/** The wording an admin agrees to when turning sharing on. Change it whenever that wording changes; it is stored with the consent. */
export const CATALOG_TERMS_VERSION = "draft-2026-12-23";

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export const CatalogFacts = z
  .object({
    brand: z.string().min(1).max(60),
    model: z.string().min(1).max(60),
    category: ProductCategory.optional(),
    itemType: Product.shape.itemType,
    screenInches: Product.shape.screenInches,
    ports: z.array(PortSpec).max(200).optional(),
    rackUnits: Product.shape.rackUnits,
    capacityU: Product.shape.capacityU,
    cableSignal: SignalType.optional(),
    /** Cables only: sold by the metre or each. */
    priceUnit: PriceUnit.optional(),
    powerW: Product.shape.powerW,
    poeDrawW: Product.shape.poeDrawW,
    poeBudgetW: Product.shape.poeBudgetW,
    weightKg: Product.shape.weightKg,
    /** From the base catalog only (baseCatalog.ts). `catalogFacts` doesn't pass on a team's own: the sharing terms don't name them yet. */
    widthMm: Product.shape.widthMm,
    depthMm: Product.shape.depthMm,
    heightMm: Product.shape.heightMm,
    /** The maker's data sheet or product page. */
    source: ProductSource.optional(),
  })
  .strict();
export type CatalogFacts = z.infer<typeof CatalogFacts>;

/** The facts teams can agree or differ on: everything but the brand and model that name the product. */
export const CATALOG_FACT_FIELDS = [
  "category",
  "itemType",
  "screenInches",
  "ports",
  "rackUnits",
  "capacityU",
  "cableSignal",
  "priceUnit",
  "powerW",
  "poeDrawW",
  "poeBudgetW",
  "weightKg",
  "widthMm",
  "depthMm",
  "heightMm",
  "source",
] as const satisfies readonly Exclude<keyof CatalogFacts, "brand" | "model">[];
export type CatalogFactField = (typeof CATALOG_FACT_FIELDS)[number];

export const CATALOG_FACT_LABEL: Record<CatalogFactField, string> = {
  category: "category",
  itemType: "type",
  screenInches: "screen size",
  ports: "ports",
  rackUnits: "rack units",
  capacityU: "rack size",
  cableSignal: "signal",
  priceUnit: "how it's sold",
  powerW: "power",
  poeDrawW: "PoE draw",
  poeBudgetW: "PoE budget",
  weightKg: "weight",
  widthMm: "width",
  depthMm: "depth",
  heightMm: "height",
  source: "data sheet",
};

/** Words that mean someone wrote a note, a price or a client into a brand or model. */
const NOT_A_NAME = /[$€£¥₹%@]|https?:|\b(price|cost|net|discount|quote|quoted|client|customer|custom|special|usd|eur|gbp|inr|aud|cad)\b/i;
const NAME_SHAPE = /^[\p{L}\p{N}][\p{L}\p{N} .,+\-–_/()#&"'”]*$/u;

function cleanName(s: string): string | null {
  const t = s.replace(/[®™©]/g, "").replace(/\s+/g, " ").trim();
  return t && t.length <= 60 && NAME_SHAPE.test(t) && !NOT_A_NAME.test(t) ? t : null;
}

/** What makes two teams' items the same product: the brand (any of its known names) and the model, ignoring case, spaces and punctuation. */
export function catalogKey(brand: string, model: string): string {
  return `${findBrand(brand)?.id ?? norm(brand)}|${norm(model)}`;
}

const SIGNAL_LABEL: Record<z.infer<typeof SignalType>, string> = {
  hdmi: "HDMI",
  hdbaset: "HDBaseT",
  displayport: "DP",
  sdi: "SDI",
  usb: "USB",
  ethernet: "LAN",
  poe: "PoE",
  dante: "Dante",
  ndi: "NDI",
  analog_audio: "Audio",
  speaker: "Speaker",
  cec: "CEC",
  rs232: "RS-232",
  ir: "IR",
  control: "Control",
  power: "Power",
  other: "Port",
};
const DIRECTION_LABEL: Record<PortDirection, string> = { in: " IN", out: " OUT", bidirectional: "" };

/** Words a port name may be made of: the ones the built-in types use, and common connector words. */
const PORT_WORDS = new Set(
  [
    ...[...ITEM_TYPES, ...CABLE_TYPES].flatMap((t) => t.ports.flatMap((p) => p.name.split(/[^\p{L}]+/u))),
    ..."input output in out hdmi dvi vga dp displayport mini type usb usbc usba usbb ethernet lan network net poe hdbt hdbaset sdi hd bnc fiber fibre lc sc sfp qsfp rj dante aes ebu ebus avb ndi spdif toslink optical coax analog digital audio video balanced unbalanced phoenix euroblock terminal xlr trs jack rca speakon mic mics line aux headphone speaker spk speakers zone ch channel left right ref genlock sync tally control ctrl serial com ir relay gpio gpi gpo io trigger service console mgmt management primary secondary main backup uplink loop thru through antenna ant rf wifi power ac dc iec mains psu expansion link data display monitor preview program pgm host device charge charging sd card slot port ports a b c d e f g h".split(" "),
  ]
    .map((w) => w.toLowerCase())
    .filter(Boolean),
);

/** A connector someone typed could say anything, so only the ones on the list are shared. */
const KNOWN_CONNECTORS = new Set<string>(CONNECTORS.flatMap((g) => [...g.options]));

/** Port names as printed on a device are shared; one someone renamed ("To lobby TV") goes out as its signal and direction instead. */
function cleanPorts(ports: readonly PortSpec[]): PortSpec[] {
  const plain = (n: string) => n.length <= 40 && n.split(/[^\p{L}]+/u).every((w) => !w || PORT_WORDS.has(w.toLowerCase()));
  const numbered = new Map<string, number>();
  return ports.slice(0, 200).map((p) => {
    const fact = { signal: p.signal, direction: p.direction, ...(p.connector && KNOWN_CONNECTORS.has(p.connector) ? { connector: p.connector } : {}) };
    if (plain(p.name)) return { name: p.name.trim(), ...fact };
    const label = SIGNAL_LABEL[p.signal] + DIRECTION_LABEL[p.direction];
    const n = (numbered.get(label) ?? 0) + 1;
    numbered.set(label, n);
    return { name: `${label} ${n}`, ...fact };
  });
}

/** A data sheet link is shared only when it is on the maker's own site, without anything after "?" (which can carry sign-in or tracking codes). */
function cleanSource(source: Product["source"], brand: string): Product["source"] {
  if (!source) return undefined;
  let url: URL;
  try {
    url = new URL(source.url);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return undefined;
  const known = findBrand(brand);
  if (!known) return undefined;
  const names = [known.id, known.name, ...(known.aka ?? [])].map(norm).filter((n) => n.length >= 3);
  // The registered name itself: "shure" in www.shure.com, not in shure.some-dealer.com. A maker's own ending (pro.sony) counts too.
  const labels = url.hostname.split(".");
  const tld = labels.pop()!;
  if (labels.length > 1 && /^(co|com|net|org)$/.test(labels.at(-1)!)) labels.pop();
  if (!names.includes(norm(labels.at(-1) ?? "")) && !names.includes(tld)) return undefined;
  const clean = `https://${url.hostname}${url.pathname}`;
  return clean.length <= 500 ? { url: clean, checked: source.checked } : undefined;
}

const round1 = (n: number | undefined) => (n === undefined ? undefined : Math.round(n * 10) / 10 || undefined);
const drop = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length))) as T;

/** What a team's item would share, or null when it can't be told what product it is. This is the only way anything leaves a team's library. */
export function catalogFacts(p: Product): CatalogFacts | null {
  const brandText = findBrand(p.brand)?.name ?? cleanName(p.brand);
  const model = cleanName(p.model);
  if (!brandText || !model || !norm(brandText) || !norm(model)) return null;
  const facts = drop({
    brand: brandText,
    model,
    category: p.category,
    itemType: guessItemType(p),
    screenInches: round1(guessScreenInches(p)),
    ports: cleanPorts(p.ports),
    rackUnits: p.rackUnits,
    capacityU: p.capacityU,
    cableSignal: p.category === "cable" ? p.cableSignal : undefined,
    priceUnit: p.category === "cable" ? p.priceUnit : undefined,
    powerW: round1(p.powerW),
    poeDrawW: round1(p.poeDrawW),
    poeBudgetW: round1(p.poeBudgetW),
    weightKg: round1(p.weightKg),
    source: cleanSource(p.source, p.brand),
  });
  const ok = CatalogFacts.safeParse(facts);
  return ok.success ? ok.data : null;
}

/** Same fact, said the same way: ports by how many of each signal and direction (names vary), links by address. */
function factValue(field: CatalogFactField, facts: CatalogFacts): string | undefined {
  const v = facts[field];
  if (v === undefined) return undefined;
  if (field === "ports") return facts.ports!.map((p) => `${p.signal}:${p.direction}`).sort().join(",") || undefined;
  if (field === "source") return facts.source!.url.toLowerCase().replace(/\/$/, "");
  return String(v);
}

/**
 * What a team says that it didn't get from the catalog. Items added from the
 * catalog must not come back as a second opinion that agrees with it, so
 * facts equal to the ones taken are left out. Null when nothing is left.
 */
export function ownCatalogFacts(facts: CatalogFacts, taken: CatalogFacts | undefined): CatalogFacts | null {
  if (!taken) return facts;
  const own: CatalogFacts = { ...facts };
  for (const f of CATALOG_FACT_FIELDS) if (factValue(f, facts) === factValue(f, taken)) delete own[f];
  return CATALOG_FACT_FIELDS.some((f) => own[f] !== undefined) ? own : null;
}

/**
 * confirmed: at least two teams agree on every fact shown.
 * unconfirmed: some facts come from one team only.
 * differs: teams disagree on a fact and neither side has most of them.
 */
export type CatalogStatus = "confirmed" | "unconfirmed" | "differs";

export interface MergedFacts {
  facts: CatalogFacts;
  status: CatalogStatus;
  /** Facts only one team has given. */
  unconfirmed: CatalogFactField[];
  /** Facts teams disagree on, with no majority. The value shown is the one shared first. */
  differs: CatalogFactField[];
}

export interface CatalogContribution {
  teamId: string;
  facts: CatalogFacts;
  /** When the team first shared it (ISO): ties go to the earliest, so the catalog doesn't flip back and forth. */
  at: string;
}

/**
 * One product made of every team's facts: for each field the value most teams
 * give (one vote a team). Null when it shouldn't be listed: nobody says what
 * kind of item it is, or it's a brand Rigg doesn't know and only one team has it.
 */
export function mergeCatalogFacts(contributions: readonly CatalogContribution[]): MergedFacts | null {
  const sorted = [...contributions].sort((a, b) => a.at.localeCompare(b.at) || a.teamId.localeCompare(b.teamId));
  if (!sorted.length) return null;
  const teams = new Set(sorted.map((c) => c.teamId));
  if (!findBrand(sorted[0]!.facts.brand) && teams.size < 2) return null;

  /** Values with how many teams give each, most first; earliest first among equals. A team's first item that has the fact speaks for it. */
  const vote = (value: (f: CatalogFacts) => string | undefined) => {
    const voted = new Set<string>();
    const tally = new Map<string, { n: number; from: CatalogFacts }>();
    for (const c of sorted) {
      const v = value(c.facts);
      if (v === undefined || voted.has(c.teamId)) continue;
      voted.add(c.teamId);
      const t = tally.get(v);
      if (t) t.n++;
      else tally.set(v, { n: 1, from: c.facts });
    }
    return { total: voted.size, ranked: [...tally.values()].sort((a, b) => b.n - a.n) };
  };

  const facts: CatalogFacts = {
    brand: vote((f) => f.brand).ranked[0]!.from.brand,
    model: vote((f) => f.model).ranked[0]!.from.model,
  };
  const unconfirmed: CatalogFactField[] = [];
  const differs: CatalogFactField[] = [];
  for (const field of CATALOG_FACT_FIELDS) {
    const { total, ranked } = vote((f) => factValue(field, f));
    const top = ranked[0];
    if (!top) continue;
    (facts as Record<string, unknown>)[field] = top.from[field];
    if (ranked.length > 1 && top.n * 2 <= total) differs.push(field);
    else if (top.n < 2) unconfirmed.push(field);
  }
  if (!facts.category) return null;
  // A type or cable detail that belongs to another category than the one most teams gave.
  if (facts.itemType && itemTypeOf(facts.itemType)?.category !== facts.category) delete facts.itemType;
  const shown = (f: CatalogFactField) => facts[f] !== undefined;
  return {
    facts,
    status: differs.some(shown) ? "differs" : unconfirmed.some(shown) ? "unconfirmed" : "confirmed",
    unconfirmed: unconfirmed.filter(shown),
    differs: differs.filter(shown),
  };
}

/** A product in the Rigg catalog, as every team sees it. Never says which teams, or how many, shared it. */
export interface CatalogProduct extends MergedFacts {
  id: string;
  updatedAt: string;
  /** Comes with Rigg, read from the maker's own pages (baseCatalog.ts), not shared by teams. */
  base?: true;
  /** What it is, in Rigg's words. Base products only. */
  name?: string;
}

/**
 * What to call a catalog product: its built-in type, else its category. Teams' own item names are never shared.
 * A type's full name describes the typical one ("Ceiling microphone array, Dante"). Said of a
 * real product, that would be a claim no team made, so only the kind of thing is kept.
 */
export function catalogItemName(f: CatalogFacts): string {
  const type = itemTypeOf(f.itemType);
  if (!type) return CATEGORY_LABEL[f.category ?? "accessory"];
  return type.name
    .replace(/(, | \(| \/ confidence).*$/, "")
    .replace(/\b4K (commercial )?/, "")
    .replace("PoE+ managed", "PoE")
    .replace(/^UPS .*$/, "UPS")
    .replace(/^Powered (.)/, (_, c: string) => c.toUpperCase());
}

/** A library item started from a catalog product: the facts, no price. The team adds its own. */
export function productFromCatalog(f: CatalogFacts, id: string, name = catalogItemName(f)): Product {
  return Product.parse({ ...f, id, name, category: f.category ?? "accessory" });
}

/** The facts an item lacks that the catalog has. */
export function missingFacts(p: Product, f: CatalogFacts): CatalogFactField[] {
  return CATALOG_FACT_FIELDS.filter((k) => {
    // Always set on an item, so never "missing"; and a cable's price depends on how it is sold.
    if (k === "category" || k === "priceUnit" || f[k] === undefined) return false;
    // A detail for another kind of item than the team says this is.
    if (f.category && f.category !== p.category) return false;
    const v = p[k];
    return v === undefined || (Array.isArray(v) && !v.length);
  });
}

/** An item with its blanks filled from the catalog. Nothing the team entered changes. */
export function fillFromCatalog(p: Product, f: CatalogFacts): Product {
  return Product.parse({ ...p, ...Object.fromEntries(missingFacts(p, f).map((k) => [k, f[k]])) });
}

/** Text a catalog search looks in: brand under all its names, model with and without punctuation, and type. */
export function catalogSearchText(f: CatalogFacts): string {
  const b = findBrand(f.brand);
  return [f.brand, ...(b ? [b.name, ...(b.aka ?? [])] : []), f.model, norm(f.model), norm(f.brand), catalogItemName(f), CATEGORY_LABEL[f.category ?? "accessory"]].join(" ").toLowerCase();
}
