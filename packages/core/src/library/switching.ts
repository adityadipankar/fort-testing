import { type BrandLibrary, LAN, POWER, RS232, port, ports } from "./define";

export const LIGHTWARE: BrandLibrary = {
  brand: "Lightware",
  code: "LW",
  checked: "2026-12-18",
  entries: [
    { model: "UCX-4x3-HC40", name: "USB-C / HDMI 4x3 matrix switcher with USB hub", category: "switcher", price: 3500, powerW: 160,
      ports: [
        ...ports(2, "HDMI IN", "hdmi", "in"), ...ports(2, "USB-C IN", "usb", "in"), ...ports(3, "HDMI OUT", "hdmi", "out"),
        ...ports(2, "USB-C charging OUT", "usb", "out"), port("USB-B host", "usb", "bidirectional"), port("USB-C host", "usb", "bidirectional"),
        ...ports(4, "USB-A", "usb", "out"), ...ports(2, "RS-232", "rs232", "bidirectional"),
        port("LAN (control)", "ethernet", "bidirectional"), ...ports(2, "LAN (user)", "ethernet", "bidirectional"),
        port("GPIO", "control", "bidirectional"), port("Occupancy sensor", "control", "in"), port("Power 24 V DC", "power", "in"),
      ],
      source: "https://www.lightware.com/en/products/Matrix-Switchers/ucx-4x3-hc40" },
    { model: "HDMI-TPS-TX97", name: "HDMI over HDBaseT transmitter with Ethernet, RS-232, IR", category: "extender", price: 700,
      ports: [port("HDMI IN", "hdmi", "in"), port("TPS OUT (HDBaseT)", "hdbaset", "out"), LAN, RS232, port("IR IN/OUT", "ir", "bidirectional"), POWER],
      source: "https://www.lightware.com/hdmi-tps-tx97" },
    { model: "HDMI-TPS-RX97", name: "HDBaseT to HDMI receiver with Ethernet, RS-232, IR", category: "extender", price: 700, powerW: 6.1,
      ports: [port("TPS IN (HDBaseT)", "hdbaset", "in"), port("HDMI OUT", "hdmi", "out"), LAN, RS232, port("IR IN/OUT", "ir", "bidirectional"), POWER],
      source: "https://www.lightware.com/hdmi-tps-rx97" },
    { model: "HDMI20-OPTC-TX220-Pro", name: "HDMI 2.0 over fiber transmitter, 2 in, Ethernet, RS-232", category: "extender", price: 2500,
      ports: [
        ...ports(2, "HDMI IN", "hdmi", "in"), port("HDMI loop OUT", "hdmi", "out"), port("Fiber OUT (opticalCON)", "other", "out"),
        ...ports(2, "Ethernet (etherCON)", "ethernet", "bidirectional"), RS232, port("Mini USB", "usb", "in"), POWER,
      ],
      source: "https://www.lightware.com/en/products/Extenders/hdmi20-optc-tx220-pro" },
  ],
};

export const KRAMER: BrandLibrary = {
  brand: "Kramer",
  code: "KRAMER",
  checked: "2026-12-18",
  entries: [
    { model: "VS-44H2", name: "4x4 4K HDMI matrix switcher", category: "switcher", price: 2000, rackUnits: 1,
      ports: [...ports(4, "HDMI IN", "hdmi", "in"), ...ports(4, "HDMI OUT", "hdmi", "out"), RS232, LAN, port("Mini USB", "usb", "in"), POWER],
      source: "https://www1.kramerav.com/product/vs-44h2" },
  ],
};
