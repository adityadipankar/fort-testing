import { Product, RoomDesign, type ProductInput, type RoomDesignInput } from "./model";

/**
 * Sample catalog for the demo. Brands and models are real product lines used
 * in the Figma mockups; prices are ILLUSTRATIVE placeholders, not quotes.
 */
const SAMPLE_PRODUCTS_INPUT: ProductInput[] = [
  {
    id: "prd_nec_p501", sku: "NEC-P501", brand: "NEC", model: "P501", name: "65\" flat panel display", category: "display",
    unitPrice: { amount: 249000, currency: "USD" },
    ports: [
      { name: "HDMI 1", signal: "hdmi", direction: "in" },
      { name: "HDMI 2", signal: "hdmi", direction: "in" },
      { name: "LAN 1", signal: "ethernet", direction: "bidirectional" },
      { name: "CEC 1", signal: "cec", direction: "out" },
      { name: "RS232 1", signal: "rs232", direction: "in" },
    ],
  },
  {
    id: "prd_aver_cam310", sku: "AVER-CAM-PTZ310", brand: "AVer", model: "CAM-PTZ310", name: "PTZ camera", category: "camera",
    unitPrice: { amount: 189000, currency: "USD" },
    ports: [
      { name: "PoE 1", signal: "poe", direction: "in" },
      { name: "USB 1", signal: "usb", direction: "out" },
      { name: "NDI 1", signal: "ndi", direction: "out" },
    ],
  },
  {
    id: "prd_ubnt_u7pro", sku: "UBNT-U7-PRO", brand: "Ubiquiti", model: "U7 Pro", name: "Wi-Fi 7 access point", category: "wireless_ap",
    unitPrice: { amount: 18900, currency: "USD" },
    ports: [{ name: "LAN 1", signal: "poe", direction: "in" }],
  },
  {
    id: "prd_legrand_441", sku: "LEGR-441", brand: "Legrand", model: "LEGR-441", name: "Floor box", category: "floor_box",
    unitPrice: { amount: 42000, currency: "USD" },
    ports: [
      { name: "HDMI 1", signal: "hdmi", direction: "in" },
      { name: "LAN 1", signal: "ethernet", direction: "bidirectional" },
      { name: "OUT 1", signal: "hdmi", direction: "out" },
      { name: "OUT 2", signal: "hdmi", direction: "out" },
    ],
  },
  {
    id: "prd_legrand_2211", sku: "LEGR-2211", brand: "Legrand", model: "LEGR-2211", name: "Floor core", category: "floor_box",
    unitPrice: { amount: 31000, currency: "USD" },
    ports: [
      { name: "PWR 1", signal: "power", direction: "in" },
      { name: "OUT 1", signal: "power", direction: "out" },
    ],
  },
  {
    id: "prd_epson_eb2247u", sku: "EPSON-EB-2247U", brand: "Epson", model: "EB-2247U", name: "4,200 lm laser projector", category: "projector",
    unitPrice: { amount: 139000, currency: "USD" },
    ports: [
      { name: "HDBT 1", signal: "hdbaset", direction: "in" },
      { name: "LAN 1", signal: "ethernet", direction: "bidirectional" },
      { name: "RS232 1", signal: "rs232", direction: "in" },
    ],
  },
  {
    id: "prd_bosch_lb0606", sku: "BOSCH-LB0606", brand: "Bosch", model: "LB0606", name: "Ceiling speaker", category: "speaker",
    unitPrice: { amount: 9500, currency: "USD" },
    ports: [{ name: "SPK 1", signal: "speaker", direction: "in" }],
  },
  {
    id: "prd_shure_mxa910", sku: "SHURE-MXA910", brand: "Shure", model: "MXA910", name: "Ceiling mic array", category: "microphone",
    unitPrice: { amount: 349000, currency: "USD" },
    ports: [
      { name: "PoE 1", signal: "poe", direction: "in" },
      { name: "DANTE 1", signal: "dante", direction: "out" },
    ],
  },
  {
    id: "prd_biamp_tf400", sku: "BIAMP-TESIRAFORTE-X-400", brand: "Biamp", model: "TesiraFORTÉ X 400", name: "Audio DSP", category: "dsp",
    unitPrice: { amount: 279000, currency: "USD" }, rackUnits: 1,
    ports: [
      { name: "IN 1", signal: "analog_audio", direction: "in" },
      { name: "IN 2", signal: "analog_audio", direction: "in" },
      { name: "IN 3", signal: "cec", direction: "in" },
      { name: "IN 4", signal: "analog_audio", direction: "in" },
      { name: "OUT 1", signal: "speaker", direction: "out" },
      { name: "OUT 2", signal: "speaker", direction: "out" },
      { name: "DANTE 1", signal: "dante", direction: "bidirectional" },
      { name: "LAN 1", signal: "ethernet", direction: "bidirectional" },
    ],
  },
  {
    id: "prd_extron_dxp84", sku: "EXTRON-DXP-84-HD-4K", brand: "Extron", model: "DXP 84 HD 4K", name: "8x4 HDMI matrix switcher", category: "switcher",
    unitPrice: { amount: 589000, currency: "USD" }, rackUnits: 2,
    ports: [
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ name: `IN ${n}`, signal: "hdmi" as const, direction: "in" as const })),
      ...[1, 2, 3, 4].map((n) => ({ name: `OUT ${n}`, signal: "hdmi" as const, direction: "out" as const })),
      { name: "LAN 1", signal: "ethernet", direction: "bidirectional" },
    ],
  },
  {
    id: "prd_netgear_m4250", sku: "NETGEAR-M4250-10G2F", brand: "Netgear", model: "M4250-10G2F-PoE+", name: "AV network switch", category: "network",
    unitPrice: { amount: 99000, currency: "USD" }, rackUnits: 1,
    ports: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => ({ name: `P${n}`, signal: "poe" as const, direction: "bidirectional" as const })),
  },
  {
    id: "prd_midatl_ptrk1426", sku: "MIDATL-PTRK-1426", brand: "Middle Atlantic", model: "PTRK-1426", name: "18U portable rack", category: "rack",
    unitPrice: { amount: 89000, currency: "USD" }, capacityU: 18,
  },
  {
    id: "prd_extron_hdmipro12", sku: "EXTRON-HDMI-PRO-12", brand: "Extron", model: "HDMI PRO/12", name: "HDMI Pro cable, 12 ft", category: "cable",
    unitPrice: { amount: 8900, currency: "USD" }, cableSignal: "hdmi",
  },
  {
    id: "prd_belden_9536", sku: "BELDEN-9536", brand: "Belden", model: "9536", name: "Multi-conductor control cable", category: "cable",
    unitPrice: { amount: 450, currency: "USD" }, priceUnit: "meter", cableSignal: "other",
  },
  {
    id: "prd_belden_cat6a", sku: "BELDEN-10GXS12", brand: "Belden", model: "10GXS12", name: "Cat 6A cable", category: "cable",
    unitPrice: { amount: 180, currency: "USD" }, priceUnit: "meter", cableSignal: "ethernet",
  },
  {
    id: "prd_belden_5000ue", sku: "BELDEN-5000UE", brand: "Belden", model: "5000UE", name: "12 AWG speaker cable", category: "cable",
    unitPrice: { amount: 260, currency: "USD" }, priceUnit: "meter", cableSignal: "speaker",
  },
  // Alternatives, so engineering has a choice in each category (illustrative prices).
  {
    id: "prd_samsung_qm65b", sku: "SAMSUNG-QM65B", brand: "Samsung", model: "QM65B", name: "65\" 4K display", category: "display",
    unitPrice: { amount: 189000, currency: "USD" },
    ports: [
      { name: "HDMI 1", signal: "hdmi", direction: "in" },
      { name: "HDMI 2", signal: "hdmi", direction: "in" },
      { name: "LAN 1", signal: "ethernet", direction: "bidirectional" },
      { name: "RS232 1", signal: "rs232", direction: "in" },
    ],
  },
  {
    id: "prd_lg_65ul3j", sku: "LG-65UL3J-B", brand: "LG", model: "65UL3J-B", name: "65\" UHD signage", category: "display",
    unitPrice: { amount: 164000, currency: "USD" },
    ports: [
      { name: "HDMI 1", signal: "hdmi", direction: "in" },
      { name: "HDMI 2", signal: "hdmi", direction: "in" },
      { name: "LAN 1", signal: "ethernet", direction: "bidirectional" },
    ],
  },
  {
    id: "prd_sony_fw75bz40h", sku: "SONY-FW-75BZ40H", brand: "Sony", model: "FW-75BZ40H", name: "75\" Bravia pro display", category: "display",
    unitPrice: { amount: 378000, currency: "USD" },
    ports: [
      { name: "HDMI 1", signal: "hdmi", direction: "in" },
      { name: "HDMI 2", signal: "hdmi", direction: "in" },
      { name: "LAN 1", signal: "ethernet", direction: "bidirectional" },
      { name: "RS232 1", signal: "rs232", direction: "in" },
    ],
  },
  {
    id: "prd_bosch_autodome", sku: "BOSCH-AUTODOME-IP", brand: "Bosch", model: "AUTODOME IP", name: "PTZ camera", category: "camera",
    unitPrice: { amount: 110000, currency: "USD" },
    ports: [
      { name: "PoE 1", signal: "poe", direction: "in" },
      { name: "NDI 1", signal: "ndi", direction: "out" },
    ],
  },
  {
    id: "prd_cisco_c9120", sku: "CISCO-C9120AXI", brand: "Cisco", model: "C9120AXI", name: "Wi-Fi 6 access point", category: "wireless_ap",
    unitPrice: { amount: 32000, currency: "USD" },
    ports: [{ name: "LAN 1", signal: "poe", direction: "in" }],
  },
  {
    id: "prd_epson_ebl520u", sku: "EPSON-EB-L520U", brand: "Epson", model: "EB-L520U", name: "5,200 lm laser projector", category: "projector",
    unitPrice: { amount: 290000, currency: "USD" },
    ports: [
      { name: "HDMI 1", signal: "hdmi", direction: "in" },
      { name: "HDBT 1", signal: "hdbaset", direction: "in" },
      { name: "LAN 1", signal: "ethernet", direction: "bidirectional" },
    ],
  },
  {
    id: "prd_qsc_spa4100", sku: "QSC-SPA4-100", brand: "QSC", model: "SPA4-100", name: "4-channel power amplifier", category: "speaker",
    unitPrice: { amount: 78000, currency: "USD" }, rackUnits: 1,
    ports: [
      { name: "IN 1", signal: "analog_audio", direction: "in" },
      { name: "IN 2", signal: "analog_audio", direction: "in" },
      { name: "OUT 1", signal: "speaker", direction: "out" },
      { name: "OUT 2", signal: "speaker", direction: "out" },
      { name: "OUT 3", signal: "speaker", direction: "out" },
      { name: "OUT 4", signal: "speaker", direction: "out" },
    ],
  },
  {
    id: "prd_cisco_c9200", sku: "CISCO-C9200-24P", brand: "Cisco", model: "Catalyst 9200-24P", name: "24-port PoE+ switch", category: "network",
    unitPrice: { amount: 185000, currency: "USD" }, rackUnits: 1,
    ports: Array.from({ length: 12 }, (_, i) => ({ name: `P${i + 1}`, signal: "poe" as const, direction: "bidirectional" as const })),
  },
];

