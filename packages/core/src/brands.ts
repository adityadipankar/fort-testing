import type { Product } from "./model";

/**
 * Rigg's brand logo library: which brands we keep a logo for, and how the
 * brand names people type or import ("SHURE INC.", "Q-SYS", "Sharp NEC")
 * find the right one. This is only logos keyed by brand; Rigg has no
 * product catalog. The files are apps/web/public/brand-logos/<id>.svg, and
 * SOURCES.md there says where each came from and how to add one.
 *
 * Logos are looked up when a product is drawn, never saved with it, so a logo
 * added here shows on every library and design that already uses the brand.
 */
export interface Brand {
  /** Also the logo's file name. */
  id: string;
  name: string;
  /** Other names the same company's products are listed under. */
  aka?: string[];
  /** The name is an everyday word: only a brand field may match it, never the start of an item's name. */
  word?: boolean;
  /** The logo is a light colour, drawn on a black tile instead of a white one. */
  dark?: boolean;
}

export const BRANDS: readonly Brand[] = [
  { id: "abb", name: "ABB" },
  { id: "akg", name: "AKG" },
  { id: "amd", name: "AMD" },
  { id: "amphenol", name: "Amphenol" },
  { id: "amx", name: "AMX" },
  { id: "apple", name: "Apple", word: true },
  { id: "arista", name: "Arista" },
  { id: "aruba", name: "Aruba", aka: ["Aruba Networks", "HPE Aruba", "HPE Aruba Networking"] },
  { id: "audio-technica", name: "Audio-Technica" },
  { id: "avaya", name: "Avaya" },
  { id: "avid", name: "Avid" },
  { id: "axis", name: "Axis Communications", aka: ["Axis"], word: true },
  { id: "bang-olufsen", name: "Bang & Olufsen", aka: ["B&O"] },
  { id: "barco", name: "Barco" },
  { id: "behringer", name: "Behringer" },
  { id: "belden", name: "Belden" },
  { id: "belkin", name: "Belkin" },
  { id: "benq", name: "BenQ" },
  { id: "beyerdynamic", name: "beyerdynamic" },
  { id: "black-box", name: "Black Box", word: true },
  { id: "blackmagic-design", name: "Blackmagic Design", aka: ["Blackmagic", "BMD"] },
  { id: "bluesound", name: "Bluesound" },
  { id: "bosch", name: "Bosch", aka: ["Bosch Security", "Bosch Security Systems", "Bosch Building Technologies"] },
  { id: "bose", name: "Bose" },
  { id: "bowers-wilkins", name: "Bowers & Wilkins", aka: ["B&W"] },
  { id: "brightsign", name: "BrightSign" },
  { id: "canon", name: "Canon" },
  { id: "christie", name: "Christie", aka: ["Christie Digital"], word: true },
  { id: "cisco", name: "Cisco", aka: ["Cisco Systems"] },
  { id: "meraki", name: "Cisco Meraki", aka: ["Meraki"] },
  { id: "corning", name: "Corning", aka: ["Corning Optical Communications"], word: true },
  { id: "crown", name: "Crown", aka: ["Crown Audio"], word: true },
  { id: "db-audiotechnik", name: "d&b audiotechnik", aka: ["d&b"] },
  { id: "dahua", name: "Dahua" },
  { id: "daktronics", name: "Daktronics" },
  { id: "dante", name: "Dante", aka: ["Audinate"], word: true },
  { id: "dell", name: "Dell", aka: ["Dell Technologies", "Dell EMC"] },
  { id: "denon", name: "Denon" },
  { id: "dynaudio", name: "Dynaudio" },
  { id: "eaton", name: "Eaton" },
  { id: "electro-voice", name: "Electro-Voice" },
  { id: "elgato", name: "Elgato" },
  { id: "elo", name: "Elo", aka: ["Elo Touch", "Elo Touch Solutions"], word: true },
  { id: "epson", name: "Epson", aka: ["Seiko Epson"] },
  { id: "evertz", name: "Evertz" },
  { id: "extron", name: "Extron", aka: ["Extron Electronics"], dark: true },
  { id: "focal", name: "Focal", word: true },
  { id: "focusrite", name: "Focusrite" },
  { id: "fortinet", name: "Fortinet" },
  { id: "genelec", name: "Genelec" },
  { id: "genetec", name: "Genetec" },
  { id: "google", name: "Google" },
  { id: "gopro", name: "GoPro" },
  { id: "grass-valley", name: "Grass Valley" },
  { id: "hanwha-vision", name: "Hanwha Vision", aka: ["Hanwha", "Hanwha Techwin"] },
  { id: "harman", name: "Harman", aka: ["Harman Professional", "Harman International"] },
  { id: "hikvision", name: "Hikvision" },
  { id: "hisense", name: "Hisense" },
  { id: "hitachi", name: "Hitachi" },
  { id: "hp", name: "HP", aka: ["Hewlett-Packard", "HP Inc"] },
  { id: "hpe", name: "HPE", aka: ["Hewlett Packard Enterprise"] },
  { id: "huawei", name: "Huawei" },
  { id: "hubbell", name: "Hubbell" },
  { id: "hunter-douglas", name: "Hunter Douglas" },
  { id: "ibm", name: "IBM" },
  { id: "infocus", name: "InFocus" },
  { id: "integra", name: "Integra", word: true },
  { id: "intel", name: "Intel" },
  { id: "jabra", name: "Jabra" },
  { id: "jbl", name: "JBL", aka: ["JBL Professional"] },
  { id: "juniper", name: "Juniper Networks", aka: ["Juniper"] },
  { id: "jvc", name: "JVC" },
  { id: "knx", name: "KNX" },
  { id: "l-acoustics", name: "L-Acoustics" },
  { id: "legrand", name: "Legrand", aka: ["Legrand AV"] },
  { id: "lenovo", name: "Lenovo" },
  { id: "leviton", name: "Leviton" },
  { id: "lg", name: "LG", aka: ["LG Business Solutions"] },
  { id: "lightware", name: "Lightware", aka: ["Lightware Visual Engineering"], word: true },
  { id: "logitech", name: "Logitech", aka: ["Logi"] },
  { id: "lutron", name: "Lutron", aka: ["Lutron Electronics"] },
  { id: "marantz", name: "Marantz" },
  { id: "matrox", name: "Matrox", aka: ["Matrox Video"] },
  { id: "microsoft", name: "Microsoft", aka: ["Microsoft Surface"] },
  { id: "mikrotik", name: "MikroTik" },
  { id: "mitel", name: "Mitel" },
  { id: "mitsubishi-electric", name: "Mitsubishi Electric" },
  { id: "nad", name: "NAD" },
  { id: "nec", name: "NEC", aka: ["NEC Display Solutions", "NEC Display"] },
  { id: "netgear", name: "NETGEAR" },
  { id: "neumann", name: "Neumann", aka: ["Georg Neumann"] },
  { id: "neutrik", name: "Neutrik" },
  { id: "newtek", name: "NewTek" },
  { id: "nvidia", name: "NVIDIA", aka: ["Nvidia Shield"] },
  { id: "onkyo", name: "Onkyo" },
  { id: "optoma", name: "Optoma", aka: ["Optoma Technology"] },
  { id: "panasonic", name: "Panasonic", aka: ["Panasonic Connect"] },
  { id: "panduit", name: "Panduit" },
  { id: "philips", name: "Philips", aka: ["Philips Professional Display Solutions"] },
  { id: "philips-hue", name: "Philips Hue", aka: ["Hue"] },
  { id: "pioneer", name: "Pioneer", word: true },
  { id: "planar", name: "Planar", aka: ["Planar Systems"] },
  { id: "poly", name: "Poly", aka: ["HP Poly", "Poly Studio"], word: true },
  { id: "polycom", name: "Polycom" },
  { id: "q-sys", name: "Q-SYS", aka: ["QSC Q-SYS"] },
  { id: "qnap", name: "QNAP" },
  { id: "raspberry-pi", name: "Raspberry Pi", aka: ["Raspberry"] },
  { id: "rcf", name: "RCF", aka: ["RCF Audio"] },
  { id: "riedel", name: "Riedel" },
  { id: "rittal", name: "Rittal" },
  { id: "roku", name: "Roku" },
  { id: "roland", name: "Roland", aka: ["Roland Pro AV"] },
  { id: "rode", name: "RØDE" },
  { id: "samsung", name: "Samsung", aka: ["Samsung Display"] },
  { id: "schneider-electric", name: "Schneider Electric", aka: ["Schneider"] },
  { id: "seagate", name: "Seagate" },
  { id: "sennheiser", name: "Sennheiser", aka: ["Sennheiser Business Communications"] },
  { id: "sharp", name: "Sharp", word: true },
  { id: "sharp-nec", name: "Sharp NEC", aka: ["Sharp NEC Display Solutions"] },
  { id: "shure", name: "Shure", dark: true },
  { id: "siemens", name: "Siemens" },
  { id: "solid-state-logic", name: "Solid State Logic", aka: ["SSL"] },
  { id: "somfy", name: "Somfy" },
  { id: "sonos", name: "Sonos" },
  { id: "sony", name: "Sony", aka: ["Sony Professional"] },
  { id: "soundcraft", name: "Soundcraft" },
  { id: "startech", name: "StarTech.com", aka: ["StarTech"] },
  { id: "steinberg", name: "Steinberg" },
  { id: "synology", name: "Synology" },
  { id: "tannoy", name: "Tannoy" },
  { id: "tascam", name: "Tascam" },
  { id: "tcl", name: "TCL" },
  { id: "toshiba", name: "Toshiba" },
  { id: "tp-link", name: "TP-Link", aka: ["Omada"] },
  { id: "tripp-lite", name: "Tripp Lite" },
  { id: "ubiquiti", name: "Ubiquiti", aka: ["UniFi", "Ubiquiti Networks", "UI"] },
  { id: "vertiv", name: "Vertiv" },
  { id: "viewsonic", name: "ViewSonic" },
  { id: "vizio", name: "Vizio" },
  { id: "wacom", name: "Wacom" },
  { id: "western-digital", name: "Western Digital", aka: ["WD"] },
  { id: "yamaha", name: "Yamaha", aka: ["Yamaha Pro Audio", "Yamaha Unified Communications"] },
  { id: "zoom", name: "Zoom", aka: ["Zoom Video Communications"], word: true },
  { id: "zyxel", name: "Zyxel" },
];

