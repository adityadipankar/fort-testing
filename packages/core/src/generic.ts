import { Product, type PortDirection, type PortSpec, type ProductCategory, type ProductInput, type SignalType } from "./model";
import { LIBRARY_PRODUCTS } from "./library";
import { SAMPLE_PRODUCTS } from "./sample";

/**
 * Generic catalog: brand-neutral devices and cables with the ports a typical
 * product of that kind has. They let a team map a room before choosing makes
 * and models, and they are ours to publish (no manufacturer data is copied).
 *
 * Prices are rough BUDGET ESTIMATES in USD for early costing, not quotes.
 * Swap a generic item for a real product once the brand is chosen.
 */

export const GENERIC_BRAND = "Generic";

// ------------------------------------------------------------------ helpers

export function port(name: string, signal: SignalType, direction: PortDirection): PortSpec {
  return { name, signal, direction };
}

/** "HDMI IN 1", "HDMI IN 2", … */
export function many(count: number, label: string, signal: SignalType, direction: PortDirection): PortSpec[] {
  return Array.from({ length: count }, (_, i) => port(count === 1 ? label : `${label} ${i + 1}`, signal, direction));
}

export const LAN = port("LAN", "ethernet", "bidirectional");
export const POE_IN = port("PoE", "poe", "in");
export const RS232 = port("RS-232", "rs232", "bidirectional");
export const IR = port("IR", "ir", "out");
export const POWER = port("Power", "power", "in");

export interface DeviceDef {
  key: string; // becomes id gen_<key> and sku GEN-<KEY>
  name: string;
  category: ProductCategory;
  price: number; // whole USD
  ports: PortSpec[];
  rackUnits?: number;
  capacityU?: number;
  description?: string;
}

function device(d: DeviceDef): ProductInput {
  const sku = `GEN-${d.key.toUpperCase().replace(/_/g, "-")}`;
  return {
    id: `gen_${d.key}`,
    sku,
    brand: GENERIC_BRAND,
    model: sku.slice(4),
    name: d.name,
    category: d.category,
    description: d.description ?? "Generic placeholder with typical ports. Budget price, not a quote.",
    unitPrice: { amount: d.price * 100, currency: "USD" },
    ports: d.ports,
    rackUnits: d.rackUnits,
    capacityU: d.capacityU,
  };
}

// ------------------------------------------------------------------ devices

function displays(): DeviceDef[] {
  const sizes: [number, number][] = [[43, 700], [55, 1100], [65, 1700], [75, 2600], [86, 4200], [98, 7500]];
  const flat = sizes.map(([inch, price]) => ({
    key: `display_${inch}`,
    name: `${inch}" 4K commercial display`,
    category: "display" as const,
    price,
    ports: [...many(3, "HDMI IN", "hdmi", "in"), port("USB-C IN", "usb", "in"), LAN, RS232, POWER],
  }));
  return [
    ...flat,
    { key: "display_65_touch", name: '65" interactive touch display', category: "display", price: 4500,
      ports: [...many(3, "HDMI IN", "hdmi", "in"), port("USB-C IN", "usb", "in"), port("Touch USB", "usb", "out"), LAN, RS232, POWER] },
    { key: "display_86_touch", name: '86" interactive touch display', category: "display", price: 8500,
      ports: [...many(3, "HDMI IN", "hdmi", "in"), port("USB-C IN", "usb", "in"), port("Touch USB", "usb", "out"), LAN, RS232, POWER] },
    { key: "led_wall_controller", name: "LED video wall processor", category: "display", price: 6000, rackUnits: 2,
      ports: [...many(4, "HDMI IN", "hdmi", "in"), ...many(8, "LED OUT", "ethernet", "out"), LAN, POWER] },
  ];
}

