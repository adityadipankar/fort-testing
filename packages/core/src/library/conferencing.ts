import { type BrandLibrary, LAN, POWER, port, ports } from "./define";

export const POLY: BrandLibrary = {
  brand: "Poly",
  code: "POLY",
  checked: "2026-12-18",
  entries: [
    { model: "Studio X52", name: "All-in-one video bar for small and medium rooms", category: "camera", price: 3500, powerW: 25,
      ports: [
        port("HDMI IN", "hdmi", "in"), ...ports(2, "HDMI OUT", "hdmi", "out"), port("USB-C", "usb", "bidirectional"),
        ...ports(2, "USB-A", "usb", "out"), LAN, port("Line IN", "analog_audio", "in"), POWER,
      ],
      source: "https://h20195.www2.hp.com/v2/GetDocument.aspx?docname=c08794877" },
  ],
};

export const YEALINK: BrandLibrary = {
  brand: "Yealink",
  code: "YEA",
  checked: "2026-12-18",
  entries: [
    { model: "MeetingBar A40", name: "All-in-one Android video bar for small and medium rooms", category: "camera", price: 2500,
      ports: [
        ...ports(2, "HDMI OUT", "hdmi", "out"), port("USB-A", "usb", "out"), ...ports(2, "USB-C", "usb", "bidirectional"),
        LAN, port("VCH (RJ45)", "other", "bidirectional"), port("Line IN 3.5 mm", "analog_audio", "in"),
        port("Line OUT 3.5 mm", "analog_audio", "out"), POWER,
      ],
      source: "https://www.yealink.com/website-service/download/MeetingBar-A40-Datasheet.pdf" },
    { model: "UVC86", name: "Dual-eye 4K tracking USB PTZ camera", category: "camera", price: 1400,
      ports: [port("USB-B", "usb", "out"), port("USB-A", "usb", "bidirectional"), port("HDMI OUT", "hdmi", "out"),
        port("VCH (RJ45)", "other", "bidirectional"), port("Power 48 V DC", "power", "in")],
      source: "https://www.yealink.com/upfiles/products/datasheet/Yealink-UVC86-USB-PTZ-Camera-Datasheet.pdf" },
  ],
};

export const NEAT: BrandLibrary = {
  brand: "Neat",
  code: "NEAT",
  checked: "2026-12-18",
  entries: [
    { model: "Bar Pro", name: "All-in-one video bar for large rooms", category: "camera", price: 4000, powerW: 17,
      ports: [
        port("HDMI IN", "hdmi", "in"), ...ports(3, "HDMI OUT", "hdmi", "out"), port("USB-C", "usb", "bidirectional"),
        LAN, port("Aux (RJ45)", "other", "bidirectional"), POWER,
      ],
      source: "https://neat.no/bar-pro/" },
    { model: "Board Pro", name: '65" all-in-one video collaboration board', category: "display", price: 9000, powerW: 135,
      ports: [
        port("HDMI IN", "hdmi", "in"), port("HDMI OUT", "hdmi", "out"), port("USB-C (DP Alt)", "usb", "bidirectional"),
        LAN, port("Aux (RJ45)", "other", "bidirectional"), POWER,
      ],
      source: "https://neat.no/board-pro/" },
    { model: "Pad", name: "Meeting room touch controller, PoE", category: "control", price: 700,
      ports: [port("LAN (PoE)", "poe", "in")],
      source: "https://cdn-stories.neat.no/1/2022/06/EN-neat-bar-pro-and-neat-pad-user-manual.pdf" },
  ],
};
