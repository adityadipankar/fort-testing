import { SONY_CAMERAS } from "./batch3";
import { type BrandLibrary, type LibraryEntry, LAN, POWER, RS232, port, ports } from "./define";

const LG_UH5N = "https://media.us.lg.com/asset/e88a5d9d-d836-4683-9572-4f6feef829ea/-UH5N-E-Series-Spec-Sheet.pdf";
function lgUh5n(inch: number, price: number, powerW: number): LibraryEntry {
  return {
    model: `${inch}UH5N-E`, name: `${inch}" 4K signage display, 500 nit`, category: "display", price, powerW,
    ports: [
      ...ports(3, "HDMI IN", "hdmi", "in"), port("DP IN", "displayport", "in"), port("HDMI OUT", "hdmi", "out"),
      port("USB-A", "usb", "in"), port("RS-232C IN", "rs232", "in"), port("RS-232C OUT", "rs232", "out"),
      LAN, port("IR IN", "ir", "in"), port("Audio OUT", "analog_audio", "out"), POWER,
    ],
    source: LG_UH5N,
  };
}

export const LG: BrandLibrary = {
  brand: "LG",
  code: "LG",
  checked: "2026-12-18",
  entries: [lgUh5n(43, 900, 120), lgUh5n(49, 1100, 140), lgUh5n(55, 1300, 160), lgUh5n(65, 1800, 200)],
};

const SONY_BZ40L = "https://pro.sony/en_NZ/pdf/products/pro-displays/bravia-bz40l-series";
function sonyBz40l(inch: number, price: number, powerW: number): LibraryEntry {
  return {
    model: `FW-${inch}BZ40L`, name: `${inch}" 4K professional display, high brightness`, category: "display", price, powerW,
    ports: [
      ...ports(4, "HDMI IN", "hdmi", "in"), port("Composite IN", "other", "in"), port("Audio IN", "analog_audio", "in"),
      port("Digital audio OUT", "other", "out"), ...ports(2, "USB", "usb", "in"), LAN, RS232, POWER,
    ],
    source: SONY_BZ40L,
  };
}

export const SONY: BrandLibrary = {
  brand: "Sony",
  code: "SONY",
  checked: "2026-12-18",
  entries: [sonyBz40l(55, 1800, 201), sonyBz40l(65, 2600, 229), sonyBz40l(75, 3800, 299), sonyBz40l(85, 5500, 373), ...SONY_CAMERAS],
};

export const EPSON: BrandLibrary = {
  brand: "Epson",
  code: "EPSON",
  checked: "2026-12-18",
  entries: [
    { model: "EB-PU2010B", name: "10,000 lm WUXGA laser projector, interchangeable lens", category: "projector", price: 16000, powerW: 559,
      ports: [
        port("VGA IN", "other", "in"), port("HDMI IN", "hdmi", "in"), port("DVI-D IN", "other", "in"), port("HDBaseT", "hdbaset", "in"),
        port("SDI IN", "sdi", "in"), port("SDI OUT", "sdi", "out"), RS232, LAN, port("Remote", "ir", "in"),
        port("Audio OUT", "analog_audio", "out"), port("USB-A", "usb", "in"), POWER,
      ],
      source: "https://files.support.epson.com/pdf/specs/specifications_ebpu2010series_en_r106.pdf" },
    { model: "EB-L890E", name: "8,000 lm WUXGA 3LCD laser projector", category: "projector", price: 7000, powerW: 470,
      ports: [
        ...ports(2, "HDMI IN", "hdmi", "in"), port("HDBaseT", "hdbaset", "in"), port("HDMI OUT", "hdmi", "out"), RS232, LAN,
        port("Audio OUT", "analog_audio", "out"), ...ports(2, "USB-A", "usb", "in"), POWER,
      ],
      source: "https://files.support.epson.com/docid/cpd6/cpd65465/EN/Product_Info/Reference/EBL890E/projector_parts_interface_ebl890e.html" },
  ],
};

export const BARCO: BrandLibrary = {
  brand: "Barco",
  code: "BARCO",
  checked: "2026-12-18",
  entries: [
    { model: "ClickShare CX-50 Gen2", name: "Wireless conferencing base unit", category: "switcher", price: 3500, powerW: 50,
      ports: [
        port("HDMI OUT", "hdmi", "out"), port("USB-C (DP Alt OUT)", "usb", "bidirectional"), port("USB-C front (DP Alt IN)", "usb", "in"),
        ...ports(2, "USB-A", "usb", "out"), LAN, port("Audio OUT 3.5 mm", "analog_audio", "out"), POWER,
      ],
      source: "https://assets.barco.com/asset/ca5fb81c-e404-407b-885d-cb2a72adaae1/ClickShare-CX-50-2nd-generation-en-Spec-sheet.pdf" },
  ],
};
