import { guessItemType, guessScreenInches } from "./itemTypeGuess";
import { LIBRARY_BRANDS, type LibraryEntry } from "./library";
import { port } from "./library/define";
import type { PortSpec } from "./model";
import { CatalogFacts, catalogKey, catalogSearchText, type CatalogProduct } from "./sharedCatalog";

/**
 * The base catalog: real products that come with Rigg, for every team (decided
 * by Aditya, 2026-12-25). Facts only, never prices.
 *
 *  - What a product is and its ports come from the starter library (library/).
 *    Its estimated prices are never read here.
 *  - Size, weight and power are below, read again from the maker's own pages.
 *    A figure the maker doesn't state, or states so it can't be told apart
 *    (sizes without saying which is height, carton weights, typical draw
 *    instead of the most), is left out and `note` says why. Never guess.
 *  - `checked` is the day the maker's page was read. Change it only when the
 *    facts were read again; people see it as "Up to date as of".
 */
interface BaseSpecs {
  brand: string;
  /** The library entry it starts from. */
  of: string;
  /** Its exact model, where the library entry covers several. */
  model?: string;
  checked: string;
  /** Where these figures are, when not on the library entry's page. */
  source?: string;
  weightKg?: number;
  /** Width, depth (front to back) and height in mm. Round things: the diameter twice. */
  size?: readonly [w: number, d: number, h: number];
  powerW?: number;
  poeDrawW?: number;
  poeBudgetW?: number;
  rackUnits?: number;
  /** Ports on the maker's page that the library entry lacks. */
  morePorts?: PortSpec[];
  /** Why something is blank, or which figure was taken. For whoever checks it next; not shown in the app. */
  note?: string;
}

const NO_MAX = "Maker gives no maximum power draw";
const NO_AXES = "Maker's page doesn't say which measure is width, depth or height";
const AUDIO_OUT = port("Audio OUT 3.5 mm", "analog_audio", "out");
const SRG_PORTS = [port("Mic/Line IN 1", "analog_audio", "in"), port("Mic/Line IN 2", "analog_audio", "in"), port("RS-422 IN", "control", "in"), port("RS-422 OUT", "control", "out")];
const DANTE_2 = [port("Network 2 (Dante)", "dante", "bidirectional")];
const WRK_NOTE = "Height and weight aren't in the text of the maker's page";

const of = (brand: string, rows: Omit<BaseSpecs, "brand">[]): BaseSpecs[] => rows.map((r) => ({ brand, ...r }));

