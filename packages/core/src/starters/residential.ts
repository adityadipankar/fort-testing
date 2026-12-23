import { RACK, type StarterSpec } from "../starterBuilder";

/** Home systems, one room or the whole house. */
export const RESIDENTIAL_STARTERS: StarterSpec[] = [
  {
    id: "media-room",
    name: "Media room",
    group: "residential",
    description: "Large TV, 5.1 surround, streaming and games, one simple remote control",
    size: [6500, 5000],
    runM: 10,
    rackName: "Media cabinet",
    rackLocation: "Media cabinet",
    build: (b) => {
      const front = b.area("TV wall", "wall", "north");
      const rear = b.area("Rear wall", "wall", "south");
      const ceiling = b.area("Ceiling", "ceiling");
      const seats = b.area("Seating", "table");
      const tv = b.add("display_86", front, { name: "TV" });
      const lcr = ["Front L", "Center", "Front R"].map((n) => b.add("surface_speaker", front, { name: `${n} speaker` }));
      const sub = b.add("powered_speaker", front, { name: "Powered subwoofer" });
      const surrounds = ["Surround L", "Surround R"].map((n) => b.add("surface_speaker", rear, { name: `${n} speaker` }));
      const ap = b.add("wireless_ap", ceiling);
      const lights = b.many(2, "lighting_circuit", ceiling, { name: "Room lights" });
      const game = b.add("laptop_input", seats, { name: "Game console" });
      const remote = b.add("touch_panel_7", seats, { name: "Touch remote dock", ref: "CP" });
      const avr = b.add("av_receiver", RACK);
      const streamer = b.add("media_player", RACK, { name: "Streaming player" });
      const cable = b.add("iptv_receiver", RACK, { name: "TV receiver" });
      const control = b.add("control_processor", RACK);
      const dimmer = b.add("lighting_dimmer", RACK, { name: "Lighting controller" });
      const sw = b.add("poe_switch_8", RACK);
      for (const s of [streamer, cable, game]) b.link(s, "HDMI OUT", avr, "HDMI IN");
      b.link(avr, "HDMI OUT (eARC)", tv, "HDMI IN");
      ["Front L", "Center", "Front R"].forEach((n, i) => b.link(avr, n, lcr[i]!, "SPK IN"));
      ["Surround L", "Surround R"].forEach((n, i) => b.link(avr, n, surrounds[i]!, "SPK IN"));
      b.link(avr, "Sub OUT", sub, "Line IN");
      b.link(control, "RS-232", avr, "RS-232");
      b.link(control, "IR", cable, "IR IN");
      b.chain(dimmer, "DALI", lights, "DALI IN", "DALI THRU");
      b.net(sw, ap, remote, avr, streamer, cable, control, dimmer, tv);
    },
  },
  {
    id: "home-theater",
    name: "Home theater",
    group: "residential",
    description: "Dedicated room: projector, 7.2.4 surround, separate amplifiers, scene lighting",
    size: [7500, 5500],
    runM: 12,
    rackName: "Theater rack",
    rackLocation: "Equipment closet",
    build: (b) => {
      const front = b.area("Screen wall", "wall", "north");
      const left = b.area("Left wall", "wall", "west");
      const right = b.area("Right wall", "wall", "east");
      const rear = b.area("Rear wall", "wall", "south");
      const ceiling = b.area("Ceiling", "ceiling");
      b.add("screen_fixed_120", front, { name: "Projection screen" });
      const lcr = ["Front L", "Center", "Front R"].map((n) => b.add("surface_speaker", front, { name: `${n} speaker` }));
      const subs = b.many(2, "powered_speaker", front, { name: "Powered subwoofer" });
      const sides = [b.add("surface_speaker", left, { name: "Side surround L" }), b.add("surface_speaker", right, { name: "Side surround R" })];
      const rears = ["L", "R"].map((n) => b.add("surface_speaker", rear, { name: `Rear surround ${n}` }));
      const heights = b.many(4, "ceiling_speaker_6", ceiling, { name: "Height speaker" });
      const projector = b.add("projector_5k", ceiling, { name: "Home theater projector" });
      const lights = b.many(3, "lighting_circuit", ceiling, { name: "Lighting scene" });
      const touch = b.add("touch_panel_7", left, { ref: "CP" });
      const player = b.add("media_player", RACK, { name: "Movie server / player" });
      const bluray = b.add("bluray_player", RACK);
      const streamer = b.add("media_player", RACK, { name: "Streaming player" });
      const proc = b.add("surround_processor", RACK);
      const amps = b.many(2, "amplifier_8ch", RACK, { name: "8-channel theater amplifier" });
      const control = b.add("control_processor", RACK);
      const dimmer = b.add("lighting_dimmer", RACK, { name: "Lighting controller" });
      const sw = b.add("poe_switch_8", RACK);
      for (const s of [player, bluray, streamer]) b.link(s, "HDMI OUT", proc, "HDMI IN");
      b.link(proc, "HDMI OUT", projector, "HDMI IN");
      [...lcr, ...sides, ...rears, ...heights].forEach((s, i) => {
        const amp = amps[i < 7 ? 0 : 1]!;
        b.link(proc, "LINE OUT", amp, "Audio IN");
        b.link(amp, "Speaker OUT", s, "SPK IN");
      });
      subs.forEach((s) => b.link(proc, "LINE OUT", s, "Line IN"));
      b.link(control, "RS-232", projector, "RS-232");
      b.link(control, "RS-232", proc, "RS-232");
      b.chain(dimmer, "DALI", lights, "DALI IN", "DALI THRU");
      b.net(sw, touch, player, bluray, streamer, proc, control, dimmer);
    },
  },
  {
    id: "whole-home-audio",
    name: "Whole-home audio",
    group: "residential",
    description: "Music in eight zones from one rack, keypads in the main rooms",
    size: [18000, 14000],
    runM: 20,
    rackName: "Audio rack",
    rackLocation: "Utility closet",
    build: (b) => {
      const amp = b.add("multiroom_amplifier_8", RACK);
      const tv = b.add("iptv_receiver", RACK, { name: "TV receiver" });
      const deembed = b.add("audio_embedder", RACK, { name: "TV audio converter" });
      const phono = b.add("bluetooth_audio_receiver", RACK, { name: "Guest music input" });
      const router = b.add("router_firewall", RACK);
      const sw = b.add("poe_switch_16", RACK);
      const zones: [string, string, boolean][] = [
        ["Kitchen", "ceiling_speaker_6", true],
        ["Living room", "ceiling_speaker_6", true],
        ["Dining room", "ceiling_speaker_6", false],
        ["Primary bedroom", "ceiling_speaker_6", true],
        ["Bathroom", "ceiling_speaker_6", false],
        ["Home office", "ceiling_speaker_6", false],
        ["Gym", "surface_speaker", true],
        ["Patio", "landscape_speaker", false],
      ];
      zones.forEach(([name, type, keypad], i) => {
        const zone = b.area(name, "other", [0.03 + (i % 4) * 0.245, i < 4 ? 0.08 : 0.55, 0.2, 0.36]);
        const pair = ["L", "R"].map((n) => b.add(type, zone, { name: `${name} speaker ${n}` }));
        pair.forEach((s) => b.link(amp, "Speaker OUT", s, "SPK IN"));
        if (keypad) b.net(sw, b.add("keypad", zone, { name: `${name} keypad`, ref: "CP" }));
      });
      b.link(tv, "HDMI OUT", deembed, "HDMI IN");
      b.link(deembed, "Audio OUT", amp, "LINE IN");
      b.link(phono, "LINE OUT", amp, "LINE IN");
      b.link(phono, "LINE OUT", amp, "LINE IN");
      b.link(router, "LAN", sw, "Port");
      b.net(sw, amp, tv);
    },
  },
  {
    id: "backyard",
    name: "Backyard",
    group: "residential",
    roomType: "outdoor",
    description: "Garden speakers, in-ground subs, patio TV, outdoor Wi-Fi, path lights",
    size: [22000, 16000],
    runM: 35,
    rackName: "House media rack",
    rackLocation: "Media closet",
    build: (b) => {
      const patio = b.area("Patio", "wall", [0.25, 0.04, 0.5, 0.12]);
      const garden = b.area("Garden", "other", [0.05, 0.3, 0.42, 0.6]);
      const pool = b.area("Pool deck", "other", [0.55, 0.3, 0.4, 0.6]);
      const tv = b.add("display_outdoor", patio, { name: "Patio TV" });
      const box = b.add("iptv_receiver", patio, { name: "Patio streaming box" });
      const patioSpk = b.many(2, "surface_speaker", patio, { name: "Patio speaker" });
      const keypad = b.add("keypad", patio, { name: "Outdoor keypad", ref: "CP" });
      const ap = b.add("wireless_ap", patio, { name: "Outdoor Wi-Fi access point" });
      const sats = b.many(6, "landscape_speaker", garden, { name: "Garden speaker" });
      const gardenSub = b.add("landscape_subwoofer", garden, { name: "Garden subwoofer" });
      const path = b.many(2, "lighting_circuit", garden, { name: "Path lights" });
      const poolSpk = b.many(4, "landscape_speaker", pool, { name: "Pool speaker" });
      const poolSub = b.add("landscape_subwoofer", pool, { name: "Pool subwoofer" });
      const cam = b.add("ip_camera_bullet", pool, { name: "Pool camera" });
      const player = b.add("media_player", RACK, { name: "Music streamer" });
      const dsp = b.add("dsp_small", RACK, { name: "Outdoor audio DSP" });
      const amp = b.add("amplifier_4ch", RACK, { name: "70 V landscape amplifier" });
      const dimmer = b.add("lighting_dimmer", RACK, { name: "Outdoor lighting controller" });
      const sw = b.add("poe_switch_16", RACK);
      b.link(box, "HDMI OUT", tv, "HDMI IN");
      b.link(player, "LINE OUT", dsp, "Mic/Line IN");
      for (let i = 0; i < 3; i++) b.link(dsp, "Line OUT", amp, "IN");
      b.chain(amp, "SPK OUT", patioSpk, "SPK IN", "SPK THRU");
      b.chain(amp, "SPK OUT", [...sats, gardenSub], "SPK IN", "SPK THRU");
      b.chain(amp, "SPK OUT", [...poolSpk, poolSub], "SPK IN", "SPK THRU");
      b.chain(dimmer, "DALI", path, "DALI IN", "DALI THRU");
      b.net(sw, box, keypad, ap, cam, player, dsp, dimmer);
    },
  },
  {
    id: "lighting-shades",
    name: "Lighting and shades",
    group: "residential",
    description: "Keypads, dimmed circuits, motorized shades and sensors across four rooms",
    size: [16000, 12000],
    runM: 20,
    rackName: "Lighting panel",
    rackLocation: "Utility room",
    build: (b) => {
      const control = b.add("control_processor", RACK, { name: "Home control processor" });
      const shadeHub = b.add("shade_controller", RACK);
      const sw = b.add("poe_switch_16", RACK);
      const rooms: [string, number, boolean][] = [["Living room", 2, true], ["Kitchen", 1, false], ["Primary bedroom", 2, false], ["Entry hall", 0, true]];
      rooms.forEach(([name, shadeCount, sensor], i) => {
        const area = b.area(name, "other", [i % 2 ? 0.54 : 0.05, i < 2 ? 0.07 : 0.54, 0.41, 0.38]);
        b.net(sw, b.add("keypad", area, { name: `${name} keypad`, ref: "CP" }));
        const circuits = b.many(2, "lighting_circuit", area, { name: `${name} lights` });
        const dimmer = b.add("lighting_dimmer", RACK, { name: `${name} dimmer` });
        b.chain(dimmer, "DALI", circuits, "DALI IN", "DALI THRU");
        b.net(sw, dimmer);
        const shades = shadeCount ? b.many(shadeCount, "shade_motor", area, { name: `${name} shade` }) : [];
        shades.forEach((s) => b.link(shadeHub, "Shade OUT", s, "Control IN"));
        if (sensor) b.link(b.add("occupancy_sensor", area, { name: `${name} motion sensor` }), "Sensor OUT", control, "I/O");
      });
      const uplink = b.add("router_firewall", RACK);
      b.link(uplink, "LAN", sw, "Port");
      b.net(sw, control, shadeHub);
    },
  },
  {
    id: "home-network-cameras",
    name: "Home network and cameras",
    group: "residential",
    description: "Fiber in, router, Wi-Fi on each floor, cameras, video doorbell, recorder",
    size: [16000, 12000],
    runM: 20,
    rackName: "Network rack",
    rackLocation: "Utility closet",
    build: (b) => {
      const utility = b.area("Utility closet wall", "wall", [0.04, 0.04, 0.3, 0.07]);
      const ground = b.area("Ground floor", "ceiling", [0.04, 0.24, 0.42, 0.3]);
      const upper = b.area("Upper floor", "other", [0.54, 0.24, 0.42, 0.3]);
      const outside = b.area("Outside walls", "wall", [0.04, 0.88, 0.92, 0.07]);
      const office = b.area("Home office", "table", [0.3, 0.64, 0.4, 0.14]);
      const ont = b.add("isp_ont", utility, { name: "Internet provider fiber box", ref: "ONT" });
      const aps = [...b.many(2, "wireless_ap", ground, { name: "Ground floor Wi-Fi" }), ...b.many(2, "wireless_ap", upper, { name: "Upper floor Wi-Fi" })];
      const tvs = [b.add("wall_plate_lan", ground, { name: "Living room TV outlet" }), b.add("wall_plate_lan", upper, { name: "Bedroom TV outlet" })];
      const desk = b.add("wall_plate_lan", office, { name: "Desk data outlet" });
      const cams = b.many(4, "ip_camera_bullet", outside, { name: "Outdoor camera" });
      const bell = b.add("video_door_station", outside, { name: "Video doorbell", ref: "IC" });
      const router = b.add("router_firewall", RACK);
      const patch = b.add("patch_panel_12_pass", RACK, { ref: "PP" });
      const nvr = b.add("nvr_16_poe", RACK, { ref: "NVR" });
      const ups = b.add("ups_1500", RACK);
      const sw = b.add("poe_switch_16", RACK);
      b.link(ont, "LAN", router, "WAN");
      b.link(router, "LAN", sw, "Port");
      aps.forEach((ap) => {
        b.link(ap, "PoE", patch, "Rear");
        b.link(patch, "Front", sw, "Port");
      });
      [...tvs, desk].forEach((o) => {
        b.link(o, "RJ45", patch, "Rear");
        b.link(patch, "Front", sw, "Port");
      });
      cams.forEach((c) => b.link(nvr, "PoE", c, "PoE"));
      b.net(sw, bell, ups);
      b.link(nvr, "LAN", sw, "Port");
    },
  },
];
