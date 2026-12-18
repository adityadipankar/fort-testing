import { type BrandLibrary, RS232, port } from "./define";

export const BIRDDOG: BrandLibrary = {
  brand: "BirdDog",
  code: "BIRDDOG",
  checked: "2026-12-18",
  entries: [
    { model: "P400", name: "4K PTZ camera 20x, NDI / HDMI / 6G-SDI", category: "camera", price: 3800, powerW: 27,
      ports: [port("LAN (PoE+, NDI)", "ndi", "bidirectional"), port("HDMI OUT", "hdmi", "out"), port("6G-SDI OUT", "sdi", "out"),
        port("Audio IN 3.5 mm", "analog_audio", "in"), port("Serial 1 (RS-232/422/485)", "rs232", "bidirectional"),
        port("Serial 2 (RS-232/422/485)", "rs232", "bidirectional"), port("Power 12 V DC", "power", "in")],
      source: "https://birddog.tv/p400-overview/p400-techspecs/" },
  ],
};

export const MARSHALL: BrandLibrary = {
  brand: "Marshall",
  code: "MARSHALL",
  checked: "2026-12-18",
  entries: [
    { model: "CV730-NDI", name: "4K PTZ camera 30x, NDI|HX2 / HDMI / 12G-SDI / USB", category: "camera", price: 3600,
      ports: [port("LAN (PoE++, NDI)", "ndi", "bidirectional"), port("HDMI OUT", "hdmi", "out"), port("12G-SDI OUT", "sdi", "out"),
        port("USB 3.0", "usb", "out"), port("Audio IN 3.5 mm", "analog_audio", "in"), RS232,
        port("RS-422", "control", "bidirectional"), port("Power 12 V DC", "power", "in")],
      source: "https://marshall-usa.com/pdf/CV730-NDI-cutsheet.pdf" },
  ],
};

export const OPTOMA: BrandLibrary = {
  brand: "Optoma",
  code: "OPTOMA",
  checked: "2026-12-18",
  entries: [
    { model: "ZU820T", name: "8,800 lm WUXGA laser projector, HDBaseT", category: "projector", price: 7500, powerW: 520,
      ports: [port("HDBaseT IN", "hdbaset", "in"), port("HDMI 2.0 IN", "hdmi", "in"), port("HDMI 1.4a IN", "hdmi", "in"),
        port("VGA IN", "other", "in"), port("Audio IN 3.5 mm", "analog_audio", "in"), port("HDMI OUT", "hdmi", "out"),
        port("Audio OUT 3.5 mm", "analog_audio", "out"), port("USB-A (power)", "usb", "out"), port("3D sync IN", "other", "in"),
        port("3D sync OUT", "other", "out"), port("12 V trigger", "control", "out"), port("Wired remote", "control", "in"),
        port("LAN", "ethernet", "bidirectional"), RS232, port("Power", "power", "in")],
      source: "https://au.optoma.com/product/zu820t" },
  ],
};
