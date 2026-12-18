import { Product, type ProductInput } from "../model";
import { BIAMP } from "./biamp";
import { NEAT, POLY, YEALINK } from "./conferencing";
import type { BrandLibrary, LibraryEntry } from "./define";
import { BARCO, EPSON, LG, SONY } from "./displays";
import { MIDDLE_ATLANTIC, NETGEAR, PTZOPTICS } from "./infrastructure";
import { AUDIO_TECHNICA, CISCO, PANASONIC } from "./more";
import { BLUSTREAM, BOSE, SHARP_NEC, YAMAHA } from "./batch2";
import { AUDINATE, BENQ } from "./batch3";
import { BIRDDOG, MARSHALL, OPTOMA } from "./batch4";
import { LOGITECH } from "./logitech";
import { QSC } from "./qsc";
import { SENNHEISER } from "./sennheiser";
import { SHURE } from "./shure";
import { KRAMER, LIGHTWARE } from "./switching";

export type { BrandLibrary, LibraryEntry } from "./define";

/** Brands in the starter library, in the order they are listed. */
export const LIBRARY_BRANDS: readonly BrandLibrary[] = [
  SHURE, BIAMP, QSC, SENNHEISER, AUDIO_TECHNICA, YAMAHA, BOSE, AUDINATE, LOGITECH, CISCO, POLY, YEALINK, NEAT,
  LG, SONY, SHARP_NEC, BENQ, EPSON, PANASONIC, OPTOMA, BARCO, LIGHTWARE, KRAMER, BLUSTREAM, NETGEAR, PTZOPTICS, BIRDDOG, MARSHALL, MIDDLE_ATLANTIC,
];

function slug(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function skuPart(s: string): string {
  return s.toUpperCase().normalize("NFKD").replace(/[^A-Z0-9+]+/g, "-").replace(/^-|-$/g, "");
}

export function libraryProduct(lib: BrandLibrary, e: LibraryEntry): Product {
  const input: ProductInput = {
    id: `lib_${slug(lib.brand)}_${slug(e.model)}`,
    sku: `${lib.code}-${skuPart(e.model)}`,
    brand: lib.brand,
    model: e.model,
    name: e.name,
    category: e.category,
    description: "Facts from the manufacturer's own published specifications. Budget price, not a quote.",
    unitPrice: { amount: e.price * 100, currency: "USD" },
    priceBasis: "estimate",
    ports: e.ports,
    rackUnits: e.rackUnits,
    capacityU: e.capacityU,
    powerW: e.powerW,
    source: { url: e.source, checked: lib.checked },
  };
  return Product.parse(input);
}

/** Real products from leading AV brands, built from manufacturers' own published facts. */
export const LIBRARY_PRODUCTS: Product[] = LIBRARY_BRANDS.flatMap((lib) => lib.entries.map((e) => libraryProduct(lib, e)));
