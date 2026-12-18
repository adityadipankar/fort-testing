import { type BrandLibrary, POWER, RS232, port, ports } from "./define";

export const YAMAHA: BrandLibrary = {
  brand: "Yamaha",
  code: "YAMAHA",
  checked: "2026-12-18",
  entries: [
    { model: "RM-CG", name: "ADECIA ceiling array microphone, Dante", category: "microphone", price: 2000, powerW: 7.2,
      ports: [port("Network (PoE, Dante)", "dante", "bidirectional")],
      source: "https://data.yamaha.com/files/download/other_assets/7/1380717/ds-rm-cg-202601-en.pdf" },
    { model: "RM-CR", name: "ADECIA remote conference processor", category: "dsp", price: 2000, powerW: 15,
      ports: [
        port("LAN 1 (PoE+, Dante)", "dante", "bidirectional"), ...ports(2, "LAN (corporate)", "ethernet", "bidirectional"),
        ...ports(2, "Mic IN", "analog_audio", "in"), port("Aux IN L", "analog_audio", "in"), port("Aux IN R", "analog_audio", "in"),
        port("Aux OUT L", "analog_audio", "out"), port("Aux OUT R", "analog_audio", "out"),
        port("SP OUT L", "analog_audio", "out"), port("SP OUT R", "analog_audio", "out"),
        port("USB (front)", "usb", "bidirectional"), port("Power 48 V DC", "power", "in"),
      ],
      source: "https://data.yamaha.com/files/download/other_assets/8/1380718/ds-rm-cr-202510-en.pdf" },
  ],
};

export const BOSE: BrandLibrary = {
  brand: "Bose Professional",
  code: "BOSE",
  checked: "2026-12-18",
  entries: [
    { model: "ControlSpace EX-1280C", name: "Conferencing DSP, 12 in / 8 out, Dante", category: "dsp", price: 4500, rackUnits: 1, powerW: 60,
      ports: [
        ...ports(12, "Mic/Line IN", "analog_audio", "in"), ...ports(8, "Line OUT", "analog_audio", "out"),
        port("AmpLink OUT", "other", "out"), port("Dante Primary", "dante", "bidirectional"), port("Dante Secondary", "dante", "bidirectional"),
        port("USB micro-B", "usb", "bidirectional"), port("USB-A", "usb", "out"), port("VoIP", "ethernet", "bidirectional"),
        port("PSTN RJ-11", "other", "bidirectional"), RS232, port("CC-16 (RS-485)", "control", "bidirectional"),
        port("GPIO", "control", "bidirectional"), port("LAN (control)", "ethernet", "bidirectional"), POWER,
      ],
      source: "https://assets.boseprofessional.com/m/75829ce8ad682e27/original/TDS_ControlSpace_EX-1280C_LTR_enUS.pdf" },
    { model: "EdgeMax EM180", name: "Ceiling loudspeaker, directional, 70/100 V or 8 ohm", category: "speaker", price: 600,
      ports: [port("SPK IN", "speaker", "in"), port("SPK THRU", "speaker", "out")],
      source: "https://assets.boseprofessional.com/m/7366bf955a0d6d50/original/tds_EdgeMax_EM180_ltr_EN.pdf" },
  ],
};

const HEX70 = "https://www.blustream.co.uk/Attachment/DownloadFile?downloadId=99";
export const BLUSTREAM: BrandLibrary = {
  brand: "Blustream",
  code: "BLU",
  checked: "2026-12-18",
  entries: [
    { model: "HEX70CS-TX", name: "HDMI 2.0 over HDBaseT transmitter, 70 m", category: "extender", price: 450,
      ports: [port("HDMI IN", "hdmi", "in"), port("HDBaseT OUT", "hdbaset", "out"), port("HDMI loop OUT", "hdmi", "out"),
        RS232, port("IR IN", "ir", "in"), port("IR OUT", "ir", "out"), port("Power 12 V DC", "power", "in")],
      source: HEX70 },
    { model: "HEX70CS-RX", name: "HDBaseT to HDMI 2.0 receiver, 70 m, audio out", category: "extender", price: 450,
      ports: [port("HDBaseT IN", "hdbaset", "in"), port("HDMI OUT", "hdmi", "out"), RS232, port("IR IN", "ir", "in"),
        port("IR OUT", "ir", "out"), port("S/PDIF OUT", "other", "out"), port("Audio OUT L", "analog_audio", "out"),
        port("Audio OUT R", "analog_audio", "out"), port("Power 12 V DC", "power", "in")],
      source: HEX70 },
  ],
};

export const SHARP_NEC: BrandLibrary = {
  brand: "Sharp NEC",
  code: "NEC",
  checked: "2026-12-18",
  entries: [
    { model: "MultiSync M551", name: '55" professional display', category: "display", price: 1500,
      ports: [
        port("DisplayPort IN", "displayport", "in"), ...ports(2, "HDMI IN", "hdmi", "in"), port("Audio OUT 3.5 mm", "analog_audio", "out"),
        port("USB", "usb", "in"), RS232, port("LAN", "ethernet", "bidirectional"), port("Remote wire IN", "ir", "in"), POWER,
      ],
      source: "https://www.sharpdisplays.eu/p/datasheet/en/datasheet/rp/M551.xhtml" },
  ],
};