function projectionDefs(): DeviceDef[] {
  return [
    { key: "projector_5k", name: "5,000 lm laser projector", category: "projector", price: 3000,
      ports: [...many(2, "HDMI IN", "hdmi", "in"), port("HDBT IN", "hdbaset", "in"), LAN, RS232, POWER] },
    { key: "projector_8k", name: "8,000 lm laser projector", category: "projector", price: 9000,
      ports: [...many(2, "HDMI IN", "hdmi", "in"), port("HDBT IN", "hdbaset", "in"), port("SDI IN", "sdi", "in"), LAN, RS232, POWER] },
    { key: "projector_ust", name: "Ultra short throw projector", category: "projector", price: 2500,
      ports: [...many(2, "HDMI IN", "hdmi", "in"), LAN, RS232, POWER] },
    { key: "screen_motorized_120", name: '120" motorized projection screen', category: "screen", price: 1800,
      ports: [port("Trigger IN", "control", "in"), port("RS-232", "rs232", "in"), POWER] },
    { key: "screen_fixed_120", name: '120" fixed-frame projection screen', category: "screen", price: 1200, ports: [] },
  ];
}

function cameraDefs(): DeviceDef[] {
  return [
    { key: "ptz_camera_hdmi", name: "PTZ camera, 12x, HDMI/USB/IP", category: "camera", price: 1600,
      ports: [port("HDMI OUT", "hdmi", "out"), port("USB OUT", "usb", "out"), POE_IN, RS232] },
    { key: "ptz_camera_sdi", name: "PTZ camera, 20x, 3G-SDI/HDMI/IP", category: "camera", price: 3200,
      ports: [port("SDI OUT", "sdi", "out"), port("HDMI OUT", "hdmi", "out"), POE_IN, RS232] },
    { key: "ptz_camera_ndi", name: "PTZ camera, NDI", category: "camera", price: 2500,
      ports: [port("NDI OUT", "ndi", "out"), port("HDMI OUT", "hdmi", "out"), POE_IN] },
    { key: "usb_conference_camera", name: "USB conference camera", category: "camera", price: 700,
      ports: [port("USB OUT", "usb", "out"), POWER] },
    { key: "video_bar", name: "All-in-one video bar (camera, mics, speakers)", category: "camera", price: 2200,
      ports: [port("USB OUT", "usb", "out"), port("HDMI IN", "hdmi", "in"), port("HDMI OUT", "hdmi", "out"), LAN, POWER] },
    { key: "document_camera", name: "Document camera", category: "camera", price: 600,
      ports: [port("HDMI OUT", "hdmi", "out"), port("USB OUT", "usb", "out"), POWER] },
  ];
}

function micDefs(): DeviceDef[] {
  return [
    { key: "ceiling_mic_array", name: "Ceiling microphone array, Dante", category: "microphone", price: 3000,
      ports: [POE_IN, port("Dante", "dante", "out")] },
    { key: "table_mic_array", name: "Table microphone array, Dante", category: "microphone", price: 1200,
      ports: [POE_IN, port("Dante", "dante", "out")] },
    { key: "boundary_mic", name: "Boundary microphone, analog", category: "microphone", price: 250,
      ports: [port("Mic OUT", "analog_audio", "out")] },
    { key: "gooseneck_mic", name: "Gooseneck microphone, analog", category: "microphone", price: 300,
      ports: [port("Mic OUT", "analog_audio", "out")] },
    { key: "handheld_wireless_mic", name: "Wireless handheld mic system", category: "microphone", price: 900,
      ports: [port("Audio OUT", "analog_audio", "out"), port("Dante", "dante", "out"), LAN, POWER] },
    { key: "lavalier_wireless_mic", name: "Wireless lavalier mic system", category: "microphone", price: 900,
      ports: [port("Audio OUT", "analog_audio", "out"), port("Dante", "dante", "out"), LAN, POWER] },
  ];
}