export const BASE_SPECS: readonly BaseSpecs[] = [
  ...of("Shure", [
    { of: "MXA920", model: "MXA920-S", checked: "2026-12-25", weightKg: 5.4, size: [603.8, 603.8, 54.69], poeDrawW: 10.1 },
    { of: "MXA920", model: "MXA920-R", checked: "2026-12-25", weightKg: 5.8, size: [635.4, 635.4, 61.3], poeDrawW: 10.1 },
    { of: "MXA910", checked: "2026-12-25", weightKg: 5.3, size: [603.8, 603.8, 54.69], poeDrawW: 9 },
    { of: "MXA710-2FT", checked: "2026-12-23", weightKg: 0.91, size: [636, 60, 22.09], poeDrawW: 10 },
    { of: "MXA710-4FT", checked: "2026-12-23", weightKg: 1.67, size: [1247.76, 60, 22.09], poeDrawW: 10 },
    { of: "MXA310", checked: "2026-12-09", weightKg: 0.362, size: [134, 134, 36], poeDrawW: 4 },
    { of: "MXA902", checked: "2026-12-23", weightKg: 5.8, size: [603.8, 603.8, 56.04], poeDrawW: 24 },
    { of: "MXN5W-C", checked: "2026-12-25", weightKg: 2.95, size: [304.8, 304.8, 101.6], poeDrawW: 24, note: "24 W on PoE+, 12 W on PoE" },
    { of: "P300", checked: "2026-12-23", weightKg: 1.71, size: [210, 226, 40], poeDrawW: 17.5 },
    { of: "ANIUSB-MATRIX", checked: "2026-12-23", weightKg: 0.668, size: [140, 128, 40], poeDrawW: 6.5 },
    { of: "ANI4IN-XLR", checked: "2026-12-23", weightKg: 0.672, size: [140, 128, 40], poeDrawW: 10 },
    { of: "ANI4IN-BLOCK", checked: "2026-12-23", weightKg: 0.672, size: [140, 128, 40], poeDrawW: 10 },
    { of: "ANI4OUT-XLR", checked: "2026-11-22", weightKg: 0.663, size: [140, 128, 40], poeDrawW: 10 },
    { of: "ANI4OUT-BLOCK", checked: "2026-11-22", weightKg: 0.663, size: [140, 128, 40], poeDrawW: 10 },
    { of: "SLXD4", checked: "2026-12-25", weightKg: 0.816, size: [197, 152, 42], note: `${NO_MAX} (only 15 V, 600 mA)` },
  ]),
  ...of("Biamp", [
    { of: "TesiraFORTE X 400", checked: "2026-12-25", weightKg: 0.86, size: [206, 206, 37.3], powerW: 150, note: "PoE+ budget isn't stated, only 30 W a port" },
    { of: "TesiraFORTE X 800", checked: "2026-12-25", weightKg: 0.86, size: [206, 206, 37.3], powerW: 150, note: "PoE+ budget isn't stated, only 30 W a port" },
    { of: "TesiraFORTE X 1600", checked: "2026-12-25", weightKg: 0.86, size: [206, 206, 37.3], powerW: 150, note: "PoE+ budget isn't stated, only 30 W a port" },
    { of: "Parle TCM-XA", checked: "2026-10-25", weightKg: 1.02, note: `Weight is the microphone (0.34 kg) and its network box (0.68 kg). Two separate parts, so no one size. ${NO_MAX}, only the PoE+ class` },
    { of: "Desono C-IC6", checked: "2026-12-25", weightKg: 3.5, size: [276, 276, 151] },
    { of: "Parle VBC 2800", checked: "2026-12-25", weightKg: 4.4, size: [940, 64, 100], note: NO_MAX },
    { of: "Tesira AMP-450P", checked: "2026-12-25", weightKg: 0.7, size: [195, 120, 30], note: `${NO_MAX}, only the PoE+ class` },
  ]),
  ...of("QSC", [
    { of: "Core Nano", checked: "2026-12-25", source: "https://in.qsys.com/resource-files/productresources/dn/dsp_cores/core_nano/q_core_nano_specsheet.pdf", weightKg: 1.6, size: [220, 286.5, 43.7], note: `${NO_MAX} (40 W typical). Half a rack wide` },
    { of: "Core 110f", checked: "2026-12-25", weightKg: 5, size: [483, 282.5, 44], powerW: 120 },
    { of: "NV-32-H (Core Capable)", checked: "2026-12-25", weightKg: 1.81, size: [220, 286.6, 43.6], powerW: 57, note: "Half a rack wide" },
    { of: "I/O-8 Flex", checked: "2026-12-25", size: [220, 240, 44], poeDrawW: 25.5, rackUnits: 1, note: "Only a shipping weight is stated. Half a rack wide" },
    { of: "PTZ-IP 12x72", checked: "2026-12-25", weightKg: 1.35, size: [142, 164, 169], powerW: 12, poeDrawW: 12 },
    { of: "TSC-50-G3", checked: "2026-12-23", weightKg: 0.249, size: [141, 37.8, 81.3], note: `${NO_MAX}, only typical heat` },
    { of: "TSC-70-G3", checked: "2026-12-23", weightKg: 0.564, size: [185, 39.1, 115], note: `${NO_MAX}, only typical heat` },
    { of: "TSC-101-G3", checked: "2026-12-23", weightKg: 0.947, size: [253.2, 39.1, 158.5], note: `${NO_MAX}, only typical heat` },
    { of: "SPA-Qf 60x2", checked: "2026-12-25", source: "https://www.qsys.com/resource-files/productresources/amp/spa-q/q_rep_spa-qf_specsheet.pdf", size: [221, 286, 44], rackUnits: 1, note: `Only a shipping weight is stated. ${NO_MAX}. Half a rack wide` },
    { of: "SPA-Qf 60x4", checked: "2026-12-25", source: "https://www.qsys.com/resource-files/productresources/amp/spa-q/q_rep_spa-qf_specsheet.pdf", size: [221, 286, 44], rackUnits: 1, note: `Only a shipping weight is stated. ${NO_MAX}. Half a rack wide` },
    { of: "AD-C6T-ZB", checked: "2026-12-22", weightKg: 4.3, size: [280, 280, 237] },
    { of: "NL-C4", checked: "2026-12-22", weightKg: 1.6, size: [215, 215, 105], note: `${NO_MAX}, only the audio power` },
    { of: "NV-21-HU", checked: "2026-12-24", source: "https://www.qsys.com/resource-files/productresources/dn/nv21/q_rep_nv_21_hu_specsheet.pdf", weightKg: 0.794, poeDrawW: 40, note: NO_AXES },
  ]),
  ...of("Sennheiser", [
    { of: "TeamConnect Ceiling 2", checked: "2026-12-25", weightKg: 5.67, size: [590, 590, 43], poeDrawW: 8.8 },
    { of: "TeamConnect Ceiling Medium", checked: "2026-12-25", size: [407, 407, 46], poeDrawW: 8, note: "Round version. Weight is only given as up to 4.9 kg" },
  ]),
  ...of("Audio-Technica", [{ of: "ATND1061DAN", checked: "2026-12-25", weightKg: 1.25, size: [227.5, 227.5, 30], poeDrawW: 7 }]),
  ...of("Yamaha", [
    { of: "RM-CG", checked: "2026-10-17", weightKg: 5.6, size: [560, 560, 90], poeDrawW: 7.2 },
    { of: "RM-CR", checked: "2026-12-25", weightKg: 1.6, size: [215, 260, 44], poeDrawW: 15 },
  ]),
  ...of("Bose Professional", [
    { of: "ControlSpace EX-1280C", checked: "2026-12-24", size: [483, 282, 44], note: `Maker's weight disagrees with itself (3.6 kg, 7.3 lb). ${NO_MAX} (35 W typical)` },
    { of: "EdgeMax EM180", checked: "2026-12-25", weightKg: 10.1, size: [339, 339, 236], note: "Size of the enclosure; the grille is 390 mm square" },
  ]),
  ...of("Audinate", [
    { of: "AVIO-A-2IN-EB", checked: "2026-12-25", weightKg: 0.145, poeDrawW: 2, note: NO_AXES },
    { of: "AVIO-A-2OUT-EB", checked: "2026-12-25", weightKg: 0.145, poeDrawW: 2, note: NO_AXES },
    { of: "AVIO-A-4IN-EB", checked: "2026-12-25", weightKg: 0.18, poeDrawW: 12, morePorts: DANTE_2, note: `12 W with others daisy-chained, 2.5 W alone. ${NO_AXES}` },
    { of: "AVIO-A-4OUT-EB", checked: "2026-12-25", weightKg: 0.18, poeDrawW: 12, morePorts: DANTE_2, note: `12 W with others daisy-chained, 2.5 W alone. ${NO_AXES}` },
    { of: "AVIO-A-2IN2OUT-EB", checked: "2026-12-25", weightKg: 0.18, poeDrawW: 12, morePorts: DANTE_2, note: `12 W with others daisy-chained, 2.5 W alone. ${NO_AXES}` },
  ]),
  ...of("Logitech", [
    { of: "Rally Bar", checked: "2026-12-22", source: "https://www.logitech.com/content/dam/logitech/en/video-collaboration/pdf/rally-bar-tap-ip-bundle-datasheet.pdf", weightKg: 7.08, size: [910, 131, 164], note: NO_MAX },
    { of: "Rally Bar 2", checked: "2026-12-24", weightKg: 4.8, size: [860, 93, 97], note: NO_MAX },
    { of: "Rally Bar Mini", checked: "2026-12-21", weightKg: 4.03, size: [719, 101, 91.4], note: NO_MAX },
    { of: "Rally Bar Huddle", checked: "2026-12-24", weightKg: 1.8, size: [549.6, 76, 78.9], note: NO_MAX },
    { of: "MeetUp 2", checked: "2026-12-25", weightKg: 1.8, size: [469.2, 73, 73.3], note: NO_MAX },
    { of: "Sight", checked: "2026-12-25", weightKg: 1.5, size: [169, 169, 299], note: `Size on a table. ${NO_MAX}, only the PoE+ class` },
    { of: "Tap IP", checked: "2026-12-21", size: [244, 179, 58], note: `Weight isn't stated. ${NO_MAX}, only the PoE class` },
    { of: "Tap", checked: "2026-12-25", weightKg: 1.25, size: [244, 179, 58], note: NO_MAX },
  ]),
  ...of("Cisco", [
    { of: "Room Bar", checked: "2026-12-25", weightKg: 1.5, size: [534, 64, 82], powerW: 86 },
    { of: "Room Bar Pro", checked: "2026-12-25", weightKg: 4.47, size: [960, 90, 110], note: `${NO_MAX} (20 W average)` },
    { of: "Board Pro 55 G2", checked: "2026-12-25", weightKg: 40, note: `Size is only given for the package. ${NO_MAX}` },
    { of: "Board Pro 75 G2", checked: "2026-12-25", weightKg: 72, note: `Size is only given for the package. ${NO_MAX}` },
  ]),
  ...of("Poly", [{ of: "Studio X52", checked: "2026-12-22", weightKg: 2.54, powerW: 25, note: NO_AXES }]),
  ...of("Yealink", [
    { of: "MeetingBar A40", checked: "2026-12-25", size: [650, 62, 80], note: `Only a carton weight is stated. ${NO_MAX}` },
    { of: "UVC86", checked: "2026-12-25", size: [210, 155.6, 157.6], note: `Only a carton weight is stated. ${NO_MAX}` },
  ]),
  ...of("Neat", [
    { of: "Bar Pro", checked: "2026-12-25", weightKg: 3.1, size: [890, 80, 80], powerW: 17, note: "Power is the top of the range in a call" },
    { of: "Board Pro", checked: "2026-12-25", weightKg: 50, size: [1470, 91, 915], powerW: 135, note: "Size and weight with the wall mount. Power is in a call" },
    { of: "Pad", checked: "2026-12-25", weightKg: 0.52, size: [198, 127, 42], note: NO_MAX },
  ]),
  ...of("LG", [
    { of: "43UH5N-E", checked: "2026-12-25", weightKg: 11.1, size: [963, 29.7, 556.2], powerW: 120 },
    { of: "49UH5N-E", checked: "2026-12-25", weightKg: 13.6, size: [1095.6, 29.7, 630.8], powerW: 140 },
    { of: "55UH5N-E", checked: "2026-12-25", weightKg: 16.1, size: [1231.4, 29.7, 707.2], powerW: 160 },
    { of: "65UH5N-E", checked: "2026-12-25", weightKg: 24.2, size: [1450.3, 29.7, 830.3], powerW: 200 },
  ]),
  ...of("Sony", [
    { of: "FW-55BZ40L", checked: "2026-12-25", weightKg: 15.8, size: [1243, 71, 721], powerW: 201, note: "Without stand" },
    { of: "FW-65BZ40L", checked: "2026-12-25", weightKg: 21.4, size: [1462, 71, 842], powerW: 229, note: "Without stand" },
    { of: "FW-75BZ40L", checked: "2026-12-25", weightKg: 31.5, size: [1686, 72, 969], powerW: 299, note: "Without stand" },
    { of: "FW-85BZ40L", checked: "2026-12-25", weightKg: 44.5, size: [1899, 71, 1089], powerW: 373, note: "Without stand" },
    { of: "SRG-X400", checked: "2026-12-25", source: "https://pro.sony/en_CA/pdf/srg-x400", weightKg: 1.8, size: [158.4, 200.2, 177.5], powerW: 25.5, poeDrawW: 25.5, morePorts: SRG_PORTS },
    { of: "SRG-X120", checked: "2026-12-25", source: "https://pro.sony/en_DO/pdf/srg-x120", weightKg: 1.8, size: [158.4, 200.2, 177.5], powerW: 25.5, poeDrawW: 25.5, morePorts: SRG_PORTS },
  ]),
  ...of("Sharp NEC", [{ of: "MultiSync M551", checked: "2026-12-25", weightKg: 26.4, size: [1239.6, 61.1, 713], note: `${NO_MAX} (110 W as shipped)` }]),
  ...of("BenQ", [
    { of: "RP6504", checked: "2026-12-25", weightKg: 40.6, size: [1488.4, 117.7, 937.6], note: `${NO_MAX} (95 W typical)` },
    { of: "RP7504", checked: "2026-12-25", weightKg: 52.2, size: [1709.4, 117.7, 1060.8], note: `${NO_MAX} (109.3 W typical)` },
    { of: "RP8604", checked: "2026-12-25", weightKg: 64.7, size: [1957, 117.7, 1200.5], note: `${NO_MAX} (164.4 W typical)` },
  ]),
  ...of("Epson", [
    { of: "EB-PU2010B", checked: "2026-12-24", weightKg: 16.8, size: [545, 436, 164], powerW: 559, note: "Weight without a lens isn't told apart" },
    { of: "EB-L890E", checked: "2026-12-25", source: "https://files.support.epson.com/docid/cpd6/cpd65465/EN/Appendix/Reference/EBL890E/general_specifications_ebl890e.html", weightKg: 9.5, size: [440, 304, 122], powerW: 470 },
  ]),
  ...of("Panasonic", [
    { of: "PT-REZ80", checked: "2026-12-23", weightKg: 28.7, size: [498, 648, 212], powerW: 730, note: "With the supplied lens" },
    { of: "PT-REZ10", checked: "2026-12-23", weightKg: 28.7, size: [498, 648, 212], powerW: 840, note: "With the supplied lens" },
    { of: "PT-REZ12", checked: "2026-12-23", weightKg: 28.7, size: [498, 648, 212], powerW: 995, note: "With the supplied lens" },
  ]),
  ...of("Optoma", [{ of: "ZU820T", checked: "2026-12-25", weightKg: 14, size: [486, 432.5, 176], powerW: 520 }]),
  ...of("Barco", [{ of: "ClickShare CX-50 Gen2", checked: "2026-12-25", weightKg: 0.9, size: [200, 202, 39], powerW: 50 }]),
  ...of("Lightware", [
    { of: "UCX-4x3-HC40", checked: "2026-12-24", size: [246, 150, 26], note: `Weight isn't stated. ${NO_MAX}, only a 160 W power supply` },
    { of: "HDMI-TPS-TX97", checked: "2026-12-25", weightKg: 0.33, size: [100.4, 100.4, 26], note: "Power is only stated for the receiver" },
    { of: "HDMI-TPS-RX97", checked: "2026-12-25", weightKg: 0.33, size: [100.4, 100.4, 26], powerW: 6.1 },
    { of: "HDMI20-OPTC-TX220-Pro", checked: "2026-12-25", rackUnits: 1, note: "Weight, power and size in mm aren't stated. Half a rack wide" },
  ]),
  ...of("Kramer", [{ of: "VS-44H2", checked: "2026-12-25", weightKg: 1.4, size: [436.4, 237.2, 43.6], note: `${NO_MAX} in watts (54 VA)` }]),
  ...of("Blustream", [
    { of: "HEX70CS-TX", checked: "2026-12-25", size: [143, 134, 22], note: `Only the kit's shipping weight is stated. ${NO_MAX}` },
    { of: "HEX70CS-RX", checked: "2026-12-25", size: [113, 124, 22], note: `Only the kit's shipping weight is stated. ${NO_MAX}` },
  ]),
  ...of("Netgear", [
    { of: "M4250-10G2F-PoE+", checked: "2026-12-25", weightKg: 2.85, size: [440, 200, 43.2], powerW: 163.9, poeBudgetW: 125, note: "Power is with full PoE load" },
    { of: "M4250-26G4F-PoE+", checked: "2026-12-25", weightKg: 4.3, size: [440, 257, 43.2], powerW: 401, poeBudgetW: 300, note: "Power is with full PoE load" },
    { of: "M4250-40G8F-PoE+", checked: "2026-12-25", weightKg: 5.85, size: [440, 400, 43.2], powerW: 624.8, poeBudgetW: 480, note: "Power is with full PoE load" },
  ]),
  ...of("PTZOptics", [
    { of: "Move 4K 12X", checked: "2026-12-25", weightKg: 1.47, size: [141.5, 169, 201], morePorts: [AUDIO_OUT], note: `${NO_MAX} in watts (1 A)` },
    { of: "Move 4K 20X", checked: "2026-12-25", weightKg: 1.47, size: [141.5, 169, 201], morePorts: [AUDIO_OUT], note: `${NO_MAX} in watts (1 A)` },
    { of: "Move 4K 30X", checked: "2026-12-25", weightKg: 2, size: [170, 181, 228], morePorts: [AUDIO_OUT], note: `${NO_MAX} in watts (1 A)` },
  ]),
  ...of("BirdDog", [
    { of: "P400", checked: "2026-12-25", weightKg: 2.7, powerW: 26.8, poeDrawW: 26.8, morePorts: [AUDIO_OUT, port("Genlock", "other", "in")], note: NO_AXES },
  ]),
  ...of("Marshall", [{ of: "CV730-NDI", checked: "2026-12-25", source: "https://marshall-usa.com/pdf/CV730-NDI-manual.pdf", weightKg: 3, size: [188, 232, 189], note: `${NO_MAX}, only the PoE++ class` }]),
  ...of("Middle Atlantic", [
    { of: "WRK-37-32", checked: "2026-12-25", note: WRK_NOTE },
    { of: "WRK-40-32", checked: "2026-12-25", note: WRK_NOTE },
    { of: "WRK-44-27", checked: "2026-12-25", note: WRK_NOTE },
    { of: "WRK-44-32", checked: "2026-12-25", note: WRK_NOTE },
  ]),
];

