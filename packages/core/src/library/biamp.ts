import { type BrandLibrary, POWER, port, ports } from "./define";

/** TesiraFORTÉ X: same I/O across X 400 / 800 / 1600 (they differ in AEC channels: 4 / 8 / 16). */
function forteX(model: string, aec: number, price: number, source: string) {
  return {
    model, name: `Meeting room DSP, ${aec}-ch AEC, PoE+ switch`, category: "dsp" as const, price, powerW: 150,
    ports: [
      ...ports(2, "Mic/Line IN", "analog_audio", "in"), ...ports(2, "Line OUT", "analog_audio", "out"),
      port("USB-B", "usb", "bidirectional"), port("LAN (AVB, Dante)", "dante", "bidirectional"),
      ...ports(4, "PoE+ OUT", "poe", "out"), port("GPIO", "control", "bidirectional"), POWER,
    ],
    source,
  };
}

export const BIAMP: BrandLibrary = {
  brand: "Biamp",
  code: "BIAMP",
  checked: "2026-12-18",
  entries: [
    forteX("TesiraFORTE X 400", 4, 3000, "https://downloads.biamp.com/assets/docs/default-source/data-sheets/biamp_data_sheet_tesiraforte-x400-dsp_nov25.pdf"),
    forteX("TesiraFORTE X 800", 8, 4000, "https://downloads.biamp.com/assets/docs/default-source/data-sheets/biamp_data_sheet_tesiraforte-x-800-dsp_nov25.pdf"),
    forteX("TesiraFORTE X 1600", 16, 5500, "https://downloads.biamp.com/stage-assets/docs/default-source/data-sheets/biamp_data_sheet_tesiraforte_x1600_feb22.pdf"),
    { model: "Parle TCM-XA", name: "Beamtracking ceiling microphone with 2-ch amplifier", category: "microphone", price: 2200,
      ports: [
        port("Network (PoE+, AVB)", "ethernet", "bidirectional"), port("Expander mic", "other", "out"),
        ...ports(2, "Speaker OUT", "speaker", "out"),
      ],
      source: "https://downloads.biamp.com/assets/docs/default-source/data-sheets/biamp_data_sheet_parle_tcm-xa_nov25b.pdf" },
    { model: "Desono C-IC6", name: '6.5" ceiling loudspeaker, 8 ohm', category: "speaker", price: 250,
      ports: [port("SPK IN", "speaker", "in")],
      source: "https://downloads.biamp.com/assets/docs/default-source/data-sheets/biamp_data_sheet_desono_c_ic6_april23.pdf" },
    { model: "Parle VBC 2800", name: "Conferencing video bar, USB", category: "camera", price: 1700,
      ports: [port("USB-C", "usb", "bidirectional"), port("Audio IN 3.5 mm", "analog_audio", "in"), port("Assistive listening OUT", "analog_audio", "out"), POWER],
      source: "https://products.biamp.com/catalog/parle-vbc-2800" },
    { model: "Tesira AMP-450P", name: "4-channel PoE+ plenum amplifier, AVB", category: "speaker", price: 1100,
      ports: [port("Network (PoE+, AVB)", "ethernet", "in"), ...ports(4, "Amp OUT", "speaker", "out")],
      source: "https://downloads.biamp.com/assets/docs/default-source/data-sheets/biamp_data_sheet_tesira_amp-450p.pdf" },
  ],
};