function speakerDefs(): DeviceDef[] {
  return [
    { key: "ceiling_speaker_6", name: '6.5" ceiling speaker, 70/100 V', category: "speaker", price: 150,
      ports: [port("SPK IN", "speaker", "in"), port("SPK THRU", "speaker", "out")] },
    { key: "ceiling_speaker_poe", name: "PoE ceiling speaker, Dante", category: "speaker", price: 600,
      ports: [POE_IN, port("Dante", "dante", "in")] },
    { key: "pendant_speaker", name: "Pendant speaker, 70/100 V", category: "speaker", price: 300,
      ports: [port("SPK IN", "speaker", "in"), port("SPK THRU", "speaker", "out")] },
    { key: "surface_speaker", name: "Surface-mount speaker, 8 ohm / 70 V", category: "speaker", price: 350,
      ports: [port("SPK IN", "speaker", "in"), port("SPK THRU", "speaker", "out")] },
    { key: "soundbar", name: "Powered soundbar", category: "speaker", price: 500,
      ports: [port("HDMI ARC", "hdmi", "in"), port("Line IN", "analog_audio", "in"), POWER] },
    { key: "subwoofer", name: "Passive subwoofer", category: "speaker", price: 700,
      ports: [port("SPK IN", "speaker", "in")] },
    { key: "amplifier_2ch", name: "2-channel power amplifier", category: "speaker", price: 800, rackUnits: 1,
      ports: [...many(2, "IN", "analog_audio", "in"), ...many(2, "SPK OUT", "speaker", "out"), POWER] },
    { key: "amplifier_4ch", name: "4-channel power amplifier", category: "speaker", price: 1400, rackUnits: 1,
      ports: [...many(4, "IN", "analog_audio", "in"), ...many(4, "SPK OUT", "speaker", "out"), POWER] },
    { key: "amplifier_4ch_dante", name: "4-channel network amplifier, Dante", category: "speaker", price: 2200, rackUnits: 1,
      ports: [port("Dante", "dante", "in"), ...many(4, "SPK OUT", "speaker", "out"), LAN, POWER] },
  ];
}

function dspDefs(): DeviceDef[] {
  return [
    { key: "dsp_small", name: "Conferencing DSP, 4x4 + Dante + USB", category: "dsp", price: 2500, rackUnits: 1,
      ports: [...many(4, "Mic/Line IN", "analog_audio", "in"), ...many(4, "Line OUT", "analog_audio", "out"),
        port("Dante", "dante", "bidirectional"), port("USB audio", "usb", "bidirectional"), LAN, RS232, POWER] },
    { key: "dsp_medium", name: "Conferencing DSP, 12x8 + Dante + USB", category: "dsp", price: 4500, rackUnits: 1,
      ports: [...many(12, "Mic/Line IN", "analog_audio", "in"), ...many(8, "Line OUT", "analog_audio", "out"),
        port("Dante", "dante", "bidirectional"), port("USB audio", "usb", "bidirectional"), LAN, RS232, POWER] },
    { key: "dsp_amp", name: "DSP with built-in 4-channel amplifier", category: "dsp", price: 3000, rackUnits: 1,
      ports: [...many(4, "Mic/Line IN", "analog_audio", "in"), ...many(4, "SPK OUT", "speaker", "out"),
        port("Dante", "dante", "bidirectional"), port("USB audio", "usb", "bidirectional"), LAN, POWER] },
    { key: "dsp_network", name: "Network DSP, Dante only", category: "dsp", price: 3500, rackUnits: 1,
      ports: [port("Dante", "dante", "bidirectional"), LAN, POWER] },
    { key: "audio_embedder", name: "HDMI audio de-embedder", category: "dsp", price: 400,
      ports: [port("HDMI IN", "hdmi", "in"), port("HDMI OUT", "hdmi", "out"), port("Audio OUT", "analog_audio", "out"), POWER] },
  ];
}