/**
 * Brands whose website terms forbid collecting or reusing their product data.
 * Their products stay out of the Rigg catalog until the maker permits it or a
 * lawyer clears it (Aditya, 2026-12-26). Take a brand off this list to show
 * them again. Copies that teams already added are theirs and don't change.
 */
export const HELD_BRANDS: ReadonlySet<string> = new Set(["QSC", "Logitech", "Biamp", "Sony", "Neat", "Bose Professional", "Epson"]);

/** A Rigg catalog product that comes with Rigg. */
export interface BaseProduct extends CatalogProduct {
  base: true;
  name: string;
  /** For whoever checks it next (see BaseSpecs). */
  note?: string;
}

const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

function baseProduct(s: BaseSpecs, e: LibraryEntry): BaseProduct {
  const model = s.model ?? e.model;
  const [widthMm, depthMm, heightMm] = s.size ?? [];
  const named = { id: "", name: e.name, category: e.category };
  // Only what is set: a catalog fact is either there or not.
  const facts = CatalogFacts.parse(
    Object.fromEntries(
      Object.entries({
        brand: s.brand,
        model,
        category: e.category,
        itemType: guessItemType(named),
        screenInches: e.category === "display" ? guessScreenInches(named) : undefined,
        ports: e.ports.length || s.morePorts ? [...e.ports, ...(s.morePorts ?? [])] : undefined,
        rackUnits: s.rackUnits ?? e.rackUnits,
        capacityU: e.capacityU,
        powerW: s.powerW,
        poeDrawW: s.poeDrawW,
        poeBudgetW: s.poeBudgetW,
        weightKg: s.weightKg,
        widthMm,
        depthMm,
        heightMm,
        source: { url: s.source ?? e.source, checked: s.checked },
      }).filter(([, v]) => v !== undefined),
    ),
  );
  return { id: `base_${slug(s.brand)}_${slug(model)}`, base: true, name: e.name, facts, status: "confirmed", unconfirmed: [], differs: [], updatedAt: `${s.checked}T00:00:00.000Z`, ...(s.note ? { note: s.note } : {}) };
}

