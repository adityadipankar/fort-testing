import { RACK, type StarterSpec } from "../starterBuilder";

/** The first 12 templates, one per built-in cover picture. */
export const CORE_STARTERS: StarterSpec[] = [
  {
    id: "meeting-room",
    name: "Meeting room",
    group: "meeting",
    roomType: "meeting",
    description: "Teams or Zoom room for 8–10: PTZ camera, ceiling mic, BYOD table box",
    size: [6000, 4500],
    runM: 10,
    rackName: "Credenza rack",
    rackLocation: "Credenza under the display",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const ceiling = b.area("Ceiling", "ceiling");
      const table = b.area("Table", "table");
      const display = b.add("display_75", front, { name: "Main display" });
      const camera = b.add("ptz_camera_hdmi", front, { name: "Front camera" });
      const mic = b.add("ceiling_mic_array", ceiling);
      const spk = b.many(2, "ceiling_speaker_6", ceiling, { name: "Ceiling speaker" });
      const box = b.add("table_box", table);
      const touch = b.add("conferencing_touch_controller", table, { ref: "CP" });
      const codec = b.add("video_conference_codec", RACK, { name: "Room PC / codec", ref: "CD" });
      const dsp = b.add("dsp_small", RACK);
      const amp = b.add("amplifier_2ch", RACK);
      const sw = b.add("poe_switch_8", RACK);
      b.link(codec, "HDMI OUT", display, "HDMI IN");
      b.link(box, "HDMI rear", codec, "HDMI IN");
      b.link(camera, "USB OUT", codec, "USB");
      b.link(dsp, "USB audio", codec, "USB");
      b.link(dsp, "Line OUT", amp, "IN");
      b.link(dsp, "Line OUT", amp, "IN");
      b.link(amp, "SPK OUT", spk[0]!, "SPK IN");
      b.link(amp, "SPK OUT", spk[1]!, "SPK IN");
      for (const [d, p] of [[mic, "PoE"], [camera, "PoE"], [touch, "PoE"], [dsp, "Dante"], [codec, "LAN"], [display, "LAN"], [box, "LAN"]] as const) b.link(d, p, sw, "Port");
    },
  },
  {
    id: "auditorium",
    name: "Auditorium",
    group: "venue",
    roomType: "auditorium",
    description: "300 seats: laser projector, line arrays, Dante stage box and console",
    size: [24000, 30000],
    runM: 45,
    rackName: "Main AV rack",
    rackLocation: "Control room",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const ceiling = b.area("Ceiling and rigging", "ceiling");
      const stage = b.area("Stage", "floor");
      const booth = b.area("Control booth", "other");
      const screen = b.add("screen_motorized_120", front, { name: "Projection screen" });
      const projector = b.add("projector_8k", ceiling, { name: "Main projector" });
      const camera = b.add("ptz_camera_sdi", ceiling, { name: "Stage camera" });
      const arrays = [b.add("line_array", ceiling, { name: "Line array L" }), b.add("line_array", ceiling, { name: "Line array R" })];
      const sub = b.add("subwoofer", stage);
      const wedges = b.many(2, "stage_monitor", stage, { name: "Stage monitor" });
      b.add("lectern", stage);
      const lecternMic = b.add("gooseneck_mic", stage, { name: "Lectern microphone" });
      const lecternPlate = b.add("wall_plate_hdbaset", stage, { name: "Lectern laptop input" });
      const stagebox = b.add("dante_stagebox", stage);
      const confidence = b.add("display_32", stage, { name: "Confidence monitor" });
      const console = b.add("audio_console_digital", booth, { name: "Mixing console" });
      const touch = b.add("touch_panel_10", booth, { ref: "CP" });
      const listening = b.add("assistive_listening", booth);
      const matrix = b.add("matrix_8x8", RACK);
      const rx = b.add("hdbaset_rx", RACK, { name: "Lectern HDBaseT receiver" });
      const tx = b.add("hdbaset_tx", RACK, { name: "Projector HDBaseT transmitter" });
      const player = b.add("media_player", RACK);
      const encoder = b.add("streaming_encoder", RACK);
      const wireless = b.add("wireless_mic_receiver_4ch", RACK);
      const dsp = b.add("dsp_network", RACK);
      const dante = b.add("dante_interface_2x2", RACK);
      const amp = b.add("amplifier_8ch", RACK);
      const control = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_24", RACK);
      b.link(lecternPlate, "HDBT OUT", rx, "HDBT IN");
      b.link(rx, "HDMI OUT", matrix, "HDMI IN");
      b.link(player, "HDMI OUT", matrix, "HDMI IN");
      b.link(matrix, "HDMI OUT", tx, "HDMI IN");
      b.link(tx, "HDBT OUT", projector, "HDBT IN");
      b.link(matrix, "HDMI OUT", confidence, "HDMI IN");
      b.link(matrix, "HDMI OUT", encoder, "HDMI IN");
      b.link(camera, "SDI OUT", encoder, "SDI IN");
      b.link(lecternMic, "Mic OUT", stagebox, "MIC IN", { m: 5 });
      b.link(amp, "Speaker OUT", arrays[0]!, "Speaker IN");
      b.link(amp, "Speaker OUT", arrays[1]!, "Speaker IN");
      b.link(amp, "Speaker OUT", sub, "SPK IN");
      for (const w of wedges) b.link(amp, "Speaker OUT", w, "Speaker IN");
      b.link(dante, "LINE OUT", listening, "Audio IN");
      b.link(control, "RS-232", projector, "RS-232");
      b.link(control, "Relay", screen, "Trigger IN");
      for (const [d, p] of [
        [stagebox, "Dante"], [console, "Dante"], [wireless, "Dante"], [dsp, "Dante"], [dante, "PoE"], [amp, "Dante"],
        [camera, "PoE"], [touch, "PoE"], [projector, "LAN"], [matrix, "LAN"], [control, "LAN"], [encoder, "LAN"],
      ] as const)
        b.link(d, p, sw, "Port");
    },
  },
  {
    id: "town-hall",
    name: "Town hall",
    group: "meeting",
    roomType: "venue",
    description: "All-hands space: LED wall, AV over IP to overflow screens, live cameras",
    size: [20000, 16000],
    runM: 35,
    rackName: "Head-end rack",
    rackLocation: "AV room behind the stage",
    build: (b) => {
      const front = b.area("LED wall", "wall", "north");
      const sides = b.area("Side walls", "wall", "east");
      const ceiling = b.area("Ceiling", "ceiling");
      const stage = b.area("Stage", "floor");
      const desk = b.area("Production desk", "other");
      const cabinets = b.many(4, "led_wall_cabinet", front, { name: "LED cabinet" });
      const overflow = b.many(2, "display_86", sides, { name: "Overflow display" });
      const decoders = b.many(2, "av_over_ip_decoder", sides, { name: "Display decoder" });
      const cams = b.many(2, "ptz_camera_ndi", ceiling, { name: "Camera" });
      const speakers = b.many(4, "ceiling_speaker_poe", ceiling, { name: "Ceiling speaker" });
      const ap = b.add("wireless_ap_high_density", ceiling);
      b.add("lectern", stage);
      const mic = b.add("gooseneck_mic", stage, { name: "Lectern microphone" });
      const floorBox = b.add("floor_box_8", stage, { name: "Stage floor box" });
      const laptop = b.add("laptop_input", stage, { name: "Presenter laptop" });
      const mixer = b.add("video_mixer", desk);
      const touch = b.add("touch_panel_10", desk, { ref: "CP" });
      const ledProc = b.add("led_wall_controller", RACK, { ref: "LP" });
      const encLectern = b.add("av_over_ip_encoder", RACK, { name: "Lectern encoder" });
      const encProgram = b.add("av_over_ip_encoder", RACK, { name: "Program encoder" });
      const decLed = b.add("av_over_ip_decoder", RACK, { name: "LED wall decoder" });
      const stream = b.add("streaming_encoder", RACK);
      const wireless = b.add("wireless_mic_receiver_4ch", RACK);
      const dsp = b.add("dsp_medium", RACK);
      const control = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_24", RACK);
      b.link(laptop, "HDMI OUT", floorBox, "HDMI", { m: 3 });
      b.link(floorBox, "HDMI rear", encLectern, "HDMI IN");
      cams.forEach((c) => b.link(c, "HDMI OUT", mixer, "HDMI IN"));
      b.link(mixer, "PGM OUT", encProgram, "HDMI IN");
      b.link(encProgram, "HDMI loop OUT", stream, "HDMI IN");
      b.link(decLed, "HDMI OUT", ledProc, "HDMI IN");
      b.chain(ledProc, "LED OUT", cabinets, "Data IN", "Data OUT");
      decoders.forEach((d, i) => b.link(d, "HDMI OUT", overflow[i]!, "HDMI IN", { m: 2 }));
      b.link(mic, "Mic OUT", dsp, "Mic/Line IN");
      for (const [d, p] of [
        [encLectern, "Network"], [encProgram, "Network"], [decLed, "Network"], [decoders[0]!, "Network"], [decoders[1]!, "Network"],
        [cams[0]!, "PoE"], [cams[1]!, "PoE"], ...speakers.map((s) => [s, "PoE"] as const), [ap, "PoE"], [touch, "PoE"],
        [wireless, "Dante"], [dsp, "Dante"], [control, "LAN"], [stream, "LAN"], [mixer, "LAN"], [ledProc, "LAN"],
      ] as const)
        b.link(d, p, sw, "Port");
    },
  },
  {
    id: "classroom",
    name: "Classroom",
    group: "education",
    roomType: "classroom",
    description: "40-seat classroom: interactive display, lecture capture, voice lift",
    size: [9000, 7500],
    runM: 12,
    rackName: "Teaching lectern rack",
    rackLocation: "Teacher's lectern",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const rear = b.area("Rear wall", "wall", "south");
      const ceiling = b.area("Ceiling", "ceiling");
      const desk = b.area("Teacher's desk", "table");
      const display = b.add("display_86_touch", front, { name: "Interactive display" });
      const keypad = b.add("keypad", front, { ref: "CP" });
      const camera = b.add("ptz_camera_hdmi", rear, { name: "Lecture capture camera" });
      const mic = b.add("ceiling_mic_array", ceiling);
      const spk = b.many(4, "ceiling_speaker_6", ceiling, { name: "Ceiling speaker" });
      const docCam = b.add("document_camera", desk);
      const box = b.add("table_box", desk, { name: "Laptop connection box" });
      const lav = b.add("lavalier_wireless_mic", desk, { name: "Teacher's lavalier mic" });
      const switcher = b.add("presentation_switcher_usb", RACK);
      const dsp = b.add("dsp_amp", RACK);
      const sw = b.add("poe_switch_8", RACK);
      b.link(docCam, "HDMI OUT", switcher, "HDMI IN", { m: 2 });
      b.link(box, "HDMI rear", switcher, "HDMI IN", { m: 2 });
      b.link(box, "USB rear", switcher, "USB-C IN", { m: 2 });
      b.link(display, "Touch USB", switcher, "USB-C IN");
      b.link(switcher, "HDMI OUT", display, "HDMI IN");
      b.link(camera, "USB OUT", switcher, "USB device");
      b.link(dsp, "USB audio", switcher, "USB device", { m: 1 });
      b.link(lav, "Audio OUT", dsp, "Mic/Line IN", { m: 2 });
      spk.forEach((s) => b.link(dsp, "SPK OUT", s, "SPK IN"));
      for (const [d, p] of [[mic, "PoE"], [dsp, "Dante"], [keypad, "PoE"], [camera, "PoE"], [display, "LAN"], [switcher, "LAN"], [dsp, "LAN"]] as const) b.link(d, p, sw, "Port");
    },
  },
  {
    id: "video-wall",
    name: "Video wall",
    group: "building",
    description: "Lobby 2x2 video wall with signage, IPTV and background music",
    size: [12000, 9000],
    runM: 25,
    rackName: "Lobby AV rack",
    rackLocation: "Comms room",
    build: (b) => {
      const wall = b.area("Feature wall", "wall", "north");
      const ceiling = b.area("Ceiling", "ceiling");
      const desk = b.area("Reception desk", "table");
      const panels = b.many(4, "display_55", wall, { name: "Video wall display" });
      b.add("mount_video_wall", wall, { quantity: 4 });
      const spk = b.many(2, "ceiling_speaker_6", ceiling, { name: "Ceiling speaker" });
      const touch = b.add("touch_panel_7", desk, { ref: "CP" });
      const proc = b.add("video_wall_processor", RACK);
      const signage = b.add("digital_signage_player", RACK);
      const iptv = b.add("iptv_receiver", RACK);
      const player = b.add("media_player", RACK, { name: "Music player" });
      const amp = b.add("amplifier_2ch", RACK);
      const control = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_8", RACK);
      b.link(signage, "HDMI OUT", proc, "HDMI IN");
      b.link(iptv, "HDMI OUT", proc, "HDMI IN");
      b.link(player, "HDMI OUT", proc, "HDMI IN");
      panels.forEach((p) => b.link(proc, "HDMI OUT", p, "HDMI IN"));
      b.link(player, "LINE OUT", amp, "IN");
      spk.forEach((s) => b.link(amp, "SPK OUT", s, "SPK IN"));
      b.link(control, "RS-232", proc, "RS-232");
      b.link(control, "IR", iptv, "IR IN");
      for (const [d, p] of [[touch, "PoE"], [signage, "LAN"], [iptv, "LAN"], [player, "LAN"], [proc, "LAN"], [control, "LAN"]] as const) b.link(d, p, sw, "Port");
    },
  },
  {
    id: "retail-sports-bar",
    name: "Retail and sports bar",
    group: "hospitality",
    description: "Six screens on four TV sources, zoned audio and a bar touch panel",
    size: [18000, 12000],
    runM: 30,
    rackName: "Back-office rack",
    rackLocation: "Back office",
    build: (b) => {
      const bar = b.area("Bar wall", "wall", "north");
      const dining = b.area("Dining wall", "wall", "west");
      const ceiling = b.area("Ceiling", "ceiling");
      const patio = b.area("Patio", "other");
      const barTvs = b.many(3, "display_65", bar, { name: "Bar display" });
      const diningTvs = b.many(2, "display_75", dining, { name: "Dining display" });
      const patioTv = b.add("display_55", patio, { name: "Patio display" });
      const touch = b.add("touch_panel_7", bar, { ref: "CP" });
      const barSpk = b.many(3, "ceiling_speaker_6", ceiling, { name: "Bar speaker" });
      const pendants = b.many(2, "pendant_speaker", ceiling, { name: "Dining pendant" });
      const sub = b.add("subwoofer", ceiling);
      const ap = b.add("wireless_ap", ceiling);
      const patioSpk = b.many(2, "surface_speaker", patio, { name: "Patio speaker" });
      const boxes = b.many(4, "iptv_receiver", RACK, { name: "TV receiver" });
      const matrix = b.add("matrix_8x8", RACK);
      const deembed = b.add("audio_embedder", RACK);
      const bt = b.add("bluetooth_audio_receiver", RACK);
      const dsp = b.add("dsp_small", RACK);
      const amp = b.add("amplifier_4ch", RACK);
      const control = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_16", RACK);
      boxes.forEach((r) => b.link(r, "HDMI OUT", matrix, "HDMI IN"));
      [...barTvs, ...diningTvs, patioTv].forEach((t) => b.link(matrix, "HDMI OUT", t, "HDMI IN"));
      b.link(matrix, "HDMI OUT", deembed, "HDMI IN");
      b.link(deembed, "Audio OUT", dsp, "Mic/Line IN");
      b.link(bt, "LINE OUT", dsp, "Mic/Line IN");
      b.link(bt, "LINE OUT", dsp, "Mic/Line IN");
      for (let i = 0; i < 4; i++) b.link(dsp, "Line OUT", amp, "IN");
      b.chain(amp, "SPK OUT", barSpk, "SPK IN", "SPK THRU");
      b.chain(amp, "SPK OUT", pendants, "SPK IN", "SPK THRU");
      b.chain(amp, "SPK OUT", patioSpk, "SPK IN", "SPK THRU");
      b.link(amp, "SPK OUT", sub, "SPK IN");
      boxes.forEach((r) => b.link(control, "IR", r, "IR IN"));
      b.link(control, "RS-232", matrix, "RS-232");
      for (const [d, p] of [[touch, "PoE"], [ap, "PoE"], [control, "LAN"], [matrix, "LAN"], [dsp, "LAN"], ...boxes.map((r) => [r, "LAN"] as const)] as const) b.link(d, p, sw, "Port");
    },
  },
  {
    id: "residential",
    name: "Residential",
    group: "residential",
    description: "Home cinema with 7.2 surround, kitchen audio zone and whole-home Wi-Fi",
    size: [8000, 6000],
    runM: 15,
    rackName: "Media rack",
    rackLocation: "Media closet",
    build: (b) => {
      const tvWall = b.area("TV wall", "wall", "north");
      const ceiling = b.area("Living room ceiling", "ceiling");
      const rear = b.area("Rear wall", "wall", "south");
      const kitchen = b.area("Kitchen", "other");
      const tv = b.add("display_86", tvWall, { name: "Living room TV" });
      const lcr = ["Front L", "Center", "Front R"].map((n) => b.add("surface_speaker", tvWall, { name: `${n} speaker` }));
      const sub = b.add("powered_speaker", tvWall, { name: "Powered subwoofer" });
      const surrounds = ["Surround L", "Surround R"].map((n) => b.add("surface_speaker", rear, { name: `${n} speaker` }));
      const heights = ["Height L", "Height R"].map((n) => b.add("ceiling_speaker_6", ceiling, { name: `${n} speaker` }));
      const ap1 = b.add("wireless_ap", ceiling, { name: "Living room Wi-Fi" });
      const kitchenSpk = b.many(2, "ceiling_speaker_6", kitchen, { name: "Kitchen speaker" });
      const ap2 = b.add("wireless_ap", kitchen, { name: "Kitchen Wi-Fi" });
      const touch = b.add("touch_panel_7", kitchen, { ref: "CP" });
      const avr = b.add("av_receiver", RACK);
      const streamer = b.add("media_player", RACK, { name: "Streaming player" });
      const sat = b.add("iptv_receiver", RACK, { name: "TV / satellite receiver" });
      const bluray = b.add("bluray_player", RACK);
      const amp = b.add("amplifier_2ch", RACK, { name: "Kitchen zone amplifier" });
      const control = b.add("control_processor", RACK);
      const router = b.add("router_firewall", RACK);
      const sw = b.add("poe_switch_8", RACK);
      b.link(streamer, "HDMI OUT", avr, "HDMI IN");
      b.link(sat, "HDMI OUT", avr, "HDMI IN");
      b.link(bluray, "HDMI OUT", avr, "HDMI IN");
      b.link(avr, "HDMI OUT (eARC)", tv, "HDMI IN");
      b.link(avr, "Front L", lcr[0]!, "SPK IN");
      b.link(avr, "Center", lcr[1]!, "SPK IN");
      b.link(avr, "Front R", lcr[2]!, "SPK IN");
      b.link(avr, "Surround L", surrounds[0]!, "SPK IN");
      b.link(avr, "Surround R", surrounds[1]!, "SPK IN");
      b.link(avr, "Height L", heights[0]!, "SPK IN");
      b.link(avr, "Height R", heights[1]!, "SPK IN");
      b.link(avr, "Sub OUT", sub, "Line IN");
      b.link(avr, "Zone 2 L", amp, "IN");
      b.link(avr, "Zone 2 R", amp, "IN");
      kitchenSpk.forEach((s) => b.link(amp, "SPK OUT", s, "SPK IN"));
      b.link(control, "RS-232", avr, "RS-232");
      b.link(control, "IR", sat, "IR IN");
      b.link(router, "LAN", sw, "Port");
      for (const [d, p] of [[ap1, "PoE"], [ap2, "PoE"], [touch, "PoE"], [avr, "LAN"], [streamer, "LAN"], [control, "LAN"], [tv, "LAN"]] as const) b.link(d, p, sw, "Port");
    },
  },
  {
    id: "access-control",
    name: "Access control",
    group: "security",
    description: "Two controlled doors with card readers, locks, exit buttons and a video door station",
    size: [14000, 10000],
    runM: 30,
    rackName: "Security rack",
    rackLocation: "Comms room",
    build: (b) => {
      const entrance = b.area("Main entrance", "wall", "south");
      const office = b.area("Office door", "wall", "east");
      const reception = b.area("Reception desk", "table");
      const doors = [entrance, office].map((area, i) => ({
        reader: b.add("card_reader", area, { ref: "CR" }),
        lock: b.add("door_lock", area, { ref: "LK", name: i === 0 ? "Maglock" : "Electric strike" }),
        contact: b.add("door_contact", area, { ref: "DC" }),
        exit: b.add("request_to_exit", area, { ref: "RX" }),
      }));
      const doorStation = b.add("video_door_station", entrance, { ref: "IC" });
      const answer = b.add("touch_panel_7", reception, { name: "Intercom answering panel", ref: "IC" });
      const pc = b.add("room_pc", reception, { name: "Access control workstation" });
      const monitor = b.add("display_32", reception, { name: "Workstation monitor" });
      const panel = b.add("access_controller_2door", RACK, { ref: "AC" });
      const sw = b.add("poe_switch_8", RACK);
      for (const d of doors) {
        b.link(panel, "Reader", d.reader, "Reader bus");
        b.link(panel, "Lock", d.lock, "Lock IN");
        b.link(d.contact, "Contact OUT", panel, "Door contact");
        b.link(d.exit, "Contact OUT", panel, "Exit button");
      }
      b.link(pc, "HDMI OUT", monitor, "HDMI IN");
      for (const [d, p] of [[panel, "LAN"], [doorStation, "PoE"], [answer, "PoE"], [pc, "LAN"]] as const) b.link(d, p, sw, "Port");
    },
  },
  {
    id: "camera-system",
    name: "Camera system",
    group: "security",
    description: "Nine IP cameras on a PoE NVR, spot monitor and a security workstation",
    size: [30000, 20000],
    runM: 40,
    rackName: "Security rack",
    rackLocation: "Security office",
    build: (b) => {
      const entrance = b.area("Entrance", "wall", "south");
      const corridors = b.area("Corridors", "ceiling");
      const exterior = b.area("Building exterior", "wall", "north");
      const carPark = b.area("Parking lot", "other");
      const office = b.area("Security office", "table");
      const domesEntrance = b.many(2, "ip_camera_dome", entrance, { name: "Entrance dome camera" });
      const domesCorridor = b.many(3, "ip_camera_dome", corridors, { name: "Corridor dome camera" });
      const bullets = b.many(3, "ip_camera_bullet", exterior, { name: "Exterior camera" });
      const ptz = b.add("ip_camera_ptz_outdoor", carPark, { name: "Parking lot PTZ camera" });
      const spot = b.add("display_43", office, { name: "Spot monitor" });
      const pc = b.add("room_pc", office, { name: "Security workstation" });
      const monitors = b.many(2, "display_32", office, { name: "Workstation monitor" });
      const nvr = b.add("nvr_16_poe", RACK, { ref: "NVR" });
      const sw = b.add("poe_switch_8", RACK);
      for (const c of [...domesEntrance, ...domesCorridor, ...bullets, ptz]) b.link(nvr, "PoE", c, "PoE");
      b.link(nvr, "HDMI OUT", spot, "HDMI IN");
      monitors.forEach((m) => b.link(pc, "HDMI OUT", m, "HDMI IN"));
      b.link(nvr, "LAN", sw, "Port");
      b.link(pc, "LAN", sw, "Port");
    },
  },
  {
    id: "fire-system",
    name: "Fire system",
    group: "security",
    description: "Two-loop addressable fire alarm with sounders, call points and a repeater",
    size: [30000, 20000],
    runM: 25,
    rackName: "Fire panel",
    rackLocation: "",
    cables: { control: "bulk_fire_2c" },
    build: (b) => {
      const reception = b.area("Reception", "wall", "south");
      const ground = b.area("Ground floor ceiling", "ceiling");
      const exits = b.area("Exits and stairs", "wall", "west");
      const first = b.area("First floor", "other");
      const plant = b.area("Plant room", "other");
      const panel = b.add("fire_alarm_panel", reception, { ref: "FACP" });
      const repeater = b.add("fire_repeater_panel", exits, { ref: "FRP" });
      const loop1 = [
        ...b.many(3, "smoke_detector", ground, { name: "Smoke detector", ref: "SD" }),
        ...b.many(2, "manual_call_point", exits, { name: "Call point", ref: "MCP" }),
      ];
      const loop2 = [
        ...b.many(3, "smoke_detector", first, { name: "First floor smoke detector", ref: "SD" }),
        b.add("heat_detector", plant, { ref: "HD" }),
        b.add("manual_call_point", first, { name: "First floor call point", ref: "MCP" }),
      ];
      const sounders1 = b.many(2, "sounder_strobe", ground, { name: "Ground floor sounder", ref: "SB" });
      const sounders2 = b.many(2, "sounder_strobe", first, { name: "First floor sounder", ref: "SB" });
      const holder = b.add("door_holder", exits, { ref: "DH" });
      const relay = b.add("io_relay_module", plant, { name: "AV / PA shutdown relay", ref: "RL" });
      b.chain(panel, "Loop 1 OUT", loop1, "Loop IN", "Loop OUT", { to: panel, port: "Loop 1 IN" });
      b.chain(panel, "Loop 2 OUT", loop2, "Loop IN", "Loop OUT", { to: panel, port: "Loop 2 IN" });
      b.chain(panel, "Sounder circuit", sounders1, "Sounder IN", "Sounder OUT");
      b.chain(panel, "Sounder circuit", sounders2, "Sounder IN", "Sounder OUT");
      b.link(panel, "Relay OUT", holder, "Release IN");
      b.link(panel, "Relay OUT", relay, "I/O");
      b.link(panel, "Panel network", repeater, "Panel network");
    },
  },
  {
    id: "paging-sound-masking",
    name: "Paging and sound masking",
    group: "building",
    description: "Dante paging to three zones, background music and two masking zones",
    size: [30000, 20000],
    runM: 35,
    rackName: "Paging rack",
    rackLocation: "Comms room",
    build: (b) => {
      const office = b.area("Open office ceiling", "ceiling");
      const warehouse = b.area("Warehouse", "other");
      const exterior = b.area("Loading dock", "wall", "south");
      const reception = b.area("Reception desk", "table");
      const officeSpk = b.many(4, "ceiling_speaker_6", office, { name: "Office speaker" });
      const emitters1 = b.many(4, "sound_masking_emitter", office, { name: "Office masking emitter" });
      const emitters2 = b.many(2, "sound_masking_emitter", reception, { name: "Reception masking emitter" });
      const horns = b.many(2, "horn_speaker", warehouse, { name: "Warehouse horn" });
      const dockHorn = b.add("horn_speaker", exterior, { name: "Loading dock horn" });
      const station = b.add("paging_station", reception);
      const dsp = b.add("dsp_network", RACK);
      const amp = b.add("amplifier_4ch_dante", RACK);
      const iface = b.add("dante_interface_2x2", RACK);
      const masking = b.add("sound_masking_controller", RACK);
      const player = b.add("media_player", RACK, { name: "Background music player" });
      const sw = b.add("poe_switch_8", RACK);
      b.chain(amp, "SPK OUT", officeSpk, "SPK IN", "SPK THRU");
      b.chain(amp, "SPK OUT", horns, "Speaker IN", "Speaker THRU");
      b.link(amp, "SPK OUT", dockHorn, "Speaker IN");
      b.chain(masking, "Zone OUT", emitters1, "SPK IN", "SPK THRU");
      b.chain(masking, "Zone OUT", emitters2, "SPK IN", "SPK THRU");
      b.link(player, "LINE OUT", iface, "Audio IN", { m: 1 });
      b.link(iface, "LINE OUT", masking, "Audio IN", { m: 1 });
      for (const [d, p] of [[station, "PoE"], [dsp, "Dante"], [amp, "Dante"], [iface, "PoE"], [masking, "LAN"], [player, "LAN"]] as const) b.link(d, p, sw, "Port");
    },
  },
  {
    id: "network-room",
    name: "Network room",
    group: "building",
    roomType: "equipment",
    description: "Comms room: fiber in, firewall, core and access switches, patch panel, server, UPS",
    size: [4000, 3500],
    runM: 30,
    rackName: "Network rack",
    rackLocation: "Comms room",
    build: (b) => {
      const demarc = b.area("Demarc wall", "wall", "north");
      const floor = b.area("Office floor", "ceiling");
      const desks = b.area("Desks", "table");
      const ont = b.add("isp_ont", demarc, { name: "ISP fiber ONT", ref: "ONT" });
      const aps = b.many(4, "wireless_ap_high_density", floor, { name: "Wi-Fi access point" });
      const outlets = b.many(2, "wall_plate_lan", desks, { name: "Desk data outlet" });
      const firewall = b.add("router_firewall", RACK, { name: "Firewall / router" });
      const core = b.add("poe_switch_24", RACK, { name: "Core switch" });
      const access = b.add("poe_switch_48", RACK, { name: "Access switch" });
      const patch = b.add("patch_panel_12_pass", RACK, { ref: "PP" });
      const server = b.add("server_1u", RACK, { ref: "SV" });
      b.add("rack_shelf", RACK);
      b.add("rack_fan", RACK);
      const ups = b.add("ups_1500", RACK);
      b.link(ont, "LAN", firewall, "WAN", { m: 5 });
      b.link(firewall, "LAN", core, "Port");
      b.link(core, "SFP", access, "SFP", { cable: "fiber_om3_lc" });
      b.link(server, "LAN", core, "Port");
      b.link(server, "LAN", core, "Port");
      b.link(ups, "LAN", core, "Port");
      [...aps].forEach((ap) => {
        b.link(ap, "PoE", patch, "Rear");
        b.link(patch, "Front", access, "Port");
      });
      for (const o of outlets)
        for (let i = 0; i < 2; i++) {
          b.link(o, "RJ45", patch, "Rear");
          b.link(patch, "Front", access, "Port");
        }
    },
  },
];