export const SAMPLE_PRODUCTS: Product[] = SAMPLE_PRODUCTS_INPUT.map((p) => Product.parse(p));

/**
 * Demo design matching the Figma mockups: Frankfurt HQ Refit / Conference Room 4.02.
 * Port ids are "<object>:<port name>" so the sample stays readable.
 */
function ports(productId: string, objectId: string) {
  const product = SAMPLE_PRODUCTS.find((p) => p.id === productId);
  if (!product) throw new Error(productId);
  return product.ports.map((p) => ({ ...p, id: `${objectId}:${p.name}` }));
}

const SAMPLE_DESIGN_INPUT: RoomDesignInput = {
  sketch: {
    shapes: [
      { id: "shp_north", kind: "polygon", closed: true, label: "North Wall",
        points: [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 800 }, { x: 4800, y: 800 }, { x: 4800, y: 2600 }, { x: 0, y: 2600 }],
        edgeLengthsMm: { "0": 6000, "5": 2600 } },
      { id: "shp_floor", kind: "rectangle", label: "Floor", points: [{ x: 0, y: 3400 }, { x: 6000, y: 6000 }] },
      { id: "shp_ceiling", kind: "rectangle", label: "Ceiling", points: [{ x: 0, y: 6800 }, { x: 6000, y: 9400 }] },
      { id: "shp_table", kind: "rectangle", label: "Conference Table", points: [{ x: 1600, y: 4200 }, { x: 4400, y: 5200 }] },
    ],
    fixtures: [
      { id: "fx_door", kind: "door", position: { x: 5800, y: 3400 }, rotationDeg: 90, widthMm: 1000 },
      { id: "fx_window", kind: "window", position: { x: 3000, y: 6000 }, rotationDeg: 0, widthMm: 1200 },
    ],
    annotations: [{ id: "an_1", kind: "info", position: { x: 300, y: 2300 }, text: "Existing conduit behind north wall" }],
  },
  areas: [
    { id: "ar_north", name: "North Wall", kind: "wall", shapeId: "shp_north" },
    { id: "ar_floor", name: "Floor", kind: "floor", shapeId: "shp_floor" },
    { id: "ar_ceiling", name: "Ceiling", kind: "ceiling", shapeId: "shp_ceiling" },
    { id: "ar_table", name: "Conference Table", kind: "table", shapeId: "shp_table" },
  ],
  objects: [
    { id: "ob_fp01", ref: "FP-01", name: "Flat Panel Display", objectType: "flat_panel_display", mount: "wall", heightAffMm: 1200,
      placement: { kind: "area", areaId: "ar_north", position: { x: 2400, y: 1600 } }, productId: "prd_nec_p501", ports: ports("prd_nec_p501", "ob_fp01") },
    { id: "ob_ca01", ref: "CA-01", name: "PTZ Camera", objectType: "ptz_camera", mount: "wall", heightAffMm: 1900,
      placement: { kind: "area", areaId: "ar_north", position: { x: 600, y: 500 } }, productId: "prd_aver_cam310", ports: ports("prd_aver_cam310", "ob_ca01") },
    { id: "ob_ap01", ref: "AP-01", name: "Wireless AP", objectType: "wireless_ap", mount: "wall",
      placement: { kind: "area", areaId: "ar_north", position: { x: 4300, y: 500 } } },
    { id: "ob_fb01", ref: "FB-01", name: "Floor Box", objectType: "floor_box", mount: "floor",
      placement: { kind: "area", areaId: "ar_floor", position: { x: 3600, y: 4700 } }, productId: "prd_legrand_441", ports: ports("prd_legrand_441", "ob_fb01") },
    { id: "ob_fc01", ref: "FC-01", name: "Floor Core", objectType: "floor_core", mount: "floor",
      placement: { kind: "area", areaId: "ar_floor", position: { x: 900, y: 4700 } }, productId: "prd_legrand_2211", ports: ports("prd_legrand_2211", "ob_fc01") },
    { id: "ob_pr01", ref: "PR-01", name: "Projector", objectType: "projector", mount: "ceiling",
      placement: { kind: "area", areaId: "ar_ceiling", position: { x: 3000, y: 8100 } }, productId: "prd_epson_eb2247u", ports: ports("prd_epson_eb2247u", "ob_pr01") },
    { id: "ob_sp01", ref: "SP-01", name: "Ceiling Speaker", objectType: "ceiling_speaker", mount: "ceiling", bomQuantity: 4,
      placement: { kind: "area", areaId: "ar_ceiling", position: { x: 5000, y: 8100 } }, productId: "prd_bosch_lb0606", ports: ports("prd_bosch_lb0606", "ob_sp01") },
    { id: "ob_mi01", ref: "MI-01", name: "Ceiling Mic Array", objectType: "ceiling_mic_array", mount: "ceiling",
      placement: { kind: "area", areaId: "ar_ceiling", position: { x: 1000, y: 8100 } }, productId: "prd_shure_mxa910", ports: ports("prd_shure_mxa910", "ob_mi01") },
    { id: "ob_ds01", ref: "DS-01", name: "DSP", objectType: "dsp", mount: "rack",
      placement: { kind: "rack", rackId: "rk_01", startU: 17 }, productId: "prd_biamp_tf400", ports: ports("prd_biamp_tf400", "ob_ds01") },
    { id: "ob_mx01", ref: "MX-01", name: "Matrix Switcher", objectType: "matrix_switcher", mount: "rack",
      placement: { kind: "rack", rackId: "rk_01", startU: 14 }, productId: "prd_extron_dxp84", ports: ports("prd_extron_dxp84", "ob_mx01") },
    { id: "ob_sw01", ref: "SW-01", name: "Network Switch", objectType: "network_switch", mount: "rack",
      placement: { kind: "rack", rackId: "rk_01", startU: 12 }, productId: "prd_netgear_m4250", ports: ports("prd_netgear_m4250", "ob_sw01") },
  ],
  racks: [{ id: "rk_01", ref: "RK-01", name: "Main Rack", productId: "prd_midatl_ptrk1426", sizeU: 18, location: "AV closet" }],
  connections: [
    { id: "cn_1", from: { objectId: "ob_fb01", portId: "ob_fb01:OUT 2" }, to: { objectId: "ob_fp01", portId: "ob_fp01:HDMI 1" },
      cable: { productId: "prd_extron_hdmipro12", lengthM: 3.6 } },
    { id: "cn_2", from: { objectId: "ob_sw01", portId: "ob_sw01:P12" }, to: { objectId: "ob_fp01", portId: "ob_fp01:LAN 1" },
      cable: { productId: "prd_belden_cat6a", lengthM: 22 } },
    { id: "cn_3", from: { objectId: "ob_fp01", portId: "ob_fp01:CEC 1" }, to: { objectId: "ob_ds01", portId: "ob_ds01:IN 3" },
      cable: { productId: "prd_belden_9536", lengthM: 18.2 } },
    { id: "cn_4", from: { objectId: "ob_sw01", portId: "ob_sw01:P1" }, to: { objectId: "ob_mi01", portId: "ob_mi01:PoE 1" },
      cable: { productId: "prd_belden_cat6a", lengthM: 15 } },
    { id: "cn_5", from: { objectId: "ob_ds01", portId: "ob_ds01:OUT 1" }, to: { objectId: "ob_sp01", portId: "ob_sp01:SPK 1" },
      cable: { productId: "prd_belden_5000ue", lengthM: 30 } },
    { id: "cn_6", from: { objectId: "ob_sw01", portId: "ob_sw01:P2" }, to: { objectId: "ob_ca01", portId: "ob_ca01:PoE 1" } },
  ],
  comments: [
    { id: "cm_1", target: { kind: "canvas", pinned: true, position: { x: 320, y: 584 }, areaId: "ar_north" }, author: "Site survey", text: "Client IT to confirm AP model", createdAt: "2026-07-28T09:30:00.000Z" },
    { id: "cm_2", target: { kind: "canvas", pinned: true, position: { x: 236, y: 64 }, areaId: "ar_north" }, author: "Priya Shah", text: "Can the display move 300 mm left? The door swing clips it.", createdAt: "2026-07-29T10:00:00.000Z" },
    { id: "cm_3", parentId: "cm_2", target: { kind: "canvas", pinned: true, position: { x: 236, y: 64 }, areaId: "ar_north" }, author: "Site survey", text: "Checked on site: yes, the backing board runs the full wall.", createdAt: "2026-07-29T11:20:00.000Z" },
  ],
};

export function sampleDesign(): RoomDesign {
  return RoomDesign.parse(structuredClone(SAMPLE_DESIGN_INPUT));
}
