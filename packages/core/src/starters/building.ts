import { RACK, type StarterSpec } from "../starterBuilder";

/** Systems that run across a whole building. */
export const BUILDING_STARTERS: StarterSpec[] = [
  {
    id: "digital-signage-network",
    name: "Digital signage network",
    group: "building",
    description: "Lobby, elevator, cafeteria and meeting room signs from one server",
    size: [30000, 18000],
    runM: 45,
    rackName: "Signage rack",
    rackLocation: "Comms room",
    build: (b) => {
      const server = b.add("server_1u", RACK, { name: "Signage content server", ref: "SV" });
      const router = b.add("router_firewall", RACK);
      const sw = b.add("poe_switch_24", RACK);
      const places: [string, string, number][] = [["Main lobby", "display_86", 2], ["Elevator lobby", "display_43", 2], ["Cafeteria", "display_65", 3]];
      places.forEach(([name, type, count], i) => {
        const area = b.area(name, "wall", [0.04 + i * 0.325, 0.08, 0.27, 0.12]);
        b.many(count, type, area, { name: `${name} display` }).forEach((d, k) => {
          const player = b.add("digital_signage_player", area, { name: `${name} player ${k + 1}` });
          b.link(player, "HDMI OUT", d, "HDMI IN");
          b.net(sw, player);
        });
      });
      const rooms = b.area("Meeting room doors", "wall", [0.04, 0.44, 0.92, 0.12]);
      b.net(sw, ...b.many(6, "room_scheduler", rooms, { name: "Room booking sign" }));
      const wayfinding = b.area("Wayfinding", "floor", [0.12, 0.7, 0.3, 0.2]);
      const kiosk = b.add("display_65_touch", wayfinding, { name: "Wayfinding kiosk" });
      const kioskPc = b.add("room_pc", wayfinding, { name: "Kiosk PC" });
      const office = b.area("Communications office", "table", [0.58, 0.7, 0.3, 0.2]);
      const editor = b.add("room_pc", office, { name: "Content editing PC" });
      const monitor = b.add("display_32", office, { name: "Editing monitor" });
      b.link(kioskPc, "HDMI OUT", kiosk, "HDMI IN");
      b.link(kiosk, "Touch USB", kioskPc, "USB");
      b.link(editor, "HDMI OUT", monitor, "HDMI IN");
      b.link(router, "LAN", sw, "Port");
      b.net(sw, server, kioskPc, editor);
    },
  },
  {
    id: "av-over-ip",
    name: "AV-over-IP distribution",
    group: "building",
    description: "Six shared sources to eight displays over the network, any to any",
    size: [26000, 16000],
    runM: 50,
    rackName: "AV head end",
    rackLocation: "Comms room",
    build: (b) => {
      const zones: [string, string, number][] = [["Reception", "display_75", 2], ["Lounge", "display_65", 2], ["Conference suite", "display_86", 2], ["Cafeteria", "display_65", 2]];
      const sw = b.add("poe_switch_48", RACK, { name: "AV network switch" });
      zones.forEach(([name, type, count], i) => {
        const area = b.area(name, "wall", [i % 2 ? 0.54 : 0.05, i < 2 ? 0.08 : 0.42, 0.41, 0.12]);
        b.many(count, type, area, { name: `${name} display` }).forEach((d, k) => {
          const dec = b.add("av_over_ip_decoder", area, { name: `${name} decoder ${k + 1}` });
          b.link(dec, "HDMI OUT", d, "HDMI IN");
          b.net(sw, dec);
        });
      });
      const desk = b.area("Reception desk", "table", [0.36, 0.72, 0.28, 0.18]);
      const touch = b.add("touch_panel_10", desk, { ref: "CP" });
      const guest = b.add("wall_plate_hdmi", desk, { name: "Guest laptop input" });
      const guestEnc = b.add("av_over_ip_encoder", desk, { name: "Guest laptop encoder" });
      b.link(guest, "HDMI rear", guestEnc, "HDMI IN");
      const sources = [...b.many(3, "iptv_receiver", RACK, { name: "TV receiver" }), b.add("digital_signage_player", RACK, { name: "Signage player" }), b.add("media_player", RACK, { name: "Media player" })];
      sources.forEach((s, i) => {
        const enc = b.add("av_over_ip_encoder", RACK, { name: `Source encoder ${i + 1}` });
        b.link(s, "HDMI OUT", enc, "HDMI IN");
        b.net(sw, enc, s);
      });
      const control = b.add("control_processor", RACK);
      b.net(sw, touch, guestEnc, control);
    },
  },
  {
    id: "warehouse",
    name: "Warehouse",
    group: "building",
    description: "Horn paging, high-bay Wi-Fi, dock displays, cameras and shift bells",
    size: [60000, 40000],
    runM: 70,
    rackName: "Warehouse comms rack",
    rackLocation: "Shipping office",
    build: (b) => {
      const floor = b.area("Racking aisles", "ceiling", [0.04, 0.06, 0.6, 0.5]);
      const dock = b.area("Loading docks", "wall", [0.04, 0.72, 0.6, 0.1]);
      const office = b.area("Shipping office", "table", [0.72, 0.66, 0.24, 0.24]);
      const yard = b.area("Yard", "other", [0.72, 0.08, 0.24, 0.4]);
      const horns = b.many(6, "horn_speaker", floor, { name: "Aisle horn" });
      const aps = b.many(4, "wireless_ap_high_density", floor, { name: "High-bay Wi-Fi" });
      const cams = b.many(3, "ip_camera_dome", floor, { name: "Aisle camera" });
      const boards = b.many(2, "display_75", dock, { name: "Dock schedule display" });
      const boardPc = b.add("room_pc", dock, { name: "Dock display PC" });
      const dockHorns = b.many(2, "horn_speaker", dock, { name: "Dock horn" });
      const yardCams = b.many(2, "ip_camera_bullet", yard, { name: "Yard camera" });
      const ptz = b.add("ip_camera_ptz_outdoor", yard, { name: "Yard PTZ camera" });
      const page = b.add("paging_station", office, { name: "Paging mic" });
      const pc = b.add("room_pc", office, { name: "Security and shipping PC" });
      const monitor = b.add("display_43", office, { name: "Camera monitor" });
      const dsp = b.add("dsp_network", RACK, { name: "Paging DSP with shift bells" });
      const amp = b.add("amplifier_4ch_dante", RACK, { name: "70 V amplifier" });
      const nvr = b.add("nvr_16_poe", RACK, { ref: "NVR" });
      const router = b.add("router_firewall", RACK);
      const ups = b.add("ups_1500", RACK);
      const sw = b.add("poe_switch_24", RACK);
      b.chain(amp, "SPK OUT", horns.slice(0, 3), "Speaker IN", "Speaker THRU");
      b.chain(amp, "SPK OUT", horns.slice(3), "Speaker IN", "Speaker THRU");
      b.chain(amp, "SPK OUT", dockHorns, "Speaker IN", "Speaker THRU");
      boards.forEach((d) => b.link(boardPc, "HDMI OUT", d, "HDMI IN"));
      b.link(pc, "HDMI OUT", monitor, "HDMI IN");
      [...cams, ...yardCams, ptz].forEach((c) => b.link(nvr, "PoE", c, "PoE"));
      b.link(router, "LAN", sw, "Port");
      b.net(sw, ...aps, boardPc, page, pc, [dsp, "Dante"], [amp, "Dante"], ups);
      b.link(nvr, "LAN", sw, "Port");
    },
  },
];
