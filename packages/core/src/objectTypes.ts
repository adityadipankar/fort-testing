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
  group: "wall" | "ceiling" | "floor" | "table" | "rack";
  categories: ProductCategory[];
}

export const OBJECT_TYPES: readonly ObjectType[] = [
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
] as const;

const byKey = new Map(OBJECT_TYPES.map((t) => [t.key, t]));

export function getObjectType(key: string): ObjectType | undefined {
  return byKey.get(key);
}
