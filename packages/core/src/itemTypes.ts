import { CABLE_DEFS, DEVICE_DEFS, IR, LAN, POE_IN, POWER, RS232, many, port, type DeviceDef } from "./generic";
import { Product, type ProductCategory } from "./model";

/**
 * Built-in item types: brand-neutral kinds of AV equipment, each with the
 * ports a typical unit has. Rigg keeps no catalog of real products; a team
 * starts a device from one of these (or from its own library) and types in
 * the brand, model and price it settles on.
 *
 * Item types carry no price. Ids are `type_<key>`; picking one copies it into
 * the design under a new id, so a team's edits never touch the type itself.
 */

type TypeDef = Omit<DeviceDef, "price"> & { price?: number };

const MIC = (n: number) => many(n, "MIC IN", "analog_audio", "in");
const LINE_OUT = (n: number) => many(n, "LINE OUT", "analog_audio", "out");
const DANTE = port("Dante", "dante", "bidirectional");
const USB = port("USB", "usb", "bidirectional");
const HDMI_IN = (n: number) => many(n, "HDMI IN", "hdmi", "in");
const HDMI_OUT = (n: number) => many(n, "HDMI OUT", "hdmi", "out");

/** Kinds the generic catalog never had, so the list covers a whole AV install. */
const EXTRA_DEFS: TypeDef[] = [
  // Displays and video sources
  { key: "display_32", name: '32" display / confidence monitor', category: "display", ports: [...HDMI_IN(2), LAN, POWER] },
  { key: "display_110", name: '110" display', category: "display", ports: [...HDMI_IN(4), LAN, RS232, POWER] },
  { key: "led_wall_cabinet", name: "LED video wall cabinet", category: "display", ports: [port("Data IN", "ethernet", "in"), port("Data OUT", "ethernet", "out"), POWER] },
  { key: "digital_signage_player", name: "Digital signage player", category: "switcher", ports: [...HDMI_OUT(1), LAN, POWER] },
  { key: "media_player", name: "Media player", category: "switcher", ports: [...HDMI_OUT(1), ...LINE_OUT(1), LAN, POWER] },
  { key: "bluray_player", name: "Blu-ray player", category: "switcher", rackUnits: 2, ports: [...HDMI_OUT(1), LAN, IR, POWER] },
  { key: "iptv_receiver", name: "IPTV / set-top box receiver", category: "switcher", ports: [...HDMI_OUT(1), LAN, port("IR IN", "ir", "in"), POWER] },
  { key: "room_pc", name: "Room PC / mini PC", category: "switcher", ports: [...HDMI_OUT(2), ...many(4, "USB", "usb", "bidirectional"), LAN, POWER] },
  { key: "laptop_input", name: "Laptop (guest source)", category: "accessory", ports: [port("HDMI OUT", "hdmi", "out"), port("USB-C", "usb", "bidirectional")] },
  // Video processing
  { key: "matrix_switcher_8x8", name: "8x8 HDMI matrix switcher", category: "switcher", rackUnits: 2, ports: [...HDMI_IN(8), ...HDMI_OUT(8), LAN, RS232, POWER] },
  { key: "matrix_switcher_hdbt_8x8", name: "8x8 HDBaseT matrix switcher", category: "switcher", rackUnits: 2, ports: [...many(8, "HDBT IN", "hdbaset", "in"), ...many(8, "HDBT OUT", "hdbaset", "out"), LAN, RS232, POWER] },
  { key: "scaler", name: "Video scaler", category: "switcher", rackUnits: 1, ports: [...HDMI_IN(2), port("DP IN", "displayport", "in"), ...HDMI_OUT(1), LAN, RS232, POWER] },
  { key: "multiviewer", name: "Multiviewer (4 in)", category: "switcher", rackUnits: 1, ports: [...HDMI_IN(4), ...HDMI_OUT(1), LAN, POWER] },
  { key: "video_mixer", name: "Live video switcher / production mixer", category: "switcher", ports: [...HDMI_IN(4), ...many(4, "SDI IN", "sdi", "in"), port("PGM OUT", "hdmi", "out"), port("USB OUT", "usb", "out"), LAN, POWER] },
  { key: "streaming_encoder", name: "Streaming / recording encoder", category: "switcher", rackUnits: 1, ports: [...HDMI_IN(2), port("SDI IN", "sdi", "in"), port("Audio IN", "analog_audio", "in"), LAN, POWER] },
  { key: "usb_capture", name: "HDMI to USB capture device", category: "extender", ports: [...HDMI_IN(1), port("USB OUT", "usb", "out")] },
  { key: "sdi_hdmi_converter", name: "SDI to HDMI converter", category: "extender", ports: [port("SDI IN", "sdi", "in"), port("HDMI OUT", "hdmi", "out"), POWER] },
  { key: "kvm_extender", name: "KVM extender (pair)", category: "extender", ports: [...HDMI_IN(1), ...HDMI_OUT(1), port("USB Host", "usb", "in"), port("USB Device", "usb", "out"), port("Link", "hdbaset", "bidirectional"), POWER] },
  { key: "usb_hub", name: "USB hub", category: "connectivity", ports: [port("USB Host", "usb", "in"), ...many(4, "USB", "usb", "out")] },
  { key: "conferencing_touch_controller", name: "Video conferencing touch controller", category: "control", ports: [POE_IN] },
  // Audio
  { key: "audio_mixer_analog", name: "Analog audio mixer", category: "dsp", ports: [...MIC(8), port("Main L", "analog_audio", "out"), port("Main R", "analog_audio", "out"), ...many(2, "AUX OUT", "analog_audio", "out"), POWER] },
  { key: "audio_console_digital", name: "Digital audio console", category: "dsp", ports: [...MIC(16), ...LINE_OUT(8), DANTE, LAN, POWER] },
  { key: "dante_stagebox", name: "Dante stage box (16x8)", category: "dsp", rackUnits: 2, ports: [...MIC(16), ...LINE_OUT(8), DANTE, POWER] },
  { key: "dante_interface_2x2", name: "Dante interface, 2 in / 2 out", category: "dsp", ports: [...many(2, "Audio IN", "analog_audio", "in"), ...LINE_OUT(2), POE_IN, DANTE] },
  { key: "dante_usb_interface", name: "Dante to USB interface", category: "dsp", ports: [USB, POE_IN, DANTE] },
  { key: "mic_preamp", name: "Microphone preamp (2 channel)", category: "dsp", ports: [...MIC(2), ...LINE_OUT(2), POWER] },
  { key: "di_box", name: "DI box", category: "accessory", ports: [port("Instrument IN", "analog_audio", "in"), port("Mic OUT", "analog_audio", "out")] },
  { key: "wireless_mic_receiver_4ch", name: "Wireless mic receiver, 4 channel", category: "microphone", rackUnits: 1, ports: [...LINE_OUT(4), DANTE, LAN, ...many(2, "Antenna", "other", "in"), POWER] },
  { key: "antenna_distribution", name: "Wireless antenna distribution", category: "microphone", rackUnits: 1, ports: [...many(2, "Antenna IN", "other", "in"), ...many(8, "Antenna OUT", "other", "out"), POWER] },
  { key: "paging_station", name: "Paging microphone station", category: "microphone", ports: [POE_IN, DANTE] },
  { key: "usb_speakerphone", name: "USB speakerphone", category: "microphone", ports: [port("USB", "usb", "bidirectional")] },
  { key: "line_array", name: "Line array speaker", category: "speaker", ports: [port("Speaker IN", "speaker", "in")] },
  { key: "column_speaker", name: "Column speaker", category: "speaker", ports: [port("Speaker IN", "speaker", "in")] },
  { key: "powered_speaker", name: "Powered speaker", category: "speaker", ports: [port("Line IN", "analog_audio", "in"), POWER] },
  { key: "stage_monitor", name: "Stage monitor wedge", category: "speaker", ports: [port("Speaker IN", "speaker", "in")] },
  { key: "horn_speaker", name: "Outdoor / horn speaker, 70/100 V", category: "speaker", ports: [port("Speaker IN", "speaker", "in"), port("Speaker THRU", "speaker", "out")] },
  { key: "amplifier_8ch", name: "8-channel power amplifier", category: "speaker", rackUnits: 2, ports: [...many(8, "Audio IN", "analog_audio", "in"), ...many(8, "Speaker OUT", "speaker", "out"), DANTE, LAN, POWER] },
  { key: "assistive_listening", name: "Assistive listening transmitter", category: "accessory", ports: [port("Audio IN", "analog_audio", "in"), port("Antenna", "other", "out"), POWER] },
  { key: "induction_loop_driver", name: "Hearing loop driver", category: "accessory", rackUnits: 1, ports: [...many(2, "Audio IN", "analog_audio", "in"), port("Loop OUT", "other", "out"), POWER] },
  { key: "interpretation_system", name: "Interpretation / language distribution system", category: "dsp", rackUnits: 1, ports: [...many(4, "Audio IN", "analog_audio", "in"), DANTE, LAN, POWER] },
  { key: "intercom_base", name: "Intercom base station", category: "accessory", rackUnits: 1, ports: [...many(2, "Party line", "analog_audio", "bidirectional"), DANTE, LAN, POWER] },
  { key: "bluetooth_audio_receiver", name: "Bluetooth audio receiver", category: "accessory", ports: [...LINE_OUT(2), POWER] },
  // Network and control
  { key: "poe_switch_8", name: "8-port PoE network switch", category: "network", ports: [...many(8, "PoE", "poe", "out"), port("Uplink", "ethernet", "bidirectional"), POWER] },
  { key: "poe_switch_24", name: "24-port PoE network switch", category: "network", rackUnits: 1, ports: [...many(24, "PoE", "poe", "out"), ...many(2, "SFP", "other", "bidirectional"), POWER] },
  { key: "poe_switch_48", name: "48-port PoE network switch", category: "network", rackUnits: 1, ports: [...many(48, "PoE", "poe", "out"), ...many(4, "SFP", "other", "bidirectional"), POWER] },
  { key: "poe_injector", name: "PoE injector", category: "network", ports: [port("Data IN", "ethernet", "in"), port("PoE OUT", "poe", "out"), POWER] },
  { key: "media_converter", name: "Fiber media converter", category: "network", ports: [port("SFP", "other", "bidirectional"), LAN, POWER] },
  { key: "io_relay_module", name: "Control I/O and relay module", category: "control", ports: [...many(4, "Relay", "control", "out"), ...many(4, "I/O", "control", "bidirectional"), LAN, POWER] },
  { key: "ir_emitter", name: "IR emitter", category: "control", ports: [port("IR IN", "ir", "in")] },
  { key: "touch_panel_table", name: "Tabletop touch panel", category: "control", ports: [POE_IN] },
  { key: "button_panel_usb", name: "One-touch join / button panel", category: "control", ports: [port("USB", "usb", "bidirectional")] },
  { key: "shade_motor", name: "Motorized shade / blind", category: "control", ports: [port("Control IN", "control", "in"), POWER] },
  { key: "lighting_dimmer", name: "Lighting dimmer / DALI controller", category: "control", rackUnits: 1, ports: [port("DMX IN", "control", "in"), port("DALI", "control", "out"), LAN, POWER] },
  { key: "camera_tracking", name: "Camera tracking controller", category: "camera", ports: [LAN, POE_IN, RS232] },
  { key: "power_sequencer", name: "Power sequencer", category: "accessory", rackUnits: 1, ports: [port("Power IN", "power", "in"), ...many(8, "Power OUT", "power", "out"), RS232] },
  { key: "video_wall_processor", name: "Video wall processor (2x2)", category: "switcher", rackUnits: 1, ports: [...HDMI_IN(4), ...HDMI_OUT(4), LAN, RS232, POWER] },
  { key: "av_receiver", name: "AV receiver, 7.2 channel", category: "dsp", rackUnits: 4,
    ports: [...HDMI_IN(4), port("HDMI OUT (eARC)", "hdmi", "out"), ...["Front L", "Front R", "Center", "Surround L", "Surround R", "Height L", "Height R"].map((n) => port(n, "speaker", "out")),
      port("Sub OUT", "analog_audio", "out"), port("Zone 2 L", "analog_audio", "out"), port("Zone 2 R", "analog_audio", "out"), LAN, RS232, POWER] },
  { key: "sound_masking_controller", name: "Sound masking controller", category: "dsp", rackUnits: 1, ports: [...many(2, "Audio IN", "analog_audio", "in"), ...many(2, "Zone OUT", "speaker", "out"), LAN, POWER] },
  { key: "sound_masking_emitter", name: "Sound masking emitter", category: "speaker", ports: [port("SPK IN", "speaker", "in"), port("SPK THRU", "speaker", "out")] },
  // Security: video surveillance and access control
  { key: "nvr_16_poe", name: "Network video recorder, 16 channel with PoE", category: "network", rackUnits: 2, ports: [...many(16, "PoE", "poe", "out"), LAN, ...HDMI_OUT(1), POWER] },
  { key: "ip_camera_dome", name: "IP dome camera, PoE", category: "camera", ports: [POE_IN] },
  { key: "ip_camera_bullet", name: "IP bullet camera, outdoor, PoE", category: "camera", ports: [POE_IN] },
  { key: "ip_camera_ptz_outdoor", name: "IP PTZ camera, outdoor, PoE++", category: "camera", ports: [POE_IN] },
  { key: "access_controller_2door", name: "Access control panel, 2 doors", category: "control", rackUnits: 1,
    ports: [...many(2, "Reader", "control", "out"), ...many(2, "Lock", "control", "out"), ...many(2, "Door contact", "control", "in"), ...many(2, "Exit button", "control", "in"), LAN, POWER] },
  { key: "card_reader", name: "Card reader (OSDP)", category: "control", ports: [port("Reader bus", "control", "in")] },
  { key: "door_lock", name: "Electric lock / strike", category: "accessory", ports: [port("Lock IN", "control", "in")] },
  { key: "door_contact", name: "Door contact", category: "control", ports: [port("Contact OUT", "control", "out")] },
  { key: "request_to_exit", name: "Request-to-exit button", category: "control", ports: [port("Contact OUT", "control", "out")] },
  { key: "video_door_station", name: "IP video door station, PoE", category: "control", ports: [POE_IN] },
  // Fire alarm and life safety
  { key: "fire_alarm_panel", name: "Fire alarm control panel, 2 loop", category: "control",
    ports: [port("Loop 1 OUT", "control", "out"), port("Loop 1 IN", "control", "in"), port("Loop 2 OUT", "control", "out"), port("Loop 2 IN", "control", "in"),
      ...many(2, "Sounder circuit", "control", "out"), ...many(2, "Relay OUT", "control", "out"), port("Panel network", "control", "bidirectional"), LAN, POWER] },
  { key: "fire_repeater_panel", name: "Fire alarm repeater panel", category: "control", ports: [port("Panel network", "control", "bidirectional")] },
  { key: "smoke_detector", name: "Smoke detector, addressable", category: "accessory", ports: [port("Loop IN", "control", "in"), port("Loop OUT", "control", "out")] },
  { key: "heat_detector", name: "Heat detector, addressable", category: "accessory", ports: [port("Loop IN", "control", "in"), port("Loop OUT", "control", "out")] },
  { key: "manual_call_point", name: "Manual call point / pull station", category: "accessory", ports: [port("Loop IN", "control", "in"), port("Loop OUT", "control", "out")] },
  { key: "sounder_strobe", name: "Sounder strobe", category: "accessory", ports: [port("Sounder IN", "control", "in"), port("Sounder OUT", "control", "out")] },
  { key: "door_holder", name: "Magnetic door holder", category: "accessory", ports: [port("Release IN", "control", "in")] },
  // IT
  { key: "isp_ont", name: "Fiber ONT / ISP modem", category: "network", ports: [port("Fiber IN", "other", "in"), LAN, POWER] },
  { key: "server_1u", name: "Rack server, 1U", category: "network", rackUnits: 1, ports: [...many(2, "LAN", "ethernet", "bidirectional"), POWER] },
  { key: "patch_panel_12_pass", name: "12-port patch panel, front and rear (PoE pass-through)", category: "connectivity", rackUnits: 1,
    ports: [...many(12, "Front", "poe", "bidirectional"), ...many(12, "Rear", "poe", "bidirectional")] },
  // Displays, control rooms and studios
  { key: "display_outdoor", name: "Outdoor display, weatherproof", category: "display", ports: [...HDMI_IN(3), LAN, POWER] },
  { key: "teleprompter", name: "Teleprompter", category: "display", ports: [...HDMI_IN(1), POWER] },
  { key: "kvm_ip_tx", name: "KVM over IP transmitter", category: "extender", ports: [...HDMI_IN(1), USB, LAN, POWER] },
  { key: "kvm_ip_rx", name: "KVM over IP receiver", category: "extender", ports: [...HDMI_OUT(2), USB, LAN, POWER] },
  { key: "medical_source", name: "Medical imaging source (endoscope, vitals)", category: "switcher", ports: [...HDMI_OUT(1), port("SDI OUT", "sdi", "out"), POWER] },
  { key: "headphone_amplifier", name: "Headphone amplifier, 4 outputs", category: "dsp", ports: [...many(2, "LINE IN", "analog_audio", "in"), ...many(4, "Phones OUT", "analog_audio", "out"), POWER] },
  { key: "headphones", name: "Headphones / headset", category: "accessory", ports: [port("Phones IN", "analog_audio", "in")] },
  { key: "dj_mixer", name: "DJ mixer", category: "dsp", ports: [port("Main L", "analog_audio", "out"), port("Main R", "analog_audio", "out"), port("Booth OUT", "analog_audio", "out"), POWER] },
  { key: "iem_transmitter", name: "In-ear monitor transmitter", category: "accessory", rackUnits: 1, ports: [...many(2, "LINE IN", "analog_audio", "in"), POWER] },
  { key: "intercom_beltpack", name: "Intercom beltpack and headset", category: "accessory", ports: [port("Party line IN", "analog_audio", "in"), port("Party line THRU", "analog_audio", "out")] },
  { key: "conference_central_unit", name: "Discussion system central unit", category: "dsp", rackUnits: 1, ports: [...many(2, "Mic bus", "ethernet", "out"), ...LINE_OUT(2), DANTE, LAN, POWER] },
  { key: "delegate_unit", name: "Delegate / discussion microphone unit", category: "microphone", ports: [port("Bus IN", "ethernet", "in"), port("Bus OUT", "ethernet", "out")] },
  { key: "interpreter_console", name: "Interpreter console", category: "dsp", ports: [POE_IN, DANTE, port("Headset", "analog_audio", "bidirectional")] },
  { key: "language_transmitter", name: "Language distribution transmitter", category: "accessory", rackUnits: 1, ports: [DANTE, ...many(2, "Radiator OUT", "other", "out"), LAN, POWER] },
  { key: "ir_radiator", name: "Infrared radiator", category: "accessory", ports: [port("RF IN", "other", "in"), port("RF THRU", "other", "out"), POWER] },
  // Amplifiers and speakers for homes and outdoors
  { key: "multiroom_amplifier_8", name: "8-zone streaming amplifier", category: "speaker", rackUnits: 2, ports: [...many(4, "LINE IN", "analog_audio", "in"), ...many(16, "Speaker OUT", "speaker", "out"), LAN, POWER] },
  { key: "surround_processor", name: "Surround processor, 16 channel", category: "dsp", rackUnits: 2, ports: [...HDMI_IN(5), ...HDMI_OUT(2), ...LINE_OUT(16), LAN, RS232, POWER] },
  { key: "landscape_speaker", name: "Landscape speaker, 70/100 V", category: "speaker", ports: [port("SPK IN", "speaker", "in"), port("SPK THRU", "speaker", "out")] },
  { key: "landscape_subwoofer", name: "In-ground subwoofer, 70/100 V", category: "speaker", ports: [port("SPK IN", "speaker", "in"), port("SPK THRU", "speaker", "out")] },
  // Lighting and shades
  { key: "lighting_console", name: "Lighting console, DMX", category: "control", ports: [...many(2, "DMX OUT", "control", "out"), LAN, POWER] },
  { key: "studio_light", name: "LED studio / stage light, DMX", category: "accessory", ports: [port("DMX IN", "control", "in"), port("DMX THRU", "control", "out"), POWER] },
  { key: "lighting_circuit", name: "Lighting circuit, dimmed (DALI)", category: "accessory", ports: [port("DALI IN", "control", "in"), port("DALI THRU", "control", "out")] },
  { key: "shade_controller", name: "Shade controller, 8 shades", category: "control", rackUnits: 1, ports: [...many(8, "Shade OUT", "control", "out"), LAN, POWER] },
  // Schools, stations and emergency calls
  { key: "ip_speaker_talkback", name: "IP speaker with talkback, PoE", category: "speaker", ports: [POE_IN, port("Call IN", "control", "in")] },
  { key: "call_button", name: "Call-in button", category: "control", ports: [port("Contact OUT", "control", "out")] },
  { key: "ip_clock", name: "Network clock, PoE", category: "display", ports: [POE_IN] },
  { key: "call_point", name: "Emergency call point / help phone, PoE", category: "control", ports: [POE_IN] },
  { key: "call_master_station", name: "Call master station, PoE", category: "control", ports: [POE_IN] },
  // Hospitality
  { key: "satellite_dish", name: "Satellite dish / TV antenna", category: "accessory", ports: [...many(2, "RF OUT", "other", "out")] },
  { key: "iptv_headend", name: "IPTV headend", category: "switcher", rackUnits: 1, ports: [...many(2, "RF IN", "other", "in"), ...HDMI_IN(2), LAN, POWER] },
  { key: "headset_base", name: "Wireless headset base station", category: "accessory", ports: [port("Audio", "analog_audio", "bidirectional"), port("Vehicle IN", "control", "in"), LAN, POWER] },
  { key: "drive_thru_post", name: "Drive-thru order post (mic and speaker)", category: "microphone", ports: [port("Audio", "analog_audio", "bidirectional")] },
  // Intrusion and vehicle access
  { key: "intrusion_panel", name: "Intrusion alarm panel, 16 zone", category: "control", ports: [...many(16, "Zone", "control", "in"), port("Keypad bus", "control", "out"), ...many(2, "Siren OUT", "control", "out"), LAN, POWER] },
  { key: "alarm_keypad", name: "Alarm keypad", category: "control", ports: [port("Bus IN", "control", "in"), port("Bus OUT", "control", "out")] },
  { key: "motion_detector", name: "Motion detector", category: "control", ports: [port("Contact OUT", "control", "out")] },
  { key: "glass_break_detector", name: "Glass break detector", category: "control", ports: [port("Contact OUT", "control", "out")] },
  { key: "alarm_siren", name: "Alarm siren / strobe", category: "accessory", ports: [port("Siren IN", "control", "in")] },
  { key: "barrier_gate", name: "Barrier gate operator", category: "accessory", ports: [port("Open IN", "control", "in"), POWER] },
  { key: "vehicle_loop", name: "Vehicle loop detector", category: "control", ports: [port("Contact OUT", "control", "out")] },
  { key: "lpr_camera", name: "License plate camera, PoE", category: "camera", ports: [POE_IN] },
  // Furniture, mounts and physical
  { key: "lectern", name: "Lectern / podium", category: "accessory", ports: [] },
  { key: "av_credenza", name: "AV credenza / cabinet", category: "accessory", ports: [] },
  { key: "mount_speaker", name: "Speaker mount / bracket", category: "mount", ports: [] },
  { key: "mount_ceiling_tile", name: "Ceiling tile bridge / mounting plate", category: "mount", ports: [] },
  { key: "mount_tv_ceiling", name: "Display ceiling mount", category: "mount", ports: [] },
  { key: "mount_video_wall", name: "Video wall mount", category: "mount", ports: [] },
  { key: "backbox", name: "Recessed wall backbox", category: "mount", ports: [] },
];