const norm = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/ø/g, "o")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "");

/**
 * Company-form and place words a price list adds after the brand. Words that
 * can make it a different company ("Professional", "Audio") are not here:
 * no logo is better than the wrong one.
 */
const TAIL = /[\s,]+(inc|incorporated|ltd|limited|llc|corp|corporation|co|company|gmbh|ag|bv|plc|pty|pvt|electronics|international|usa|us|uk|america|americas|north america|europe|emea|india|apac)\.?$/i;

const BY_KEY = new Map<string, Brand>();
for (const b of BRANDS) for (const n of [b.name, ...(b.aka ?? [])]) BY_KEY.set(norm(n), b);

/** The brand a brand field names, or undefined when we have no logo for it. */
export function findBrand(name: string): Brand | undefined {
  let s = name.trim().replace(/[®™©]/g, "");
  for (;;) {
    const hit = BY_KEY.get(norm(s));
    if (hit) return hit;
    const shorter = s.replace(TAIL, "").trim();
    if (!shorter || shorter === s) return undefined;
    s = shorter;
  }
}

/** Longest brand name we look for at the start of an item's name, in words. */
const LEAD_WORDS = 3;

/**
 * The brand of a product: its brand field or, when that is blank, the brand
 * its name starts with ("Shure MXA920 ceiling mic").
 */
