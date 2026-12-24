import type { Mount, ProductCategory } from "./model";

/**
 * The broad object types a survey engineer can drop on the sketch.
 * Engineering later picks a catalog product in one of `categories`.
 */
export interface ObjectType {
  key: string;
  label: string;
  /** Prefix for generated references, e.g. "FP" → "FP-01". */
  refPrefix: string;
  defaultMount: Mount;
  /** Section in the mobile "Add" sheet. */
  group: "technical" | "power" | "wall" | "ceiling" | "floor" | "table" | "rack";
  /** Product categories engineering may pick from; empty means any. */
  categories: ProductCategory[];
}

export const OBJECT_TYPES: readonly ObjectType[] = [
  // Generic markers dropped from the mobile "Add" sheet; the type is refined in details.
  { key: "wall_object", label: "Wall object", refPrefix: "WO", defaultMount: "wall", group: "technical", categories: [] },
  { key: "ceiling_object", label: "Ceiling object", refPrefix: "CO", defaultMount: "ceiling", group: "technical", categories: [] },
  { key: "floor_object", label: "Floor object", refPrefix: "FO", defaultMount: "floor", group: "technical", categories: [] },
  { key: "power_duplex", label: "Duplex outlet", refPrefix: "PD", defaultMount: "wall", group: "power", categories: ["accessory"] },
  { key: "power_quad", label: "Quad outlet", refPrefix: "PQ", defaultMount: "wall", group: "power", categories: ["accessory"] },
  { key: "power_clock", label: "Clock outlet", refPrefix: "PC", defaultMount: "wall", group: "power", categories: ["accessory"] },
  { key: "flat_panel_display", label: "Flat Panel Display", refPrefix: "FP", defaultMount: "wall", group: "wall", categories: ["display"] },
  { key: "ptz_camera", label: "PTZ Camera", refPrefix: "CA", defaultMount: "wall", group: "wall", categories: ["camera"] },
  { key: "wireless_ap", label: "Wireless AP", refPrefix: "AP", defaultMount: "wall", group: "wall", categories: ["wireless_ap"] },
  { key: "wall_plate", label: "Wall Plate", refPrefix: "WP", defaultMount: "wall", group: "wall", categories: ["connectivity"] },
  { key: "control_panel", label: "Control Panel", refPrefix: "CP", defaultMount: "wall", group: "wall", categories: ["control"] },
  { key: "projection_screen", label: "Projection Screen", refPrefix: "SC", defaultMount: "wall", group: "wall", categories: ["screen"] },
  { key: "projector", label: "Projector", refPrefix: "PR", defaultMount: "ceiling", group: "ceiling", categories: ["projector"] },
  { key: "ceiling_speaker", label: "Ceiling Speaker", refPrefix: "SP", defaultMount: "ceiling", group: "ceiling", categories: ["speaker"] },
  { key: "ceiling_mic_array", label: "Ceiling Mic Array", refPrefix: "MI", defaultMount: "ceiling", group: "ceiling", categories: ["microphone"] },
  { key: "floor_box", label: "Floor Box", refPrefix: "FB", defaultMount: "floor", group: "floor", categories: ["floor_box"] },
  { key: "floor_core", label: "Floor Core", refPrefix: "FC", defaultMount: "floor", group: "floor", categories: ["floor_box", "connectivity"] },
  { key: "table_box", label: "Table Box", refPrefix: "TB", defaultMount: "table", group: "table", categories: ["connectivity"] },
  { key: "table_mic", label: "Table Microphone", refPrefix: "TM", defaultMount: "table", group: "table", categories: ["microphone"] },
  { key: "dsp", label: "DSP", refPrefix: "DS", defaultMount: "rack", group: "rack", categories: ["dsp"] },
  { key: "matrix_switcher", label: "Matrix Switcher", refPrefix: "MX", defaultMount: "rack", group: "rack", categories: ["switcher"] },
  { key: "network_switch", label: "Network Switch", refPrefix: "SW", defaultMount: "rack", group: "rack", categories: ["network"] },
  { key: "amplifier", label: "Amplifier", refPrefix: "AM", defaultMount: "rack", group: "rack", categories: ["speaker", "dsp"] },
  { key: "control_processor", label: "Control Processor", refPrefix: "CT", defaultMount: "rack", group: "rack", categories: ["control"] },
  // Covers empty rack units. Drawn as a plain panel, and left out of the device schedules (rackArrange.ts).
  { key: "blank_panel", label: "Blank Panel", refPrefix: "BP", defaultMount: "rack", group: "rack", categories: ["accessory"] },
] as const;

const byKey = new Map(OBJECT_TYPES.map((t) => [t.key, t]));

export function getObjectType(key: string): ObjectType | undefined {
  return byKey.get(key);
}

const AREA_KIND_LABELS: Record<string, string> = { wall: "Wall", floor: "Floor", ceiling: "Ceiling", table: "Table", other: "Area" };

export function areaKindLabel(kind: string): string {
  return AREA_KIND_LABELS[kind] ?? "Area";
}

/** A panel that covers an empty rack unit. */
export const BLANK_PANEL = "blank_panel";
export const isBlankPanel = (o: { objectType: string }): boolean => o.objectType === BLANK_PANEL;