function switchingDefs(): DeviceDef[] {
  const matrix = (ins: number, outs: number, price: number, ru: number): DeviceDef => ({
    key: `matrix_${ins}x${outs}`,
    name: `${ins}x${outs} 4K HDMI matrix switcher`,
    category: "switcher",
    price,
    rackUnits: ru,
    ports: [...many(ins, "HDMI IN", "hdmi", "in"), ...many(outs, "HDMI OUT", "hdmi", "out"), LAN, RS232, POWER],
  });
  return [
    { key: "presentation_switcher_4x1", name: "4x1 presentation switcher, HDBaseT out", category: "switcher", price: 1500, rackUnits: 1,
      ports: [...many(3, "HDMI IN", "hdmi", "in"), port("USB-C IN", "usb", "in"), port("HDMI OUT", "hdmi", "out"),
        port("HDBT OUT", "hdbaset", "out"), port("Audio OUT", "analog_audio", "out"), LAN, RS232, POWER] },
    { key: "presentation_switcher_usb", name: "Presentation switcher with USB hub (BYOD)", category: "switcher", price: 2000, rackUnits: 1,
      ports: [...many(2, "HDMI IN", "hdmi", "in"), ...many(2, "USB-C IN", "usb", "in"), port("HDMI OUT", "hdmi", "out"),
        port("HDBT OUT", "hdbaset", "out"), ...many(2, "USB device", "usb", "bidirectional"), LAN, POWER] },
    matrix(4, 4, 2500, 1),
    matrix(8, 8, 5500, 2),
    matrix(16, 16, 11000, 3),
    { key: "hdmi_splitter_1x4", name: "1x4 HDMI distribution amplifier", category: "switcher", price: 400,
      ports: [port("HDMI IN", "hdmi", "in"), ...many(4, "HDMI OUT", "hdmi", "out"), POWER] },
    { key: "wireless_presentation", name: "Wireless presentation receiver", category: "switcher", price: 1500,
      ports: [port("HDMI OUT", "hdmi", "out"), port("HDMI IN", "hdmi", "in"), port("USB", "usb", "bidirectional"), LAN, POWER] },
    { key: "video_conference_codec", name: "Video conferencing room PC / codec", category: "switcher", price: 2500,
      ports: [...many(2, "HDMI OUT", "hdmi", "out"), port("HDMI IN", "hdmi", "in"), ...many(2, "USB", "usb", "bidirectional"), LAN, POWER] },
  ];
}

function extenderDefs(): DeviceDef[] {
  return [
    { key: "hdbaset_tx", name: "HDBaseT transmitter (HDMI, USB, RS-232, PoH)", category: "extender", price: 600,
      ports: [port("HDMI IN", "hdmi", "in"), port("HDBT OUT", "hdbaset", "out"), port("USB", "usb", "bidirectional"), RS232, IR] },
    { key: "hdbaset_rx", name: "HDBaseT receiver (HDMI, USB, RS-232, PoH)", category: "extender", price: 600,
      ports: [port("HDBT IN", "hdbaset", "in"), port("HDMI OUT", "hdmi", "out"), port("USB", "usb", "bidirectional"), RS232, IR] },
    { key: "hdmi_fiber_tx", name: "HDMI over fiber transmitter", category: "extender", price: 900,
      ports: [port("HDMI IN", "hdmi", "in"), port("Fiber OUT", "other", "out"), POWER] },
    { key: "hdmi_fiber_rx", name: "HDMI over fiber receiver", category: "extender", price: 900,
      ports: [port("Fiber IN", "other", "in"), port("HDMI OUT", "hdmi", "out"), POWER] },
    { key: "av_over_ip_encoder", name: "AV-over-IP encoder", category: "extender", price: 1200,
      ports: [port("HDMI IN", "hdmi", "in"), port("HDMI loop OUT", "hdmi", "out"), port("Network", "poe", "bidirectional"), RS232, IR] },
    { key: "av_over_ip_decoder", name: "AV-over-IP decoder", category: "extender", price: 1200,
      ports: [port("Network", "poe", "bidirectional"), port("HDMI OUT", "hdmi", "out"), RS232, IR] },
    { key: "usb_extender_pair", name: "USB 2.0 extender over Cat (pair)", category: "extender", price: 500,
      ports: [port("USB host", "usb", "in"), port("Cat link", "ethernet", "bidirectional"), ...many(4, "USB device", "usb", "out"), POWER] },
  ];
}

function networkDefs(): DeviceDef[] {
  const sw = (n: number, price: number): DeviceDef => ({
    key: `poe_switch_${n}`,
    name: `${n}-port PoE+ managed switch (AV-ready)`,
    category: "network",
    price,
    rackUnits: 1,
    ports: [...many(n, "Port", "poe", "bidirectional"), ...many(2, "SFP", "other", "bidirectional"), POWER],
  });
  return [
    sw(8, 700),
    sw(16, 1300),
    sw(24, 2000),
    sw(48, 3800),
    { key: "router_firewall", name: "Router / firewall", category: "network", price: 800, rackUnits: 1,
      ports: [port("WAN", "ethernet", "bidirectional"), ...many(4, "LAN", "ethernet", "bidirectional"), POWER] },
    { key: "wireless_ap", name: "Wi-Fi access point, PoE", category: "wireless_ap", price: 300, ports: [POE_IN] },
    { key: "wireless_ap_high_density", name: "Wi-Fi access point, high density, PoE++", category: "wireless_ap", price: 900, ports: [POE_IN] },
  ];
}