export function productBrand(p: Pick<Product, "brand" | "name">): Brand | undefined {
  if (p.brand.trim()) return findBrand(p.brand);
  const words = p.name.trim().split(/\s+/).slice(0, LEAD_WORDS);
  for (let n = words.length; n > 0; n--) {
    const hit = BY_KEY.get(norm(words.slice(0, n).join(" ")));
    if (hit && !hit.word) return hit;
  }
  return undefined;
}

/** What a brand's tile shows when we have no logo for it. */
export interface NameTile {
  text: string;
  /** The maker's own colors; left out = the neutral marker color. */
  bg?: string;
  fg?: string;
}

/**
 * Name tiles in the maker's own color, for brands whose logo isn't in the
 * library yet. The colors are the makers', so they are data, not design tokens.
 */
const NAME_TILES = new Map<string, NameTile>(
  Object.entries({
    aver: { bg: "#ffffff", fg: "#1f3a93", text: "AVer" },
    biamp: { bg: "#e5482f", fg: "#ffffff", text: "biamp" },
    middleatlantic: { bg: "#333a40", fg: "#ffffff", text: "MA" },
    qsc: { bg: "#111111", fg: "#ffffff", text: "QSC" },
  }),
);

/**
 * The tile that stands in for a missing logo: the brand's name in its own
 * color, or two letters for any other. Drawn by the app (ui/Logo.tsx) and by
 * proposals (report proposalDoc.ts), so both show the same one.
 */
export function nameTile(label: string): NameTile {
  return NAME_TILES.get(norm(label)) ?? { text: label.trim().slice(0, 2).toUpperCase() };
}

/** How many of the brands in a list we have a logo for, and the ones we don't, by name. */
export function brandLogoCoverage(products: readonly Pick<Product, "brand" | "name">[]): { matched: number; missing: string[] } {
  const matched = new Set<string>();
  const missing = new Map<string, string>();
  for (const p of products) {
    const hit = productBrand(p);
    if (hit) matched.add(hit.id);
    else if (p.brand.trim() && !missing.has(norm(p.brand))) missing.set(norm(p.brand), p.brand.trim());
  }
  return { matched: matched.size, missing: [...missing.values()].sort((a, b) => a.localeCompare(b)) };
}

/**
 * Brands to offer while someone types in a brand field: names starting with
 * the text first, then names containing it (other names match from their start). `own` are the
 * brands already in the design or library, offered ahead of the rest.
 */
export function suggestBrands(text: string, own: readonly string[] = [], limit = 8): string[] {
  const q = norm(text);
  const seen = new Set<string>();
  const pool: { name: string; keys: string[] }[] = [];
  const add = (name: string, keys: string[]) => {
    const key = findBrand(name)?.id ?? norm(name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    pool.push({ name, keys });
  };
  for (const o of [...own].sort((a, b) => norm(a).localeCompare(norm(b)))) if (o.trim()) add(o.trim(), [norm(o)]);
  for (const b of [...BRANDS].sort((x, y) => x.name.localeCompare(y.name))) add(b.name, [norm(b.name), ...(b.aka ?? []).map(norm)]);
  const starts = pool.filter((p) => p.keys.some((k) => k.startsWith(q)));
  const contains = pool.filter((p) => !starts.includes(p) && p.keys[0]!.includes(q));
  return [...starts, ...contains].slice(0, limit).map((p) => p.name);
}
