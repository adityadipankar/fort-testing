import { type BrandLibrary, LAN, POWER, port, ports } from "./define";

export const LOGITECH: BrandLibrary = {
  brand: "Logitech",
  code: "LOGI",
  checked: "2026-12-18",
  entries: [
    { model: "Rally Bar", name: "Video bar for medium rooms", category: "camera", price: 3800,
      ports: [
        port("HDMI IN", "hdmi", "in"), ...ports(2, "HDMI OUT", "hdmi", "out"), ...ports(3, "USB-A", "usb", "out"),
        port("USB-C", "usb", "bidirectional"), LAN, port("Mic pod IN", "other", "in"), POWER,
      ],
      source: "https://www.logitech.com/content/dam/logitech/en_us/video-collaboration/pdf/rallybar.pdf" },
    { model: "Rally Bar 2", name: "Video bar for medium rooms", category: "camera", price: 4000,
      ports: [
        port("HDMI IN", "hdmi", "in"), ...ports(2, "HDMI OUT", "hdmi", "out"), ...ports(2, "USB-A", "usb", "out"),
        port("USB-C (DP Alt)", "usb", "bidirectional"), port("Line OUT 3.5 mm", "analog_audio", "out"), LAN,
        port("Logitech Link", "other", "bidirectional"), POWER,
      ],
      source: "https://www.logitech.com/content/dam/logitech/en/business/pdf/rally-bar-2-datasheet.pdf" },
    { model: "Rally Bar Mini", name: "Video bar for small rooms", category: "camera", price: 2900,
      ports: [
        port("HDMI IN", "hdmi", "in"), ...ports(2, "HDMI OUT", "hdmi", "out"), ...ports(3, "USB-A", "usb", "out"),
        port("USB-C", "usb", "bidirectional"), LAN, port("Mic pod IN", "other", "in"), POWER,
      ],
      source: "https://www.logitech.com/content/dam/logitech/en/video-collaboration/pdf/rally-bar-mini-tap-ip-bundle-datasheet.pdf" },
    { model: "Rally Bar Huddle", name: "Video bar for huddle rooms", category: "camera", price: 1700,
      ports: [port("HDMI IN", "hdmi", "in"), port("HDMI OUT", "hdmi", "out"), port("USB-A", "usb", "out"), port("USB-C", "usb", "bidirectional"), LAN, POWER],
      source: "https://www.logitech.com/content/dam/logitech/en/video-collaboration/pdf/rallybar-huddle-datasheet.pdf" },
    { model: "MeetUp 2", name: "Conference camera with audio, small rooms", category: "camera", price: 1000,
      ports: [port("USB-C", "usb", "bidirectional"), port("HDMI IN", "hdmi", "in"), port("HDMI OUT", "hdmi", "out"), LAN, POWER],
      source: "https://www.logitech.com/content/dam/logitech/en/video-collaboration/pdf/meetup2-datasheet.pdf" },
    { model: "Sight", name: "Tabletop 180° conference camera", category: "camera", price: 2000,
      ports: [port("Video (USB over RJ45)", "usb", "out"), port("PoE+ IN", "poe", "in"), port("Mic pod daisy-chain", "other", "out")],
      source: "https://www.logitech.com/content/dam/logitech/en/video-collaboration/pdf/sight-datasheet.pdf" },
    { model: "Tap IP", name: "Meeting room touch controller, PoE", category: "control", price: 700,
      ports: [port("LAN (PoE)", "poe", "in")],
      source: "https://www.logitech.com/content/dam/logitech/en/video-collaboration/pdf/rally-bar-mini-tap-ip-bundle-datasheet.pdf" },
    { model: "Tap", name: "Meeting room touch controller, USB, HDMI ingest", category: "control", price: 900,
      ports: [port("USB-C (to PC)", "usb", "bidirectional"), port("USB-A", "usb", "out"), port("HDMI IN", "hdmi", "in"), POWER],
      source: "https://www.logitech.com/content/dam/logitech/en/video-collaboration/pdf/tap.pdf" },
  ],
};