function controlDefs(): DeviceDef[] {
  return [
    { key: "control_processor", name: "Control processor", category: "control", price: 2000, rackUnits: 1,
      ports: [...many(2, "RS-232", "rs232", "bidirectional"), ...many(4, "IR", "ir", "out"), ...many(4, "Relay", "control", "out"),
        ...many(4, "I/O", "control", "bidirectional"), LAN, POWER] },
    { key: "touch_panel_7", name: '7" touch panel, PoE', category: "control", price: 1400, ports: [POE_IN] },
    { key: "touch_panel_10", name: '10" touch panel, PoE', category: "control", price: 2200, ports: [POE_IN] },
    { key: "keypad", name: "Wall keypad", category: "control", price: 400, ports: [POE_IN] },
    { key: "room_scheduler", name: "Room scheduling panel, PoE", category: "control", price: 900, ports: [POE_IN] },
    { key: "occupancy_sensor", name: "Occupancy sensor", category: "control", price: 200, ports: [port("Sensor OUT", "control", "out")] },
    { key: "lighting_interface", name: "Lighting / shade control interface", category: "control", price: 800,
      ports: [port("Control IN", "rs232", "in"), port("Lighting bus", "control", "out"), LAN] },
    { key: "pdu_switched", name: "Switched rack PDU, network", category: "control", price: 900, rackUnits: 1,
      ports: [port("Power IN", "power", "in"), ...many(8, "Outlet", "power", "out"), LAN] },
    { key: "pdu_basic", name: "Rack PDU, basic", category: "accessory", price: 200, rackUnits: 1,
      ports: [port("Power IN", "power", "in"), ...many(8, "Outlet", "power", "out")] },
    { key: "ups_1500", name: "UPS 1500 VA, rack-mount", category: "accessory", price: 900, rackUnits: 2,
      ports: [port("Power IN", "power", "in"), ...many(6, "Outlet", "power", "out"), LAN] },
  ];
}

