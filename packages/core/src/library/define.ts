import type { PortDirection, PortSpec, ProductCategory, SignalType } from "../model";

/**
 * Starter library: real products from leading AV brands, written in our own
 * format from facts on each manufacturer's own public product pages, user
 * guides and spec sheets. Only facts are kept (model, ports, signals, rack
 * size, power). No descriptions, images or spec-sheet text are copied, and
 * nothing comes from third-party aggregators. Every entry links to the
 * manufacturer page it was checked against.
 *
 * Prices are OUR rough budget estimates in USD (priceBasis "estimate"), not
 * manufacturer list prices or quotes.
 */
export interface LibraryEntry {
  /** Manufacturer model number, e.g. "MXA920". */
  model: string;
  /** Short plain name in our words, e.g. "Ceiling array microphone". */
  name: string;
  category: ProductCategory;
  ports: PortSpec[];
  /** Budget estimate, whole USD. */
  price: number;
  rackUnits?: number;
  capacityU?: number;
  powerW?: number;
  /** Manufacturer page or document the facts were checked against. */
  source: string;
}

export interface BrandLibrary {
  brand: string;
  /** Prefix for SKUs, e.g. "SHURE". */
  code: string;
  /** Date the entries were checked, YYYY-MM-DD. */
  checked: string;
  entries: LibraryEntry[];
}

/** One port. */
export function port(name: string, signal: SignalType, direction: PortDirection): PortSpec {
  return { name, signal, direction };
}

/** `count` numbered ports: "HDMI IN 1", "HDMI IN 2", … (no number when count is 1). */
export function ports(count: number, label: string, signal: SignalType, direction: PortDirection): PortSpec[] {
  return Array.from({ length: count }, (_, i) => port(count === 1 ? label : `${label} ${i + 1}`, signal, direction));
}

/** A single RJ45 that carries PoE power, Dante audio and control. */
export const DANTE_POE = port("Network (PoE, Dante)", "dante", "bidirectional");
export const LAN = port("LAN", "ethernet", "bidirectional");
export const POE_LAN = port("LAN (PoE)", "poe", "in");
export const RS232 = port("RS-232", "rs232", "bidirectional");
export const IR_IN = port("IR IN", "ir", "in");
export const POWER = port("Power", "power", "in");
