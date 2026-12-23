import { RACK, type StarterSpec } from "../starterBuilder";

/** Restaurants, shops, gyms, hotels and museums. */
export const HOSPITALITY_STARTERS: StarterSpec[] = [
  {
    id: "restaurant",
    name: "Restaurant",
    group: "hospitality",
    description: "Background music in dining, bar, patio and restrooms, with local volume",
    size: [18000, 12000],
    runM: 25,
    rackName: "Back-office rack",
    rackLocation: "Office",
    build: (b) => {
      const dining = b.area("Dining room ceiling", "ceiling");
      const bar = b.area("Bar wall", "wall", "north");
      const patio = b.area("Patio", "other");
      const restrooms = b.area("Restrooms", "other");
      const host = b.area("Host stand", "table");
      const diningSpk = b.many(6, "pendant_speaker", dining, { name: "Dining pendant" });
      const sub = b.add("landscape_subwoofer", dining, { name: "Dining subwoofer" });
      const ap = b.add("wireless_ap", dining);
      const barSpk = b.many(2, "surface_speaker", bar, { name: "Bar speaker" });
      const barKey = b.add("keypad", bar, { name: "Bar volume keypad", ref: "CP" });
      const barTv = b.add("display_65", bar, { name: "Bar display" });
      const patioSpk = b.many(3, "landscape_speaker", patio, { name: "Patio speaker" });
      const wcSpk = b.many(2, "ceiling_speaker_6", restrooms, { name: "Restroom speaker" });
      const touch = b.add("touch_panel_7", host, { ref: "CP" });
      const page = b.add("paging_station", host, { name: "Host paging mic" });
      const player = b.add("media_player", RACK, { name: "Music streamer" });
      const tv = b.add("iptv_receiver", RACK, { name: "TV receiver" });
      const bt = b.add("bluetooth_audio_receiver", RACK, { name: "Private event music input" });
      const dsp = b.add("dsp_small", RACK);
      const amp = b.add("amplifier_4ch", RACK, { name: "70 V zone amplifier" });
      const sw = b.add("poe_switch_16", RACK);
      b.link(player, "LINE OUT", dsp, "Mic/Line IN");
      b.link(bt, "LINE OUT", dsp, "Mic/Line IN");
      b.link(bt, "LINE OUT", dsp, "Mic/Line IN");
      for (let i = 0; i < 4; i++) b.link(dsp, "Line OUT", amp, "IN");
      b.chain(amp, "SPK OUT", [...diningSpk, sub], "SPK IN", "SPK THRU");
      b.chain(amp, "SPK OUT", barSpk, "SPK IN", "SPK THRU");
      b.chain(amp, "SPK OUT", patioSpk, "SPK IN", "SPK THRU");
      b.chain(amp, "SPK OUT", wcSpk, "SPK IN", "SPK THRU");
      b.link(tv, "HDMI OUT", barTv, "HDMI IN");
      b.net(sw, ap, barKey, touch, page, player, tv, [dsp, "Dante"], dsp);
    },
  },
  {
    id: "quick-service-restaurant",
    name: "Quick-service restaurant",
    group: "hospitality",
    description: "Menu boards, drive-thru lane, kitchen screens and background music",
    size: [16000, 11000],
    runM: 20,
    rackName: "Store rack",
    rackLocation: "Manager's office",
    build: (b) => {
      const counter = b.area("Counter wall", "wall", "north");
      const kitchen = b.area("Kitchen", "other");
      const lane = b.area("Drive-thru lane", "wall", "west");
      const dining = b.area("Dining ceiling", "ceiling");
      const boards = b.many(4, "display_55", counter, { name: "Menu board" });
      const players = b.many(2, "room_pc", counter, { name: "Menu board player (2 screens)" });
      const order = b.add("display_43", counter, { name: "Order pickup display" });
      const orderPlayer = b.add("digital_signage_player", counter, { name: "Order pickup player" });
      const kds = b.many(2, "display_32", kitchen, { name: "Kitchen order screen" });
      const kdsPc = b.add("room_pc", kitchen, { name: "Kitchen screen PC" });
      const outdoor = b.many(2, "display_outdoor", lane, { name: "Drive-thru menu board" });
      const outdoorPc = b.add("room_pc", lane, { name: "Drive-thru board player" });
      const post = b.add("drive_thru_post", lane);
      const loop = b.add("vehicle_loop", lane, { name: "Order point vehicle loop" });
      const laneCam = b.add("ip_camera_bullet", lane, { name: "Lane camera" });
      const spk = b.many(4, "ceiling_speaker_6", dining, { name: "Dining speaker" });
      const ap = b.add("wireless_ap", dining);
      const base = b.add("headset_base", RACK, { name: "Drive-thru headset base" });
      const music = b.add("media_player", RACK, { name: "Music player" });
      const amp = b.add("amplifier_2ch", RACK);
      const router = b.add("router_firewall", RACK);
      const sw = b.add("poe_switch_16", RACK);
      boards.forEach((d, i) => b.link(players[Math.floor(i / 2)]!, "HDMI OUT", d, "HDMI IN"));
      b.link(orderPlayer, "HDMI OUT", order, "HDMI IN");
      kds.forEach((d) => b.link(kdsPc, "HDMI OUT", d, "HDMI IN"));
      outdoor.forEach((d) => b.link(outdoorPc, "HDMI OUT", d, "HDMI IN"));
      b.link(post, "Audio", base, "Audio");
      b.link(loop, "Contact OUT", base, "Vehicle IN");
      b.link(music, "LINE OUT", amp, "IN");
      b.chain(amp, "SPK OUT", spk, "SPK IN", "SPK THRU");
      b.link(router, "LAN", sw, "Port");
      b.net(sw, ...players, orderPlayer, kdsPc, outdoorPc, laneCam, ap, base, music);
    },
  },
  {
    id: "retail-store",
    name: "Retail store",
    group: "hospitality",
    description: "Window display, shelf signage, music, people counting and store cameras",
    size: [16000, 12000],
    runM: 20,
    rackName: "Stockroom rack",
    rackLocation: "Stockroom",
    build: (b) => {
      const window = b.area("Shop window", "wall", "south");
      const feature = b.area("Feature wall", "wall", "north");
      const ceiling = b.area("Sales floor ceiling", "ceiling");
      const till = b.area("Checkout", "table");
      const cabinets = b.many(4, "led_wall_cabinet", window, { name: "Window LED cabinet" });
      const wall = b.many(2, "display_75", feature, { name: "Feature display" });
      const wallPlayer = b.many(2, "digital_signage_player", feature, { name: "Feature display player" });
      const spk = b.many(6, "ceiling_speaker_6", ceiling, { name: "Ceiling speaker" });
      const counter = b.add("ip_camera_dome", ceiling, { name: "People-counting camera" });
      const cams = b.many(3, "ip_camera_dome", ceiling, { name: "Store camera" });
      const ap = b.add("wireless_ap", ceiling);
      const promo = b.add("display_43", till, { name: "Checkout display" });
      const promoPlayer = b.add("digital_signage_player", till, { name: "Checkout player" });
      const key = b.add("keypad", till, { name: "Music and volume keypad", ref: "CP" });
      const led = b.add("led_wall_controller", RACK, { ref: "LP" });
      const windowPlayer = b.add("media_player", RACK, { name: "Window content player" });
      const music = b.add("media_player", RACK, { name: "Music player" });
      const amp = b.add("amplifier_2ch", RACK);
      const nvr = b.add("nvr_16_poe", RACK, { ref: "NVR" });
      const router = b.add("router_firewall", RACK);
      const sw = b.add("poe_switch_16", RACK);
      b.link(windowPlayer, "HDMI OUT", led, "HDMI IN");
      b.chain(led, "LED OUT", cabinets, "Data IN", "Data OUT");
      wall.forEach((d, i) => b.link(wallPlayer[i]!, "HDMI OUT", d, "HDMI IN"));
      b.link(promoPlayer, "HDMI OUT", promo, "HDMI IN");
      b.link(music, "LINE OUT", amp, "IN");
      b.chain(amp, "SPK OUT", spk, "SPK IN", "SPK THRU");
      cams.forEach((c) => b.link(nvr, "PoE", c, "PoE"));
      b.link(router, "LAN", sw, "Port");
      b.net(sw, counter, ap, ...wallPlayer, promoPlayer, key, windowPlayer, music, led);
      b.link(nvr, "LAN", sw, "Port");
    },
  },
  {
    id: "fitness-center",
    name: "Fitness center",
    group: "hospitality",
    description: "Gym floor, class studio with instructor mic, cardio TVs, locker rooms",
    size: [24000, 16000],
    runM: 30,
    rackName: "Club rack",
    rackLocation: "Front desk office",
    build: (b) => {
      const floor = b.area("Gym floor", "ceiling", [0.04, 0.06, 0.56, 0.5]);
      const cardio = b.area("Cardio wall", "wall", [0.04, 0.64, 0.56, 0.06]);
      const studio = b.area("Class studio", "other", [0.66, 0.06, 0.3, 0.5]);
      const lockers = b.area("Locker rooms", "other", [0.66, 0.66, 0.3, 0.28]);
      const desk = b.area("Front desk", "table", [0.04, 0.78, 0.3, 0.16]);
      const gymSpk = b.many(6, "pendant_speaker", floor, { name: "Gym floor pendant" });
      const gymSub = b.many(2, "landscape_subwoofer", floor, { name: "Pendant subwoofer" });
      const ap = b.add("wireless_ap_high_density", floor);
      const tvs = b.many(4, "display_65", cardio, { name: "Cardio display" });
      const decs = b.many(4, "av_over_ip_decoder", cardio, { name: "Cardio display decoder" });
      const studioSpk = b.many(4, "surface_speaker", studio, { name: "Studio speaker" });
      const studioSub = b.add("subwoofer", studio, { name: "Studio subwoofer" });
      const headset = b.add("lavalier_wireless_mic", studio, { name: "Instructor headset mic" });
      const music = b.add("bluetooth_audio_receiver", studio, { name: "Instructor music input" });
      const studioKey = b.add("keypad", studio, { name: "Studio keypad", ref: "CP" });
      const lockerSpk = b.many(4, "ceiling_speaker_6", lockers, { name: "Locker room speaker" });
      const touch = b.add("touch_panel_7", desk, { ref: "CP" });
      const page = b.add("paging_station", desk, { name: "Front desk paging mic" });
      const boxes = b.many(2, "iptv_receiver", RACK, { name: "TV receiver" });
      const encs = b.many(2, "av_over_ip_encoder", RACK, { name: "TV encoder" });
      const player = b.add("media_player", RACK, { name: "Music streamer" });
      const dsp = b.add("dsp_medium", RACK);
      const amp = b.add("amplifier_8ch", RACK);
      const sw = b.add("poe_switch_24", RACK);
      boxes.forEach((x, i) => b.link(x, "HDMI OUT", encs[i]!, "HDMI IN"));
      tvs.forEach((t, i) => b.link(decs[i]!, "HDMI OUT", t, "HDMI IN"));
      b.link(headset, "Audio OUT", dsp, "Mic/Line IN");
      b.link(music, "LINE OUT", dsp, "Mic/Line IN");
      b.link(music, "LINE OUT", dsp, "Mic/Line IN");
      b.link(player, "LINE OUT", dsp, "Mic/Line IN");
      for (let i = 0; i < 5; i++) b.link(dsp, "Line OUT", amp, "Audio IN");
      b.chain(amp, "Speaker OUT", [...gymSpk, ...gymSub], "SPK IN", "SPK THRU");
      b.chain(amp, "Speaker OUT", studioSpk.slice(0, 2), "SPK IN", "SPK THRU");
      b.chain(amp, "Speaker OUT", studioSpk.slice(2), "SPK IN", "SPK THRU");
      b.link(amp, "Speaker OUT", studioSub, "SPK IN");
      b.chain(amp, "Speaker OUT", lockerSpk, "SPK IN", "SPK THRU");
      b.net(sw, ap, ...decs, studioKey, touch, page, ...boxes, ...encs, player, [dsp, "Dante"], dsp);
    },
  },
  {
    id: "hotel-ballroom",
    name: "Hotel ballroom",
    group: "hospitality",
    roomType: "venue",
    description: "Three sections that join: projection, floor boxes, roaming mics, wall control",
    size: [36000, 16000],
    runM: 45,
    rackName: "Ballroom rack",
    rackLocation: "AV closet",
    build: (b) => {
      const matrix = b.add("matrix_8x8", RACK);
      const dsp = b.add("dsp_medium", RACK, { name: "Room-combining DSP" });
      const amp = b.add("amplifier_4ch", RACK, { name: "70 V zone amplifier" });
      const control = b.add("control_processor", RACK);
      const wireless = b.many(2, "wireless_mic_receiver_4ch", RACK, { name: "Wireless mic receiver" });
      const player = b.add("media_player", RACK, { name: "Background music player" });
      const sw = b.add("poe_switch_24", RACK);
      ["A", "B", "C"].forEach((n, i) => {
        const x = 0.02 + i * 0.33;
        const ceiling = b.area(`Section ${n} ceiling`, "ceiling", [x, 0.2, 0.3, 0.6]);
        const front = b.area(`Section ${n} front wall`, "wall", [x, 0.02, 0.3, 0.05]);
        const floor = b.area(`Section ${n} floor`, "floor", [x + 0.06, 0.4, 0.18, 0.24]);
        const projector = b.add("projector_8k", ceiling, { name: `Section ${n} projector` });
        const spk = b.many(4, "ceiling_speaker_6", ceiling, { name: `Section ${n} speaker` });
        const screen = b.add("screen_motorized_120", front, { name: `Section ${n} screen` });
        const plate = b.add("wall_plate_hdbaset", front, { name: `Section ${n} wall input` });
        const mic = b.add("wall_plate_xlr", front, { name: `Section ${n} mic input` });
        const touch = b.add("touch_panel_7", front, { name: `Section ${n} touch panel`, ref: "CP" });
        const box = b.add("floor_box_4", floor, { name: `Section ${n} floor box` });
        const rx = b.add("hdbaset_rx", RACK, { name: `Section ${n} input receiver` });
        const tx = b.add("hdbaset_tx", RACK, { name: `Section ${n} projector transmitter` });
        b.link(plate, "HDBT OUT", rx, "HDBT IN");
        b.link(rx, "HDMI OUT", matrix, "HDMI IN");
        b.link(box, "HDMI rear", matrix, "HDMI IN");
        b.link(matrix, "HDMI OUT", tx, "HDMI IN");
        b.link(tx, "HDBT OUT", projector, "HDBT IN");
        b.link(mic, "XLR rear", dsp, "Mic/Line IN");
        b.link(dsp, "Line OUT", amp, "IN");
        b.chain(amp, "SPK OUT", spk, "SPK IN", "SPK THRU");
        b.link(control, "Relay", screen, "Trigger IN");
        b.net(sw, projector, touch);
        if (i < 2) {
          const wall = b.area(`Movable wall ${i + 1}`, "other", [x + 0.305, 0.2, 0.02, 0.6]);
          const sensor = b.add("door_contact", wall, { name: `Movable wall ${i + 1} sensor`, ref: "SN" });
          b.link(sensor, "Contact OUT", control, "I/O");
        }
      });
      const foyer = b.area("Foyer", "other", [0.02, 0.86, 0.96, 0.1]);
      const foyerSpk = b.many(4, "ceiling_speaker_6", foyer, { name: "Foyer speaker" });
      const signs = b.many(3, "display_55", foyer, { name: "Event sign" });
      const signPlayers = b.many(3, "digital_signage_player", foyer, { name: "Event sign player" });
      b.link(player, "LINE OUT", dsp, "Mic/Line IN");
      b.link(dsp, "Line OUT", amp, "IN");
      b.chain(amp, "SPK OUT", foyerSpk, "SPK IN", "SPK THRU");
      signs.forEach((s, i) => b.link(signPlayers[i]!, "HDMI OUT", s, "HDMI IN"));
      b.link(control, "RS-232", matrix, "RS-232");
      b.net(sw, ...signPlayers, ...wireless.map((x) => [x, "Dante"] as [typeof x, string]), [dsp, "Dante"], dsp, control, matrix, player);
    },
  },
  {
    id: "hotel-tv",
    name: "Hotel TV system",
    group: "hospitality",
    description: "Headend, casting server and guest room TVs over the building network",
    size: [30000, 16000],
    runM: 60,
    rackName: "TV headend rack",
    rackLocation: "Comms room",
    build: (b) => {
      const roof = b.area("Roof", "other", [0.04, 0.06, 0.24, 0.2]);
      const rooms = b.area("Guest rooms", "wall", [0.34, 0.06, 0.62, 0.12]);
      const lobby = b.area("Lobby and bar", "wall", [0.34, 0.4, 0.62, 0.12]);
      const floorCloset = b.area("Floor closet", "other", [0.34, 0.66, 0.3, 0.26]);
      const desk = b.area("Front desk", "table", [0.7, 0.68, 0.26, 0.2]);
      const dish = b.add("satellite_dish", roof);
      const guest = b.many(4, "display_55", rooms, { name: "Guest room TV" });
      const casts = b.many(4, "iptv_receiver", rooms, { name: "Guest room casting receiver" });
      const plates = b.many(4, "wall_plate_lan", rooms, { name: "Guest room data outlet" });
      const lobbyTvs = b.many(2, "display_75", lobby, { name: "Lobby display" });
      const lobbyDec = b.many(2, "iptv_receiver", lobby, { name: "Lobby IPTV decoder" });
      const access = b.add("poe_switch_16", floorCloset, { name: "Guest floor switch" });
      const aps = b.many(2, "wireless_ap", floorCloset, { name: "Guest floor Wi-Fi" });
      const pc = b.add("room_pc", desk, { name: "TV management PC" });
      const monitor = b.add("display_32", desk, { name: "Management monitor" });
      const headend = b.add("iptv_headend", RACK);
      const info = b.add("media_player", RACK, { name: "Hotel information channel player" });
      const cast = b.add("server_1u", RACK, { name: "Casting and TV server", ref: "SV" });
      const ups = b.add("ups_1500", RACK);
      const core = b.add("poe_switch_24", RACK, { name: "Core switch" });
      b.link(dish, "RF OUT", headend, "RF IN", { cable: "bulk_coax_rg6" });
      b.link(dish, "RF OUT", headend, "RF IN", { cable: "bulk_coax_rg6" });
      b.link(info, "HDMI OUT", headend, "HDMI IN");
      guest.forEach((t, i) => {
        b.link(casts[i]!, "HDMI OUT", t, "HDMI IN");
        b.link(casts[i]!, "LAN", plates[i]!, "RJ45");
        b.link(plates[i]!, "RJ45", access, "Port");
      });
      lobbyTvs.forEach((t, i) => b.link(lobbyDec[i]!, "HDMI OUT", t, "HDMI IN"));
      b.link(pc, "HDMI OUT", monitor, "HDMI IN");
      b.link(access, "SFP", core, "SFP");
      b.net(access, ...aps);
      b.net(core, ...lobbyDec, pc, headend, info, cast, ups);
    },
  },
  {
    id: "museum-gallery",
    name: "Museum gallery",
    group: "hospitality",
    roomType: "venue",
    description: "Projected wall, touch kiosks, directional audio, exhibit lights, show control",
    size: [18000, 12000],
    runM: 30,
    rackName: "Exhibit rack",
    rackLocation: "AV closet",
    build: (b) => {
      const projection = b.area("Projection wall", "wall", "north");
      const ceiling = b.area("Gallery ceiling", "ceiling");
      const kiosks = b.area("Touch kiosks", "table");
      const cases = b.area("Exhibit cases", "other");
      const spkFront = b.many(2, "surface_speaker", projection, { name: "Projection wall speaker" });
      const projectors = b.many(3, "projector_8k", ceiling, { name: "Blended projector" });
      const focus = b.many(3, "ceiling_speaker_poe", ceiling, { name: "Directional speaker" });
      const lights = b.many(3, "studio_light", ceiling, { name: "Exhibit light" });
      const sensor = b.add("occupancy_sensor", ceiling, { name: "Visitor sensor" });
      const touch = b.many(3, "display_65_touch", kiosks, { name: "Touch kiosk" });
      const kioskPcs = b.many(3, "room_pc", kiosks, { name: "Kiosk PC" });
      const labels = b.many(2, "display_32", cases, { name: "Digital label" });
      const labelPlayers = b.many(2, "digital_signage_player", cases, { name: "Digital label player" });
      const server = b.many(3, "media_player", RACK, { name: "Projection media player" });
      const tx = b.many(3, "hdbaset_tx", RACK, { name: "Projector transmitter" });
      const show = b.add("control_processor", RACK, { name: "Show controller" });
      const lighting = b.add("lighting_console", RACK, { name: "Lighting controller" });
      const dsp = b.add("dsp_network", RACK);
      const amp = b.add("amplifier_4ch_dante", RACK);
      const sw = b.add("poe_switch_24", RACK);
      server.forEach((p, i) => {
        b.link(p, "HDMI OUT", tx[i]!, "HDMI IN");
        b.link(tx[i]!, "HDBT OUT", projectors[i]!, "HDBT IN");
      });
      touch.forEach((t, i) => {
        b.link(kioskPcs[i]!, "HDMI OUT", t, "HDMI IN");
        b.link(t, "Touch USB", kioskPcs[i]!, "USB");
      });
      labels.forEach((d, i) => b.link(labelPlayers[i]!, "HDMI OUT", d, "HDMI IN"));
      spkFront.forEach((s) => b.link(amp, "SPK OUT", s, "SPK IN"));
      b.link(sensor, "Sensor OUT", show, "I/O");
      b.chain(lighting, "DMX OUT", lights, "DMX IN", "DMX THRU");
      b.net(sw, ...projectors, ...focus, ...kioskPcs, ...labelPlayers, ...server, show, lighting, [dsp, "Dante"], [amp, "Dante"]);
    },
  },
];