function connectivityDefs(): DeviceDef[] {
  return [
    { key: "wall_plate_hdmi", name: "Wall plate, HDMI pass-through", category: "connectivity", price: 60,
      ports: [port("HDMI front", "hdmi", "in"), port("HDMI rear", "hdmi", "out")] },
    { key: "wall_plate_hdmi_usbc", name: "Wall plate, HDMI + USB-C + LAN", category: "connectivity", price: 180,
      ports: [port("HDMI front", "hdmi", "in"), port("USB-C front", "usb", "in"), port("HDMI rear", "hdmi", "out"),
        port("USB rear", "usb", "out"), port("LAN", "ethernet", "bidirectional")] },
    { key: "wall_plate_hdbaset", name: "Wall plate HDBaseT transmitter", category: "connectivity", price: 500,
      ports: [port("HDMI IN", "hdmi", "in"), port("USB-C IN", "usb", "in"), port("HDBT OUT", "hdbaset", "out")] },
    { key: "wall_plate_xlr", name: "Wall plate, 2x XLR mic", category: "connectivity", price: 90,
      ports: [...many(2, "XLR", "analog_audio", "in"), ...many(2, "XLR rear", "analog_audio", "out")] },
    { key: "wall_plate_lan", name: "Wall plate, 2x RJ45", category: "connectivity", price: 25,
      ports: [...many(2, "RJ45", "ethernet", "bidirectional")] },
    { key: "table_box", name: "Table connectivity box (power, HDMI, USB-C, LAN)", category: "connectivity", price: 450,
      ports: [port("HDMI", "hdmi", "in"), port("USB-C", "usb", "in"), port("LAN", "ethernet", "bidirectional"),
        port("HDMI rear", "hdmi", "out"), port("USB rear", "usb", "out"), port("Power IN", "power", "in")] },
    { key: "cable_cubby", name: "Table cable retractor cubby", category: "connectivity", price: 600,
      ports: [port("HDMI", "hdmi", "in"), port("USB-C", "usb", "in"), port("HDMI rear", "hdmi", "out"), port("USB rear", "usb", "out"), port("Power IN", "power", "in")] },
    { key: "floor_box_4", name: "Floor box, 4-compartment", category: "floor_box", price: 500,
      ports: [port("HDMI", "hdmi", "in"), port("HDMI rear", "hdmi", "out"), ...many(2, "RJ45", "ethernet", "bidirectional"),
        port("Power IN", "power", "in"), ...many(2, "Outlet", "power", "out")] },
    { key: "floor_box_8", name: "Floor box, 8-compartment", category: "floor_box", price: 900,
      ports: [...many(2, "HDMI", "hdmi", "in"), ...many(2, "HDMI rear", "hdmi", "out"), ...many(4, "RJ45", "ethernet", "bidirectional"),
        ...many(2, "XLR", "analog_audio", "in"), port("Power IN", "power", "in"), ...many(4, "Outlet", "power", "out")] },
    { key: "patch_panel_24", name: "24-port Cat6A patch panel", category: "connectivity", price: 200, rackUnits: 1,
      ports: many(24, "Port", "ethernet", "bidirectional") },
    { key: "audio_patch_panel", name: "16-channel XLR patch panel", category: "connectivity", price: 300, rackUnits: 1,
      ports: many(16, "XLR", "analog_audio", "bidirectional") },
  ];
}

function rackAndMountDefs(): DeviceDef[] {
  const rack = (u: number, kind: string, price: number): DeviceDef => ({
    key: `rack_${u}u_${kind}`,
    name: `${u}U ${kind === "wall" ? "wall-mount" : kind === "portable" ? "portable" : "floor-standing"} rack`,
    category: "rack",
    price,
    capacityU: u,
    ports: [],
  });
  return [
    rack(6, "wall", 400),
    rack(12, "wall", 700),
    rack(18, "portable", 900),
    rack(24, "floor", 1400),
    rack(42, "floor", 2200),
    { key: "rack_shelf", name: "Rack shelf, 1U", category: "accessory", price: 60, rackUnits: 1, ports: [] },
    { key: "rack_blank_1u", name: "Rack blank panel, 1U", category: "accessory", price: 15, rackUnits: 1, ports: [] },
    { key: "rack_fan", name: "Rack fan panel, 1U", category: "accessory", price: 250, rackUnits: 1, ports: [POWER] },
    { key: "rack_drawer_2u", name: "Rack drawer, 2U", category: "accessory", price: 180, rackUnits: 2, ports: [] },
    { key: "mount_display_fixed", name: "Fixed display wall mount", category: "mount", price: 150, ports: [] },
    { key: "mount_display_tilt", name: "Tilting display wall mount", category: "mount", price: 220, ports: [] },
    { key: "mount_display_articulating", name: "Articulating display arm", category: "mount", price: 450, ports: [] },
    { key: "mount_display_floor", name: "Mobile display cart / floor stand", category: "mount", price: 900, ports: [] },
    { key: "mount_projector", name: "Projector ceiling mount", category: "mount", price: 250, ports: [] },
    { key: "mount_camera", name: "Camera wall shelf mount", category: "mount", price: 80, ports: [] },
    { key: "power_outlet_duplex", name: "Duplex power outlet", category: "accessory", price: 30, ports: [port("Power IN", "power", "in"), ...many(2, "Outlet", "power", "out")] },
    { key: "power_outlet_quad", name: "Quad power outlet", category: "accessory", price: 50, ports: [port("Power IN", "power", "in"), ...many(4, "Outlet", "power", "out")] },
  ];
}

export const DEVICE_DEFS: DeviceDef[] = [
  ...displays(),
  ...projectionDefs(),
  ...cameraDefs(),
  ...micDefs(),
  ...speakerDefs(),
  ...dspDefs(),
  ...switchingDefs(),
  ...extenderDefs(),
  ...networkDefs(),
  ...controlDefs(),
  ...connectivityDefs(),
  ...rackAndMountDefs(),
];

