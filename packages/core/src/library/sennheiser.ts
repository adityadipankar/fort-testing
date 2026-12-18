import { type BrandLibrary, port } from "./define";

export const SENNHEISER: BrandLibrary = {
  brand: "Sennheiser",
  code: "SENN",
  checked: "2026-12-18",
  entries: [
    { model: "TeamConnect Ceiling 2", name: "Ceiling array microphone, Dante", category: "microphone", price: 4500, powerW: 8.8,
      ports: [
        port("LAN (PoE, control)", "poe", "in"), port("Dante Primary", "dante", "bidirectional"), port("Dante Secondary", "dante", "bidirectional"),
        port("Analog OUT", "analog_audio", "out"),
      ],
      source: "https://sennheiser.com/globalassets/digizuite/47381-en-product-specification-teamconnect-ceiling-2.pdf" },
    { model: "TeamConnect Ceiling Medium", name: "Ceiling array microphone, Dante, daisy-chain", category: "microphone", price: 2000, powerW: 8,
      ports: [
        port("PoE IN (control, Dante)", "dante", "bidirectional"), port("PoE OUT (daisy-chain)", "poe", "out"),
        port("Analog OUT", "analog_audio", "out"),
      ],
      source: "https://www.sennheiser.com/globalassets/digizuite/51225-en-teamconnect-ceiling-medium-specification-v.1.5-en.pdf" },
  ],
};
