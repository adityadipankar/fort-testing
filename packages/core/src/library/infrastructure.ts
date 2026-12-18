import { type BrandLibrary, type LibraryEntry, POWER, port, ports } from "./define";

const M4250 = "https://www.downloads.netgear.com/files/GDC/M4250/M4250_Datasheet.pdf";
function m4250(model: string, copper: number, poe: number, sfp: number, budget: number, powerW: number, price: number): LibraryEntry {
  return {
    model, name: `AV line managed switch, ${copper}x 1G (${poe} PoE+, ${budget} W) + ${sfp} SFP`, category: "network", price, rackUnits: 1, powerW,
    ports: [
      ...ports(poe, "PoE+", "poe", "out"), ...ports(copper - poe, "1G", "ethernet", "bidirectional"),
      ...ports(sfp, "SFP", "other", "bidirectional"), POWER,
    ],
    source: M4250,
  };
}

export const NETGEAR: BrandLibrary = {
  brand: "Netgear",
  code: "NETGEAR",
  checked: "2026-12-18",
  entries: [
    m4250("M4250-10G2F-PoE+", 10, 8, 2, 125, 163.9, 900),
    m4250("M4250-26G4F-PoE+", 26, 24, 4, 300, 401, 1800),
    m4250("M4250-40G8F-PoE+", 40, 40, 8, 480, 624.8, 3200),
  ],
};

function wrk(ru: number, depth: number, price: number, source: string): LibraryEntry {
  return { model: `WRK-${ru}-${depth}`, name: `${ru}U welded equipment rack, ${depth}" deep`, category: "rack", price, capacityU: ru, ports: [], source };
}

export const MIDDLE_ATLANTIC: BrandLibrary = {
  brand: "Middle Atlantic",
  code: "MIDATL",
  checked: "2026-12-18",
  entries: [
    wrk(37, 32, 1500, "https://www.legrandav.com/products/racks/floor_standing/wrk_rack/wrk-37-32"),
    wrk(40, 32, 1600, "https://www.legrandav.com/products/racks/floor_standing/wrk_rack/wrk-40-32"),
    wrk(44, 27, 1600, "https://www.legrandav.com/products/racks/floor_standing/wrk_rack/wrk-44-27"),
    wrk(44, 32, 1700, "https://www.legrandav.com/products/racks/floor_standing/wrk_rack/wrk-44-32"),
  ],
};

const MOVE_4K = "https://docs.ptzoptics.com/docs/cameras/move-4k/technical-specs/";
function move4k(zoom: number, price: number): LibraryEntry {
  return {
    model: `Move 4K ${zoom}X`, name: `PTZ camera 4K, ${zoom}x, NDI HX / HDMI / SDI / USB`, category: "camera", price,
    ports: [
      port("HDMI OUT", "hdmi", "out"), port("3G-SDI OUT", "sdi", "out"), port("USB-A", "usb", "out"),
      port("LAN (PoE+, NDI HX)", "ndi", "bidirectional"), port("Audio IN 3.5 mm", "analog_audio", "in"),
      port("RS-232 IN", "rs232", "in"), port("RS-232 OUT", "rs232", "out"), port("RS-485", "control", "bidirectional"),
      port("Power 12 V DC", "power", "in"),
    ],
    source: MOVE_4K,
  };
}

export const PTZOPTICS: BrandLibrary = {
  brand: "PTZOptics",
  code: "PTZO",
  checked: "2026-12-18",
  entries: [move4k(12, 1800), move4k(20, 2200), move4k(30, 2600)],
};