// ------------------------------------------------------------------- cables

export interface CableDef {
  key: string;
  name: string;
  signal: SignalType;
  /** Pre-terminated lengths in meters with the budget price (whole USD) of each. */
  lengths?: [number, number][];
  /** Bulk cable sold by the meter, budget price per meter in cents. */
  perMeterCents?: number;
}

export const CABLE_DEFS: CableDef[] = [
  // Pre-terminated, priced each.
  { key: "hdmi", name: "HDMI 2.0 cable (18 Gbps)", signal: "hdmi", lengths: [[1, 15], [2, 20], [3, 25], [5, 40], [10, 90]] },
  { key: "hdmi_aoc", name: "HDMI 2.1 active optical cable", signal: "hdmi", lengths: [[10, 150], [15, 190], [20, 230], [30, 320], [50, 480]] },
  { key: "usbc_video", name: "USB-C to USB-C cable (video + data)", signal: "usb", lengths: [[1, 30], [2, 40], [3, 60]] },
  { key: "usbc_hdmi", name: "USB-C to HDMI adapter cable", signal: "hdmi", lengths: [[2, 35], [3, 45]] },
  { key: "usb_a_b", name: "USB-A to USB-B cable", signal: "usb", lengths: [[1, 8], [2, 10], [3, 12], [5, 20]] },
  { key: "usb_active", name: "USB 3 active extension cable", signal: "usb", lengths: [[10, 90], [15, 120]] },
  { key: "displayport", name: "DisplayPort 1.4 cable", signal: "displayport", lengths: [[1, 15], [2, 20], [3, 25], [5, 45]] },
  { key: "sdi_12g", name: "12G-SDI BNC cable", signal: "sdi", lengths: [[1, 25], [3, 35], [5, 45], [10, 70], [30, 150]] },
  { key: "cat6_patch", name: "Cat6 patch cord", signal: "ethernet", lengths: [[0.5, 4], [1, 5], [2, 6], [3, 8], [5, 10]] },
  { key: "cat6a_patch", name: "Cat6A shielded patch cord", signal: "ethernet", lengths: [[0.5, 6], [1, 7], [2, 9], [3, 11], [5, 15]] },
  { key: "xlr", name: "XLR microphone cable", signal: "analog_audio", lengths: [[1, 15], [3, 20], [5, 25], [10, 35], [20, 55]] },
  { key: "trs_xlr", name: "TRS to XLR balanced cable", signal: "analog_audio", lengths: [[1, 15], [3, 20], [5, 25]] },
  { key: "rca_stereo", name: "Stereo RCA cable", signal: "analog_audio", lengths: [[1, 8], [2, 10], [5, 15]] },
  { key: "phoenix_audio_jumper", name: "Phoenix to XLR audio jumper", signal: "analog_audio", lengths: [[0.5, 15], [1, 18], [2, 22]] },
  { key: "rs232_db9", name: "RS-232 DB9 serial cable", signal: "rs232", lengths: [[1, 8], [2, 10], [5, 15]] },
  { key: "ir_emitter", name: "IR emitter cable", signal: "ir", lengths: [[3, 12]] },
  { key: "fiber_om3_lc", name: "Fiber patch cord, OM3 multimode LC-LC", signal: "other", lengths: [[1, 12], [3, 15], [5, 18], [10, 25], [30, 45]] },
  { key: "fiber_os2_lc", name: "Fiber patch cord, OS2 single-mode LC-LC", signal: "other", lengths: [[1, 12], [3, 15], [5, 18], [10, 25], [30, 45]] },
  { key: "power_iec", name: "IEC C13 power cord", signal: "power", lengths: [[1, 6], [2, 8], [3, 10]] },
  { key: "power_c14_c13", name: "IEC C14 to C13 rack jumper", signal: "power", lengths: [[0.5, 5], [1, 6], [2, 8]] },
  // Bulk, priced per meter.
  { key: "bulk_cat6", name: "Cat6 U/UTP bulk cable, plenum", signal: "ethernet", perMeterCents: 90 },
  { key: "bulk_cat6a", name: "Cat6A F/UTP bulk cable, plenum (HDBaseT)", signal: "hdbaset", perMeterCents: 180 },
  { key: "bulk_cat6a_poe", name: "Cat6A bulk cable for PoE / Dante", signal: "poe", perMeterCents: 180 },
  { key: "bulk_speaker_16awg", name: "Speaker cable 16 AWG 2-core, plenum", signal: "speaker", perMeterCents: 120 },
  { key: "bulk_speaker_14awg", name: "Speaker cable 14 AWG 2-core, plenum", signal: "speaker", perMeterCents: 170 },
  { key: "bulk_speaker_12awg", name: "Speaker cable 12 AWG 2-core, plenum", signal: "speaker", perMeterCents: 260 },
  { key: "bulk_mic_22awg", name: "Shielded twisted pair audio cable 22 AWG", signal: "analog_audio", perMeterCents: 80 },
  { key: "bulk_multicore_audio", name: "8-pair audio multicore cable", signal: "analog_audio", perMeterCents: 700 },
  { key: "bulk_control_22_4", name: "Control cable 22 AWG 4-core shielded", signal: "control", perMeterCents: 80 },
  { key: "bulk_rs232", name: "Serial / RS-232 cable 3-core shielded", signal: "rs232", perMeterCents: 90 },
  { key: "bulk_coax_rg6", name: "RG6 coax (SDI / RF)", signal: "sdi", perMeterCents: 100 },
  { key: "bulk_fiber_om3_12", name: "Fiber trunk, OM3 12-core", signal: "other", perMeterCents: 450 },
  { key: "bulk_fiber_os2_12", name: "Fiber trunk, OS2 12-core", signal: "other", perMeterCents: 350 },
  { key: "bulk_fire_2c", name: "Fire alarm cable 2-core, fire-rated (FPLR / FP200)", signal: "control", perMeterCents: 150 },
  { key: "bulk_power_3c", name: "Power cable 3-core 2.5 mm² / 14 AWG", signal: "power", perMeterCents: 250 },
];