const byName = (a: BaseProduct, b: BaseProduct) => a.facts.brand.toLowerCase().localeCompare(b.facts.brand.toLowerCase()) || a.facts.model.localeCompare(b.facts.model);

/** Every product that comes with Rigg, by brand and model, without the held brands. */
export const BASE_CATALOG: readonly BaseProduct[] = BASE_SPECS.filter((s) => !HELD_BRANDS.has(s.brand)).map((s) => {
  const entry = LIBRARY_BRANDS.find((b) => b.brand === s.brand)?.entries.find((e) => e.model === s.of);
  if (!entry) throw new Error(`No library entry for ${s.brand} ${s.of}`);
  return baseProduct(s, entry);
}).sort(byName);

/** Which products the base catalog already covers, as catalogKey. */
export const BASE_KEYS: readonly string[] = BASE_CATALOG.map((p) => catalogKey(p.facts.brand, p.facts.model));

const BY_ID = new Map(BASE_CATALOG.map((p) => [p.id, p]));
export const baseCatalogProduct = (id: string): BaseProduct | undefined => BY_ID.get(id);

const TEXT = new Map(BASE_CATALOG.map((p) => [p.id, `${catalogSearchText(p.facts)} ${p.name.toLowerCase()}`]));

/** Base products with every one of `words` (lower case) in their brand, model, type or name. */
export function searchBaseCatalog(words: readonly string[], category?: string): BaseProduct[] {
  return BASE_CATALOG.filter((p) => (!category || p.facts.category === category) && words.every((w) => TEXT.get(p.id)!.includes(w)));
}