function typeProduct(d: TypeDef): Product {
  return Product.parse({
    id: `type_${d.key}`,
    sku: "",
    brand: "",
    model: "",
    name: d.name,
    category: d.category,
    description: d.description,
    unitPrice: { amount: 0, currency: "USD" },
    ports: d.ports,
    rackUnits: d.rackUnits,
    capacityU: d.capacityU,
  });
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Every built-in device type, grouped by category in catalog order. */
export const ITEM_TYPES: Product[] = (() => {
  const seen = new Set<string>();
  const order = Product.shape.category.options as readonly ProductCategory[];
  return [...DEVICE_DEFS, ...EXTRA_DEFS]
    .filter((d) => !seen.has(d.key) && seen.add(d.key))
    .map((d) => typeProduct({ ...d, name: capitalize(d.name) }))
    .sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || a.name.localeCompare(b.name));
})();

/** Built-in cable types: one per kind of cable, sold by the metre or each (length set on the connection). */
export const CABLE_TYPES: Product[] = CABLE_DEFS.map((c) =>
  Product.parse({
    id: `type_cbl_${c.key}`,
    name: c.name,
    category: "cable",
    priceUnit: c.perMeterCents !== undefined ? "meter" : "each",
    cableSignal: c.signal,
    ports: [],
  }),
);

/** True for an id of a built-in item or cable type. */
export const isItemType = (id: string) => id.startsWith("type_");

/** A fresh product for a design, started from an item type or a library item: same facts, its own id, so later edits stay local. */
export function copyProduct(source: Product, id: string): Product {
  return Product.parse({ ...structuredClone(source), id });
}