function fmtLength(m: number): string {
  return Number.isInteger(m) ? `${m}` : `${m}`.replace(".", "_");
}

function cables(c: CableDef): ProductInput[] {
  const base = `CBL-${c.key.toUpperCase().replace(/_/g, "-")}`;
  const common = { brand: GENERIC_BRAND, category: "cable" as const, cableSignal: c.signal };
  if (c.perMeterCents !== undefined) {
    return [{
      ...common, id: `gen_cbl_${c.key}`, sku: `GEN-${base}`, model: base, name: c.name, priceUnit: "meter",
      description: "Generic bulk cable. Budget price per meter, not a quote.",
      unitPrice: { amount: c.perMeterCents, currency: "USD" },
    }];
  }
  return (c.lengths ?? []).map(([m, price]) => ({
    ...common,
    id: `gen_cbl_${c.key}_${fmtLength(m)}m`,
    sku: `GEN-${base}-${fmtLength(m).replace("_", ".")}M`,
    model: `${base}-${fmtLength(m).replace("_", ".")}M`,
    name: `${c.name}, ${m} m`,
    description: "Generic pre-terminated cable. Budget price, not a quote.",
    unitPrice: { amount: price * 100, currency: "USD" },
  }));
}

export const GENERIC_PRODUCTS: Product[] = [...DEVICE_DEFS.map(device), ...CABLE_DEFS.flatMap(cables)].map((p) => Product.parse(p));

/**
 * Everything the app ships with: the demo's branded samples, the generic
 * library and the starter library of real products from leading brands.
 */
export function builtInCatalog(): Product[] {
  // Demo designs point at the sample ids, so a sample wins over a library entry with the same SKU.
  const sampleSkus = new Set(SAMPLE_PRODUCTS.map((p) => p.sku));
  return [...SAMPLE_PRODUCTS, ...GENERIC_PRODUCTS, ...LIBRARY_PRODUCTS.filter((p) => !sampleSkus.has(p.sku))];
}
