import { type BrandLibrary, type LibraryEntry, POWER, RS232, port, ports } from "./define";

const AVIO = "https://www.getdante.com/wp-content/uploads/2026/09/Dante_AVIO_Install_AE_Specifications.pdf";
const DANTE_IN = port("Network (PoE, Dante)", "dante", "bidirectional");

export const AUDINATE: BrandLibrary = {
  brand: "Audinate",
  code: "AUD",
  checked: "2026-12-18",
  entries: [
    { model: "AVIO-A-2IN-EB", name: "Dante AVIO install adapter, 2 analog in", category: "dsp", price: 250, powerW: 2,
      ports: [...ports(2, "Analog IN", "analog_audio", "in"), DANTE_IN], source: AVIO },
    { model: "AVIO-A-2OUT-EB", name: "Dante AVIO install adapter, 2 analog out", category: "dsp", price: 250, powerW: 2,
      ports: [...ports(2, "Analog OUT", "analog_audio", "out"), DANTE_IN], source: AVIO },
    { model: "AVIO-A-4IN-EB", name: "Dante AVIO install adapter, 4 analog in, daisy-chain", category: "dsp", price: 400, powerW: 12,
      ports: [...ports(4, "Analog IN", "analog_audio", "in"), DANTE_IN], source: AVIO },
    { model: "AVIO-A-4OUT-EB", name: "Dante AVIO install adapter, 4 analog out, daisy-chain", category: "dsp", price: 400, powerW: 12,
      ports: [...ports(4, "Analog OUT", "analog_audio", "out"), DANTE_IN], source: AVIO },
    { model: "AVIO-A-2IN2OUT-EB", name: "Dante AVIO install adapter, 2 in / 2 out, daisy-chain", category: "dsp", price: 400, powerW: 12,
      ports: [...ports(2, "Analog IN", "analog_audio", "in"), ...ports(2, "Analog OUT", "analog_audio", "out"), DANTE_IN], source: AVIO },
  ],
};

const BENQ_RP04 = "https://www.benq.com/en-us/education/benq-board-interactive-displays/rp04-pro-series-board/specs.html";
function rp04(inch: number, price: number): LibraryEntry {
  return {
    model: `RP${inch === 86 ? 8604 : inch * 100 + 4}`, name: `${inch}" interactive touch display`, category: "display", price,
    ports: [
      ...ports(4, "HDMI IN", "hdmi", "in"), port("HDMI OUT", "hdmi", "out"), port("DisplayPort IN", "displayport", "in"),
      ...ports(4, "USB-C", "usb", "bidirectional"), ...ports(8, "USB-A", "usb", "out"), ...ports(3, "USB-B (touch)", "usb", "out"),
      port("VGA IN", "other", "in"), ...ports(2, "LAN", "ethernet", "bidirectional"), RS232, port("S/PDIF OUT", "other", "out"),
      port("Mic IN 3.5 mm", "analog_audio", "in"), port("PC audio IN 3.5 mm", "analog_audio", "in"),
      port("Line OUT 3.5 mm", "analog_audio", "out"), POWER,
    ],
    source: BENQ_RP04,
  };
}

export const BENQ: BrandLibrary = {
  brand: "BenQ",
  code: "BENQ",
  checked: "2026-12-18",
  entries: [rp04(65, 2800), rp04(75, 3800), rp04(86, 5200)],
};

export const SONY_CAMERAS: LibraryEntry[] = [
  { model: "SRG-X400", name: "4K PTZ camera, NDI|HX, HDMI / 3G-SDI / IP", category: "camera", price: 3500,
    ports: [port("HDMI OUT", "hdmi", "out"), port("3G-SDI OUT", "sdi", "out"), port("LAN (PoE+)", "poe", "bidirectional"),
      port("Power 12 V DC", "power", "in")],
    source: "https://pro.sony/s3/2019/06/14112823/SRG-X400-SRG-X120-Datasheet.pdf" },
  { model: "SRG-X120", name: "4K PTZ camera 12x, NDI|HX, HDMI / 3G-SDI / IP", category: "camera", price: 2800,
    ports: [port("HDMI OUT", "hdmi", "out"), port("3G-SDI OUT", "sdi", "out"), port("LAN (PoE+)", "poe", "bidirectional"),
      port("Power 12 V DC", "power", "in")],
    source: "https://pro.sony/s3/2019/06/14112823/SRG-X400-SRG-X120-Datasheet.pdf" },
];
