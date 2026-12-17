import type { DeviceObject } from "@signal/core";
import { TechIcon, techContext, type TechMark } from "./TechIcon";

/** Line drawings per device type (24×24, stroked). */
const DEVICE: Record<string, string> = {
  flat_panel_display: "M3 5h18v11H3zM9 20h6M12 16v4",
  ptz_camera: "M7 5h10v9H7zM12 9.5h0M10 14l-1 3h6l-1-3M6 20h12M9.5 9.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0",
  wireless_ap: "M5 15h14v4H5zM8 17h0M8.5 11.5a5 5 0 0 1 7 0M6 9a8.5 8.5 0 0 1 12 0",
  wall_plate: "M6 4h12v16H6zM10 9h4v2h-4zM10 14h4v2h-4z",
  control_panel: "M4 6h16v12H4zM7 9h6v6H7zM16 9h1M16 12h1M16 15h1",
  projection_screen: "M3 4h18M4 4v11h16V4M12 15v3M9 21l3-3 3 3",
  projector: "M3 8h18v8H3zM6 19h2M16 19h2M16 12a2 2 0 1 0 0-.01M6 11h5",
  ceiling_speaker: "M12 12m-8 0a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 12m-3 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0M12 12h0",
  ceiling_mic_array: "M4 4h16v16H4zM9 9h0M15 9h0M9 15h0M15 15h0M12 12h0",
  floor_box: "M4 4h16v16H4zM8 8h8v8H8zM10.5 11v2M13.5 11v2",
  floor_core: "M12 12m-8 0a8 8 0 1 0 16 0 8 8 0 1 0-16 0M9 10.5v3M15 10.5v3M12 9v6",
  table_box: "M3 11h18v6H3zM7 11V8h10v3M7 14h2M11 14h2M15 14h2",
  table_mic: "M10 4h4v7a2 2 0 0 1-4 0zM7 10a5 5 0 0 0 10 0M12 15v4M8 20h8",
  dsp: "M3 7h18v10H3zM7 12h0M10 10v4M13 9v6M16 11v2",
  matrix_switcher: "M3 7h18v10H3zM6 10h3M6 14h3M15 10h3M15 14h3M9 10l6 4M9 14l6-4",
  network_switch: "M3 8h18v8H3zM6 12h1.5M9 12h1.5M12 12h1.5M15 12h1.5M18 12h0",
  amplifier: "M3 7h18v10H3zM9 12m-3 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0M15 10h3M15 14h3",
  control_processor: "M7 7h10v10H7zM10 10h4v4h-4zM10 4v3M14 4v3M10 17v3M14 17v3M4 10h3M4 14h3M17 10h3M17 14h3",
};

const TECH: Record<string, TechMark> = {
  wall_object: "object",
  ceiling_object: "object",
  floor_object: "object",
  power_clock: "clock",
  power_duplex: "duplex",
  power_quad: "quad",
};

/** The icon for an object's type: the design's technical symbol for outlets and generic objects, a device drawing otherwise. */
export function ObjectIcon({ object, size = 16 }: { object: Pick<DeviceObject, "objectType" | "mount">; size?: number }) {
  const mark = TECH[object.objectType];
  if (mark) {
    const fromType = object.objectType.split("_")[0]!;
    const where = object.mount ?? (["wall", "ceiling", "floor"].includes(fromType) ? fromType : "wall");
    return <TechIcon context={techContext(where)} mark={mark} size={size} />;
  }
  const d = DEVICE[object.objectType] ?? "M4 4h16v16H4zM9 12h6";
  return (
    <svg className="obj-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#4b5753" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
