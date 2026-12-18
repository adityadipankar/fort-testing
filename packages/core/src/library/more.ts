import { type BrandLibrary, type LibraryEntry, LAN, POWER, port, ports } from "./define";

export const AUDIO_TECHNICA: BrandLibrary = {
  brand: "Audio-Technica",
  code: "AT",
  checked: "2026-12-18",
  entries: [
    { model: "ATND1061DAN", name: "Beamforming ceiling array microphone, Dante", category: "microphone", price: 2500, powerW: 7,
      ports: [
        port("Network 1 (PoE, Dante)", "dante", "bidirectional"), port("Network 2 (Dante)", "dante", "bidirectional"),
        port("Analog IN", "analog_audio", "in"), port("Analog OUT", "analog_audio", "out"), port("GPI", "control", "in"),
      ],
      source: "https://docs.audio-technica.com/all/0000_6431_00_ATND1061_Submittal.pdf" },
  ],
};

const REZ = "https://docs.connect.panasonic.com/projector/products/rez12/spec/";
function rez(model: string, lumens: string, powerW: number, price: number): LibraryEntry {
  return {
    model, name: `${lumens} lm WUXGA 1-chip DLP laser projector`, category: "projector", price, powerW,
    ports: [
      ...ports(2, "HDMI IN", "hdmi", "in"), port("DisplayPort IN", "displayport", "in"), port("Multi sync IN (BNC)", "other", "in"),
      port("Multi sync OUT (BNC)", "other", "out"), port("RS-232C IN", "rs232", "in"), port("RS-232C OUT", "rs232", "out"),
      port("Remote 1 IN", "ir", "in"), port("Remote 1 OUT", "ir", "out"), port("Remote 2 IN (parallel)", "control", "in"),
      LAN, port("USB-A", "usb", "in"), port("DC OUT (USB-A)", "power", "out"), POWER,
    ],
    source: REZ,
  };
}

export const PANASONIC: BrandLibrary = {
  brand: "Panasonic",
  code: "PANA",
  checked: "2026-12-18",
  entries: [rez("PT-REZ80", "8,000", 730, 9000), rez("PT-REZ10", "10,000", 840, 12000), rez("PT-REZ12", "12,000", 995, 15000)],
};

export const CISCO: BrandLibrary = {
  brand: "Cisco",
  code: "CISCO",
  checked: "2026-12-18",
  entries: [
    { model: "Room Bar", name: "Video bar for small and medium rooms", category: "camera", price: 3500, powerW: 86,
      ports: [
        port("HDMI IN", "hdmi", "in"), ...ports(2, "HDMI OUT", "hdmi", "out"), port("USB-C", "usb", "bidirectional"),
        port("USB-A", "usb", "out"), LAN, port("PoE OUT (Room Navigator)", "poe", "out"), port("Mic IN", "analog_audio", "in"),
        port("Power 12 V DC", "power", "in"),
      ],
      source: "https://www.cisco.com/c/en/us/products/collateral/collaboration-endpoints/webex-room-series/webex-room-bar-ds.html" },
    { model: "Room Bar Pro", name: "Video bar for medium and large rooms", category: "camera", price: 7000,
      ports: [
        port("HDMI IN", "hdmi", "in"), ...ports(3, "HDMI OUT", "hdmi", "out"), port("USB-C", "usb", "bidirectional"),
        ...ports(2, "USB-A", "usb", "out"), LAN, port("PoE OUT (Room Navigator)", "poe", "out"),
        ...ports(2, "PoE OUT (audio over IP)", "poe", "out"), ...ports(2, "Mic IN", "analog_audio", "in"),
        port("Line OUT", "analog_audio", "out"), POWER,
      ],
      source: "https://www.cisco.com/c/en/us/products/collateral/collaboration-endpoints/webex-room-series/room-bar-pro-ds.html" },
    ...([[55, 9000], [75, 15000]] as const).map(([inch, price]) => ({
      model: `Board Pro ${inch} G2`, name: `${inch}" interactive video collaboration board`, category: "display" as const, price,
      ports: [
        port("HDMI IN", "hdmi", "in"), ...ports(2, "HDMI OUT", "hdmi", "out"), port("USB-C (DP Alt IN)", "usb", "in"),
        port("USB-A", "usb", "out"), LAN, port("PoE OUT (Room Navigator)", "poe", "out"), port("Camera control (RJ45)", "control", "out"),
        port("Audio over IP (AES67)", "dante", "bidirectional"), ...ports(2, "Mic IN", "analog_audio", "in"),
        port("Line OUT 3.5 mm", "analog_audio", "out"), POWER,
      ],
      source: "https://www.cisco.com/c/en/us/products/collateral/collaboration-endpoints/webex-board/board-pro-g2-ds.html",
    })),
  ],
};
