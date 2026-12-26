import type { BaseSpecs } from "./baseCatalog";
import { DANTE_POE, LAN, POE_LAN, POWER, RS232, port, ports, type LibraryEntry } from "./library/define";

/**
 * Base catalog products of brands the starter library (library/) never had,
 * so there is no price to leave out. The same rules hold: facts from the
 * maker's own pages only, `checked` is the day the page was read (the copy's
 * own date where an older copy was read), and `note` says why a figure is blank.
 */
export type BaseEntry = Omit<BaseSpecs, "of" | "morePorts"> & Pick<LibraryEntry, "name" | "category" | "ports" | "source" | "capacityU"> & { model: string };

const NO_MAX = "Maker gives no maximum power draw";
const NO_AXES = "Maker's page doesn't say which measure is width, depth or height";
const NO_WEIGHT = "Weight isn't stated";

const audio = (name: string, direction: "in" | "out") => port(name, "analog_audio", direction);
const usb = (name: string) => port(name, "usb", "bidirectional");
const brand = (name: string, rows: Omit<BaseEntry, "brand">[]): BaseEntry[] => rows.map((r) => ({ brand: name, ...r }));

export const BASE_ENTRIES: readonly BaseEntry[] = [
  ...brand("Allen & Heath", [
    {
      model: "AHM-16", name: "Audio matrix processor, 8 x 8 analog", category: "dsp", checked: "2026-12-24",
      source: "https://www.allen-heath.com/content/uploads/2023/06/AHM-16-Tech-Datasheet.pdf",
      ports: [...ports(8, "Mic/Line IN", "analog_audio", "in"), ...ports(8, "Line OUT", "analog_audio", "out"), LAN, ...ports(2, "GPI", "control", "in"), ...ports(2, "Relay OUT", "control", "out"), POWER],
      weightKg: 3.8, size: [482.6, 270, 44], powerW: 65, rackUnits: 1,
    },
    {
      model: "AHM-32", name: "Audio matrix processor, 12 x 12 analog", category: "dsp", checked: "2026-12-26",
      source: "https://www.allen-heath.com/content/uploads/2023/06/AHM-32-Tech-Datasheet.pdf",
      ports: [...ports(12, "Mic/Line IN", "analog_audio", "in"), ...ports(12, "Line OUT", "analog_audio", "out"), LAN, ...ports(2, "GPI", "control", "in"), ...ports(2, "Relay OUT", "control", "out"), POWER],
      weightKg: 4, size: [482.6, 270, 44], powerW: 70, rackUnits: 1,
    },
  ]),
  ...brand("AJA", [
    {
      model: "KUMO 1616-12G", name: "12G-SDI router, 16 x 16", category: "switcher", checked: "2026-12-26",
      source: "https://www.aja.com/products/kumo-1616-12g/spec-sheet.pdf",
      ports: [...ports(16, "SDI IN", "sdi", "in"), ...ports(16, "SDI OUT", "sdi", "out"), ...ports(2, "Reference", "other", "bidirectional"), LAN, usb("USB (setup)"), port("RS-422", "control", "bidirectional"), ...ports(2, "Power", "power", "in")],
      weightKg: 0.7, size: [441.96, 39.12, 44.45], powerW: 18, rackUnits: 1,
    },
    {
      model: "HELO Plus", name: "H.264 streaming and recording encoder", category: "switcher", checked: "2026-12-26",
      source: "https://www.aja.com/products/helo-plus/spec-sheet.pdf",
      ports: [port("SDI IN", "sdi", "in"), port("HDMI IN", "hdmi", "in"), port("SDI OUT", "sdi", "out"), port("HDMI OUT", "hdmi", "out"), audio("Audio IN 3.5 mm", "in"), audio("Audio OUT 3.5 mm", "out"), LAN, usb("USB"), POWER],
      weightKg: 0.52, size: [215.9, 139.7, 25.91], note: `${NO_MAX}, only a 60 W adapter`,
    },
  ]),
  ...brand("Canon", [
    {
      model: "CR-N300", name: "4K PTZ camera", category: "camera", checked: "2026-12-26",
      source: "https://www.canon-europe.com/ptz-cameras/cr-n300/specifications/",
      ports: [POE_LAN, port("SDI OUT", "sdi", "out"), port("HDMI OUT", "hdmi", "out"), port("RS-422", "control", "bidirectional"), audio("Mic IN 3.5 mm", "in"), usb("USB-C"), POWER],
      weightKg: 2.2, size: [154, 164, 178], powerW: 16.2, poeDrawW: 16.2,
    },
    {
      model: "CR-N500", name: "4K PTZ camera, 1-inch sensor", category: "camera", checked: "2026-12-24",
      source: "https://www.canon-europe.com/ptz-cameras/cr-n500/specifications/",
      ports: [POE_LAN, port("SDI OUT", "sdi", "out"), port("HDMI OUT", "hdmi", "out"), port("Genlock IN", "other", "in"), port("RS-422", "control", "bidirectional"), ...ports(2, "Audio IN XLR", "analog_audio", "in"), audio("Mic IN 3.5 mm", "in"), POWER],
      weightKg: 4.1, size: [200, 208, 269], powerW: 19.6, poeDrawW: 19.6,
    },
  ]),
  ...brand("Epiphan", [
    {
      model: "Pearl-2", name: "Video production, streaming and recording system", category: "switcher", checked: "2026-12-26",
      source: "https://www.epiphan.com/products/pearl-2/tech-specs/",
      ports: [...ports(4, "HDMI IN", "hdmi", "in"), ...ports(2, "SDI IN", "sdi", "in"), ...ports(2, "USB video IN", "usb", "in"), ...ports(4, "Audio IN XLR", "analog_audio", "in"), audio("Audio IN RCA L/R", "in"), ...ports(2, "HDMI OUT", "hdmi", "out"), audio("Headphones OUT", "out"), LAN, RS232, usb("USB (front)"), POWER],
      weightKg: 3.8, size: [300, 240, 90], note: `${NO_MAX} in watts (0.8 A)`,
    },
    {
      model: "Pearl Mini", name: "Video streaming and recording system, touch screen", category: "switcher", checked: "2026-12-23",
      source: "https://www.epiphan.com/products/pearl-mini/tech-specs/",
      ports: [...ports(2, "HDMI IN", "hdmi", "in"), port("SDI IN", "sdi", "in"), ...ports(2, "USB video IN", "usb", "in"), ...ports(2, "Audio IN XLR/TRS", "analog_audio", "in"), audio("Audio IN RCA L/R", "in"), audio("Audio IN 3.5 mm", "in"), port("HDMI OUT", "hdmi", "out"), audio("Headphones OUT", "out"), LAN, usb("USB (front)"), POWER],
      weightKg: 1.7, size: [261, 172, 60], note: NO_MAX,
    },
  ]),
  ...brand("Genelec", [
    { model: "4430A", name: "Installation loudspeaker, PoE, Dante and AES67", category: "speaker", checked: "2026-10-27", source: "https://www.genelec.com/4430a", ports: [DANTE_POE, audio("Analog IN", "in")], weightKg: 5.1, size: [189, 178, 285], powerW: 25.5, poeDrawW: 25.5 },
    { model: "4420A", name: "Compact installation loudspeaker, PoE, Dante and AES67", category: "speaker", checked: "2026-12-26", source: "https://www.genelec.com/4420a", ports: [DANTE_POE, audio("Analog IN", "in")], weightKg: 3.1, size: [151, 142, 226], powerW: 25.5, poeDrawW: 25.5 },
    { model: "4040A", name: "Active installation loudspeaker", category: "speaker", checked: "2026-12-26", source: "https://www.genelec.com/4040a", ports: [audio("Analog IN", "in"), POWER], weightKg: 9.9, size: [237, 223, 350], powerW: 170 },
  ]),
  ...brand("INOGENI", [
    {
      model: "TOGGLE ROOMS", name: "USB-C and HDMI room switcher, laptop and room PC", category: "switcher", checked: "2026-12-26",
      source: "https://inogeni.com/documents/toggle-rooms/INOGENI-TOGGLE-ROOMS_User-Guide-V1-6.pdf",
      ports: [port("USB-C IN (laptop)", "usb", "in"), usb("USB-B host (laptop)"), port("HDMI IN (laptop)", "hdmi", "in"), usb("USB-B host (room PC)"), port("HDMI IN (room PC)", "hdmi", "in"), port("HDMI OUT (display)", "hdmi", "out"), port("HDMI OUT (share)", "hdmi", "out"), ...ports(3, "USB-A device", "usb", "bidirectional"), LAN, RS232, port("GPI", "control", "in"), POWER],
      weightKg: 0.77, size: [251.1, 109.7, 32.6], note: `${NO_MAX}, only a 160 W power supply`,
    },
  ]),
  ...brand("Lumens", [
    {
      model: "VC-TR61", name: "4K auto-tracking PTZ camera, 30x zoom", category: "camera", checked: "2026-12-26",
      source: "https://www.mylumens.com/Download/VC-TR61_DataSheet_English-2026_0514.pdf",
      ports: [port("HDMI OUT", "hdmi", "out"), port("SDI OUT", "sdi", "out"), usb("USB 3.0"), POE_LAN, port("RS-232 IN", "rs232", "in"), port("RS-232 OUT", "rs232", "out"), audio("Audio IN", "in"), POWER],
      weightKg: 2, powerW: 26, poeDrawW: 26, note: NO_AXES,
    },
    {
      model: "VC-A71P", name: "4K PTZ camera, 30x zoom, 12G-SDI", category: "camera", checked: "2026-12-26",
      source: "https://www.mylumens.com/Download/VC-A71P-datasheet-English-2024-0320.pdf",
      ports: [port("HDMI OUT", "hdmi", "out"), port("SDI OUT", "sdi", "out"), usb("USB 3.0"), POE_LAN, port("RS-232 IN", "rs232", "in"), port("RS-232 OUT", "rs232", "out"), port("RS-422", "control", "bidirectional"), audio("Audio IN 3.5 mm", "in"), POWER],
      weightKg: 3, powerW: 27.5, poeDrawW: 27.5, note: NO_AXES,
    },
  ]),
  ...brand("Magewell", [
    {
      model: "Pro Convert HDMI 4K Plus", name: "HDMI to NDI converter, 4K", category: "extender", checked: "2026-12-26",
      source: "https://www.magewell.com/tech-specs/pro-convert-hdmi-4k-plus",
      ports: [port("HDMI IN", "hdmi", "in"), port("HDMI loop OUT", "hdmi", "out"), POE_LAN, usb("USB-B (power, setup)"), port("PTZ and tally", "control", "bidirectional")],
      size: [66.7, 117.5, 23.4], powerW: 10, poeDrawW: 10, note: `${NO_WEIGHT}. Power is given as about 10 W at most`,
    },
    {
      model: "Ultra Encode HDMI Plus", name: "HDMI streaming encoder, 4K", category: "extender", checked: "2026-12-26",
      source: "https://www.magewell.com/tech-specs/ultra-encode-hdmi-plus",
      ports: [port("HDMI IN", "hdmi", "in"), port("HDMI loop OUT", "hdmi", "out"), audio("Line IN 3.5 mm", "in"), audio("Line OUT 3.5 mm", "out"), usb("USB-A"), POE_LAN, POWER],
      powerW: 8.68, poeDrawW: 8.68, note: `${NO_WEIGHT}. ${NO_AXES}`,
    },
  ]),
  ...brand("Nureva", [
    {
      model: "HDL300", name: "Microphone and speaker bar with connect module", category: "microphone", checked: "2026-12-26",
      source: "https://www.nureva.com/hubfs/product-resource/audio-conferencing/nureva-hdl300-data-sheet.pdf",
      ports: [usb("USB-B"), audio("Aux IN 3.5 mm", "in"), audio("Aux OUT 3.5 mm", "out"), ...ports(2, "Bar", "other", "bidirectional"), POWER],
      weightKg: 8.2, size: [1524, 90, 149], powerW: 25, note: "Size and weight are the bar's. The connect module is 0.7 kg, 165 x 109 x 36 mm",
    },
    {
      model: "HDL200", name: "Microphone and speaker bar, USB", category: "microphone", checked: "2026-12-26",
      source: "https://www.nureva.com/products/hdl-series/hdl200",
      ports: [usb("USB-B"), POWER],
      weightKg: 4.5, size: [1179, 91, 122], powerW: 25,
    },
  ]),
  ...brand("RCF", [
    { model: "PL 8X", name: "Coaxial ceiling loudspeaker, 70/100 V", category: "speaker", checked: "2026-12-26", source: "https://www.rcf.it/en/products/product-detail/pl-8x", ports: [port("Speaker IN", "speaker", "in"), port("Speaker OUT", "speaker", "out")], weightKg: 1.23, size: [247, 247, 88] },
  ]),
  ...brand("Roland", [
    {
      model: "V-160HD", name: "Streaming video switcher, 8 HDMI and 8 SDI in", category: "switcher", checked: "2026-12-26",
      source: "https://proav.roland.com/global/products/v-160hd/",
      ports: [...ports(8, "HDMI IN", "hdmi", "in"), ...ports(8, "SDI IN", "sdi", "in"), ...ports(3, "HDMI OUT", "hdmi", "out"), ...ports(3, "SDI OUT", "sdi", "out"), usb("USB-C stream"), ...ports(2, "Audio IN XLR/TRS", "analog_audio", "in"), audio("Audio IN 3/4 RCA", "in"), audio("Audio OUT XLR L/R", "out"), audio("Audio OUT RCA L/R", "out"), audio("Phones OUT", "out"), usb("USB memory"), port("CTL/EXP", "control", "in"), port("Tally/GPIO", "control", "bidirectional"), RS232, LAN, port("Reference IN", "other", "in"), port("Reference THRU", "other", "out"), POWER],
      weightKg: 3.9, size: [437, 253, 103], powerW: 55,
    },
    {
      model: "VR-6HD", name: "Direct streaming AV mixer, 6 HDMI in", category: "switcher", checked: "2026-12-26",
      source: "https://proav.roland.com/global/products/vr-6hd/",
      ports: [...ports(6, "HDMI IN", "hdmi", "in"), ...ports(3, "HDMI OUT", "hdmi", "out"), usb("USB-C stream"), ...ports(6, "Audio IN XLR/TRS", "analog_audio", "in"), audio("Audio IN 7/8 RCA", "in"), audio("Audio OUT XLR L/R", "out"), audio("Audio OUT RCA L/R", "out"), audio("Phones OUT", "out"), usb("USB host"), ...ports(2, "CTL/EXP", "control", "in"), port("Tally/GPIO", "control", "bidirectional"), RS232, LAN, POWER],
      weightKg: 3.4, size: [370, 242, 100], powerW: 55,
    },
  ]),
  ...brand("ScreenBeam", [
    {
      model: "1000 EDU Gen 2", name: "Wireless display receiver for classrooms", category: "switcher", checked: "2026-12-26",
      source: "https://www.screenbeam.com/wp-content/uploads/2025/04/ScreenBeam-Datasheet-1000EDUG2-FINAL.pdf",
      ports: [port("HDMI OUT", "hdmi", "out"), LAN, usb("USB 3.0"), ...ports(2, "USB 2.0", "usb", "bidirectional"), audio("Audio OUT 3.5 mm", "out"), POWER],
      weightKg: 0.4535, size: [220, 144, 37.5], powerW: 24.8,
    },
    {
      model: "1100 Plus", name: "Wireless presentation and conferencing receiver", category: "switcher", checked: "2026-12-17",
      source: "https://www.screenbeam.com/wp-content/uploads/2026/01/ScreenBeam-Datasheet-1100Plus-EN-25.pdf",
      ports: [port("HDMI IN", "hdmi", "in"), port("HDMI OUT", "hdmi", "out"), audio("Audio OUT 3.5 mm", "out"), usb("USB 3.0"), ...ports(2, "USB 2.0", "usb", "bidirectional"), LAN, POWER],
      powerW: 36, note: `${NO_WEIGHT}. ${NO_AXES}`,
    },
  ]),
  ...brand("Sonos", [
    {
      model: "Amp", name: "Streaming amplifier, 2 x 125 W", category: "speaker", checked: "2026-12-26",
      source: "https://www.sonos.com/en-us/guides/amp",
      ports: [port("HDMI ARC", "hdmi", "in"), ...ports(2, "LAN", "ethernet", "bidirectional"), audio("Line IN RCA L/R", "in"), audio("Subwoofer OUT RCA", "out"), ...ports(2, "Speaker OUT", "speaker", "out"), POWER],
      weightKg: 2.1, size: [217, 217, 64], note: NO_MAX,
    },
    {
      model: "Port", name: "Music streamer for an existing amplifier", category: "accessory", checked: "2026-10-26",
      source: "https://www.sonos.com/en-us/guides/port",
      ports: [...ports(2, "LAN", "ethernet", "bidirectional"), audio("Audio IN RCA L/R", "in"), audio("Audio OUT RCA L/R", "out"), port("Digital OUT coax", "other", "out"), port("12 V trigger", "control", "out"), POWER],
      weightKg: 0.47, size: [138, 138, 41], note: `${NO_MAX}, only a 12 W power supply`,
    },
  ]),
  ...brand("Williams AV", [
    {
      model: "WF T5C", name: "Wi-Fi assistive listening transmitter", category: "accessory", checked: "2026-12-07",
      source: "https://williamsav.com/product/wavecast-c-wi-fi-audio-system/",
      ports: [audio("Audio IN XLR/TRS", "in"), audio("Headphones OUT", "out"), LAN, POWER],
      weightKg: 1.45, size: [215, 210, 44], note: `${NO_MAX}, only an 18 W power supply. Half a rack wide`,
    },
  ]),
  ...brand("Xilica", [
    {
      model: "Solaro FR1", name: "Modular audio processor, 16 card slots", category: "dsp", checked: "2026-12-23",
      source: "https://cdn.xilica.com/datasheet/X21_Spec_SolaroFR1_XBrand.pdf",
      ports: [LAN, POWER], weightKg: 5, size: [483, 305, 44], powerW: 60, rackUnits: 1, note: "Audio, Dante and USB ports depend on the cards fitted",
    },
    {
      model: "Solaro QR1", name: "Modular audio processor, 8 card slots, Dante, PoE", category: "dsp", checked: "2026-12-24",
      source: "https://cdn.xilica.com/datasheet/X21_Spec_SolaroQR1-CoBrand.pdf",
      ports: [port("Network (Dante)", "dante", "bidirectional"), POE_LAN], weightKg: 1, size: [108, 152, 43], powerW: 13, poeDrawW: 13, note: "Audio and USB ports depend on the cards fitted",
    },
  ]),
];
