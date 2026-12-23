import { RACK, type StarterSpec } from "../starterBuilder";

/** Offices, meeting rooms and showrooms, from one person to a customer center. */
export const MEETING_STARTERS: StarterSpec[] = [
  {
    id: "focus-room",
    name: "Focus room",
    group: "meeting",
    roomType: "meeting",
    description: "One or two people: display, USB camera, speakerphone, laptop input",
    size: [2400, 2400],
    runM: 3,
    rackName: "",
    rackLocation: "",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const door = b.area("Door wall", "wall", "south");
      const desk = b.area("Desk", "table");
      const display = b.add("display_43", front);
      const camera = b.add("usb_conference_camera", front, { name: "Camera" });
      const pc = b.add("room_pc", front, { name: "Room PC" });
      const data = b.add("wall_plate_lan", front, { name: "Data outlet" });
      const sensor = b.add("room_scheduler", door, { name: "Booking panel" });
      const injector = b.add("poe_injector", door, { name: "Booking panel PoE injector" });
      const speakerphone = b.add("usb_speakerphone", desk);
      const laptop = b.add("laptop_input", desk);
      b.link(pc, "HDMI OUT", display, "HDMI IN");
      b.link(camera, "USB OUT", pc, "USB");
      b.link(speakerphone, "USB", pc, "USB");
      b.link(laptop, "HDMI OUT", display, "HDMI IN");
      b.link(pc, "LAN", data, "RJ45");
      b.link(injector, "PoE OUT", sensor, "PoE");
      b.link(data, "RJ45", injector, "Data IN");
    },
  },
  {
    id: "huddle-room",
    name: "Huddle room",
    group: "meeting",
    roomType: "meeting",
    description: "Two to six people: video bar, one display, table input, booking panel",
    size: [3600, 3000],
    runM: 5,
    rackName: "Display wall box",
    rackLocation: "Behind the display",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const door = b.area("Door wall", "wall", "south");
      const table = b.area("Table", "table");
      const display = b.add("display_65", front, { name: "Main display" });
      const bar = b.add("video_bar", front, { name: "Video bar" });
      const share = b.add("wireless_presentation", front);
      const booking = b.add("room_scheduler", door, { name: "Booking panel" });
      const touch = b.add("conferencing_touch_controller", table, { ref: "CP" });
      const box = b.add("table_box", table);
      const sw = b.add("poe_switch_8", RACK);
      b.link(bar, "HDMI OUT", display, "HDMI IN");
      b.link(box, "HDMI rear", bar, "HDMI IN");
      b.link(share, "HDMI OUT", display, "HDMI IN");
      b.net(sw, bar, display, share, booking, touch, box);
    },
  },
  {
    id: "large-conference-room",
    name: "Large conference room",
    group: "meeting",
    roomType: "meeting",
    description: "Up to 18 people: dual displays, two cameras, ceiling mics and speakers",
    size: [9500, 6000],
    runM: 15,
    rackName: "Conference rack",
    rackLocation: "Credenza or AV closet",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const rear = b.area("Rear wall", "wall", "south");
      const ceiling = b.area("Ceiling", "ceiling");
      const table = b.area("Table", "table");
      const displays = [b.add("display_86", front, { name: "People display" }), b.add("display_86", front, { name: "Content display" })];
      const front1 = b.add("ptz_camera_hdmi", front, { name: "Front camera" });
      const presenter = b.add("ptz_camera_ndi", rear, { name: "Presenter camera" });
      const mics = b.many(2, "ceiling_mic_array", ceiling, { name: "Ceiling mic array" });
      const spk = b.many(4, "ceiling_speaker_6", ceiling, { name: "Ceiling speaker" });
      const boxes = b.many(2, "table_box", table, { name: "Table box" });
      const touch = b.add("conferencing_touch_controller", table, { ref: "CP" });
      const codec = b.add("video_conference_codec", RACK, { name: "Room PC / codec", ref: "CD" });
      const tracker = b.add("camera_tracking", RACK, { name: "Camera switching processor" });
      const switcher = b.add("presentation_switcher_usb", RACK);
      const share = b.add("wireless_presentation", RACK);
      const dsp = b.add("dsp_amp", RACK);
      const sw = b.add("poe_switch_24", RACK);
      displays.forEach((d) => b.link(codec, "HDMI OUT", d, "HDMI IN"));
      boxes.forEach((x) => b.link(x, "HDMI rear", switcher, "HDMI IN"));
      boxes.forEach((x) => b.link(x, "USB rear", switcher, "USB-C IN"));
      b.link(switcher, "HDMI OUT", codec, "HDMI IN");
      b.link(share, "HDMI OUT", displays[1]!, "HDMI IN");
      b.link(front1, "USB OUT", codec, "USB");
      b.link(dsp, "USB audio", codec, "USB");
      spk.forEach((s) => b.link(dsp, "SPK OUT", s, "SPK IN"));
      b.net(sw, ...mics, front1, presenter, touch, tracker, codec, switcher, share, dsp, [dsp, "Dante"], ...displays);
    },
  },
  {
    id: "boardroom",
    name: "Boardroom",
    group: "meeting",
    roomType: "meeting",
    description: "Dual displays, table mics, tracking cameras, shades and lighting control",
    size: [11000, 7000],
    runM: 20,
    rackName: "Boardroom rack",
    rackLocation: "AV closet",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const rear = b.area("Rear wall", "wall", "south");
      const windows = b.area("Window wall", "wall", "east");
      const ceiling = b.area("Ceiling", "ceiling");
      const table = b.area("Boardroom table", "table");
      const displays = b.many(2, "display_98", front, { name: "Main display" });
      const front1 = b.add("ptz_camera_hdmi", front, { name: "Front camera" });
      const columns = b.many(2, "column_speaker", front, { name: "Front column speaker" });
      const confidence = b.add("display_65", rear, { name: "Confidence display" });
      const rearCam = b.add("ptz_camera_hdmi", rear, { name: "Presenter camera" });
      const shades = b.many(2, "shade_motor", windows, { name: "Window shade" });
      const spk = b.many(4, "ceiling_speaker_6", ceiling, { name: "Ceiling speaker" });
      const sensor = b.add("occupancy_sensor", ceiling);
      const mics = b.many(4, "table_mic_array", table, { name: "Table mic" });
      const cubbies = b.many(3, "cable_cubby", table, { name: "Table input" });
      const touch = b.add("touch_panel_10", table, { ref: "CP" });
      const matrix = b.add("matrix_8x8", RACK);
      const codec = b.add("video_conference_codec", RACK, { name: "Room PC / codec", ref: "CD" });
      const share = b.add("wireless_presentation", RACK);
      const capture = b.add("usb_capture", RACK, { name: "Camera USB capture" });
      const dsp = b.add("dsp_medium", RACK);
      const amp = b.add("amplifier_8ch", RACK);
      const control = b.add("control_processor", RACK);
      const lights = b.add("lighting_dimmer", RACK, { name: "Lighting controller" });
      const circuits = b.many(2, "lighting_circuit", ceiling, { name: "Lighting zone" });
      const sw = b.add("poe_switch_24", RACK);
      cubbies.forEach((c) => b.link(c, "HDMI rear", matrix, "HDMI IN"));
      b.link(share, "HDMI OUT", matrix, "HDMI IN");
      b.link(codec, "HDMI OUT", matrix, "HDMI IN");
      b.link(codec, "HDMI OUT", matrix, "HDMI IN");
      b.link(front1, "HDMI OUT", matrix, "HDMI IN");
      b.link(rearCam, "HDMI OUT", matrix, "HDMI IN");
      [...displays, confidence].forEach((d) => b.link(matrix, "HDMI OUT", d, "HDMI IN"));
      b.link(matrix, "HDMI OUT", codec, "HDMI IN");
      b.link(matrix, "HDMI OUT", capture, "HDMI IN");
      b.link(capture, "USB OUT", codec, "USB");
      b.link(dsp, "USB audio", codec, "USB");
      for (let i = 0; i < 6; i++) b.link(dsp, "Line OUT", amp, "Audio IN");
      columns.forEach((s) => b.link(amp, "Speaker OUT", s, "Speaker IN"));
      spk.forEach((s) => b.link(amp, "Speaker OUT", s, "SPK IN"));
      shades.forEach((s) => b.link(control, "Relay", s, "Control IN"));
      b.link(sensor, "Sensor OUT", control, "I/O");
      b.chain(lights, "DALI", circuits, "DALI IN", "DALI THRU");
      b.link(control, "RS-232", matrix, "RS-232");
      b.net(sw, ...mics, touch, front1, rearCam, codec, share, [dsp, "Dante"], dsp, amp, control, lights, matrix);
    },
  },
  {
    id: "executive-office",
    name: "Executive office",
    group: "meeting",
    roomType: "meeting",
    description: "Display and video bar, wireless sharing, lights and shades from a keypad",
    size: [5500, 4500],
    runM: 8,
    rackName: "Office wall rack",
    rackLocation: "Closet",
    build: (b) => {
      const front = b.area("Display wall", "wall", "north");
      const windows = b.area("Window wall", "wall", "east");
      const door = b.area("Door wall", "wall", "south");
      const ceiling = b.area("Ceiling", "ceiling");
      const desk = b.area("Desk", "table");
      const display = b.add("display_75", front);
      const bar = b.add("video_bar", front, { name: "Video bar" });
      const shades = b.many(2, "shade_motor", windows, { name: "Window shade" });
      const keypad = b.add("keypad", door, { name: "Lights and shades keypad", ref: "CP" });
      const lightsA = b.many(2, "lighting_circuit", ceiling, { name: "Lighting zone" });
      const ap = b.add("wireless_ap", ceiling);
      const input = b.add("cable_cubby", desk, { name: "Desk input" });
      const touch = b.add("conferencing_touch_controller", desk, { ref: "CP" });
      const share = b.add("wireless_presentation", RACK);
      const control = b.add("control_processor", RACK);
      const lights = b.add("lighting_dimmer", RACK, { name: "Lighting controller" });
      const sw = b.add("poe_switch_16", RACK);
      b.link(bar, "HDMI OUT", display, "HDMI IN");
      b.link(input, "HDMI rear", bar, "HDMI IN");
      b.link(share, "HDMI OUT", display, "HDMI IN");
      shades.forEach((s) => b.link(control, "Relay", s, "Control IN"));
      b.chain(lights, "DALI", lightsA, "DALI IN", "DALI THRU");
      b.net(sw, bar, display, keypad, ap, touch, share, control, lights);
    },
  },
  {
    id: "training-room",
    name: "Training room",
    group: "meeting",
    roomType: "classroom",
    description: "30 seats: projector, instructor desk, rear confidence display, voice lift",
    size: [11000, 8000],
    runM: 18,
    rackName: "Training rack",
    rackLocation: "Instructor desk or closet",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const rear = b.area("Rear wall", "wall", "south");
      const ceiling = b.area("Ceiling", "ceiling");
      const desk = b.area("Instructor desk", "table");
      const screen = b.add("screen_motorized_120", front, { name: "Projection screen" });
      const board = b.add("display_86_touch", front, { name: "Interactive display" });
      const confidence = b.add("display_55", rear, { name: "Confidence display" });
      const camera = b.add("ptz_camera_hdmi", rear, { name: "Instructor camera" });
      const projector = b.add("projector_5k", ceiling, { name: "Projector" });
      const mics = b.many(2, "ceiling_mic_array", ceiling, { name: "Ceiling mic array" });
      const spk = b.many(6, "ceiling_speaker_6", ceiling, { name: "Ceiling speaker" });
      const pc = b.add("room_pc", desk, { name: "Instructor PC" });
      const box = b.add("table_box", desk, { name: "Instructor laptop input" });
      const touch = b.add("touch_panel_10", desk, { ref: "CP" });
      const lav = b.add("lavalier_wireless_mic", desk, { name: "Instructor lavalier mic" });
      const matrix = b.add("matrix_4x4", RACK);
      const share = b.add("wireless_presentation", RACK);
      const tx = b.add("hdbaset_tx", RACK, { name: "Projector HDBaseT transmitter" });
      const dsp = b.add("dsp_small", RACK);
      const amp = b.add("amplifier_2ch", RACK);
      const control = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_16", RACK);
      b.link(pc, "HDMI OUT", matrix, "HDMI IN");
      b.link(box, "HDMI rear", matrix, "HDMI IN");
      b.link(share, "HDMI OUT", matrix, "HDMI IN");
      b.link(matrix, "HDMI OUT", tx, "HDMI IN");
      b.link(tx, "HDBT OUT", projector, "HDBT IN");
      b.link(matrix, "HDMI OUT", board, "HDMI IN");
      b.link(matrix, "HDMI OUT", confidence, "HDMI IN");
      b.link(board, "Touch USB", pc, "USB");
      b.link(camera, "USB OUT", pc, "USB");
      b.link(dsp, "USB audio", pc, "USB");
      b.link(lav, "Audio OUT", dsp, "Mic/Line IN");
      b.link(dsp, "Line OUT", amp, "IN");
      b.link(dsp, "Line OUT", amp, "IN");
      b.chain(amp, "SPK OUT", spk.slice(0, 3), "SPK IN", "SPK THRU");
      b.chain(amp, "SPK OUT", spk.slice(3), "SPK IN", "SPK THRU");
      b.link(control, "Relay", screen, "Trigger IN");
      b.link(control, "RS-232", projector, "RS-232");
      b.net(sw, ...mics, camera, touch, pc, share, [dsp, "Dante"], dsp, control, matrix);
    },
  },
  {
    id: "divisible-room",
    name: "Divisible room",
    group: "meeting",
    roomType: "meeting",
    description: "Two meeting rooms that work alone or as one when the wall opens",
    size: [14000, 7000],
    runM: 20,
    rackName: "Shared AV rack",
    rackLocation: "AV closet",
    build: (b) => {
      const control = b.add("control_processor", RACK);
      const matrix = b.add("matrix_8x8", RACK);
      const dsp = b.add("dsp_medium", RACK);
      const amp = b.add("amplifier_4ch", RACK);
      const sw = b.add("poe_switch_24", RACK);
      const wall = b.area("Movable wall", "other", [0.47, 0.1, 0.06, 0.8]);
      const sensor = b.add("door_contact", wall, { name: "Wall position sensor", ref: "SN" });
      b.link(sensor, "Contact OUT", control, "I/O");
      (["A", "B"] as const).forEach((n, i) => {
        const x = i * 0.53;
        const front = b.area(`Room ${n} display wall`, "wall", [x + 0.05, 0, 0.36, 0.07]);
        const ceiling = b.area(`Room ${n} ceiling`, "ceiling", [x + 0.02, 0.18, 0.42, 0.72]);
        const table = b.area(`Room ${n} table`, "table", [x + 0.1, 0.45, 0.26, 0.24]);
        const display = b.add("display_86", front, { name: `Room ${n} display` });
        const camera = b.add("ptz_camera_hdmi", front, { name: `Room ${n} camera` });
        const mic = b.add("ceiling_mic_array", ceiling, { name: `Room ${n} ceiling mic` });
        const spk = b.many(2, "ceiling_speaker_6", ceiling, { name: `Room ${n} speaker` });
        const box = b.add("table_box", table, { name: `Room ${n} table box` });
        const touch = b.add("touch_panel_10", table, { name: `Room ${n} touch panel`, ref: "CP" });
        const codec = b.add("room_pc", RACK, { name: `Room ${n} PC / codec`, ref: "CD" });
        b.link(box, "HDMI rear", matrix, "HDMI IN");
        b.link(codec, "HDMI OUT", matrix, "HDMI IN");
        b.link(matrix, "HDMI OUT", display, "HDMI IN");
        const audio = b.add("dante_usb_interface", RACK, { name: `Room ${n} PC audio interface` });
        b.link(camera, "USB OUT", codec, "USB");
        b.link(audio, "USB", codec, "USB");
        b.link(dsp, "Line OUT", amp, "IN");
        b.chain(amp, "SPK OUT", spk, "SPK IN", "SPK THRU");
        b.net(sw, camera, mic, touch, codec, display, audio);
      });
      b.net(sw, [dsp, "Dante"], dsp, matrix, control);
      b.link(control, "RS-232", matrix, "RS-232");
    },
  },
  {
    id: "experience-center",
    name: "Experience center",
    group: "meeting",
    roomType: "venue",
    description: "Customer showroom: LED wall, touch tables, demo zones, show control",
    size: [18000, 12000],
    runM: 30,
    rackName: "Showroom rack",
    rackLocation: "AV room",
    build: (b) => {
      const hero = b.area("Hero wall", "wall", "north");
      const ceiling = b.area("Ceiling", "ceiling");
      const tables = b.area("Touch tables", "table");
      const demo = b.area("Demo zone", "other");
      const welcome = b.area("Welcome desk", "other", [0.08, 0.68, 0.22, 0.2]);
      const cabinets = b.many(6, "led_wall_cabinet", hero, { name: "LED cabinet" });
      const spk = b.many(4, "ceiling_speaker_poe", ceiling, { name: "Ceiling speaker" });
      const lights = b.many(3, "studio_light", ceiling, { name: "Accent light" });
      const people = b.add("ip_camera_dome", ceiling, { name: "People-counting camera" });
      const touchTables = b.many(2, "display_65_touch", tables, { name: "Touch table" });
      const tablePcs = b.many(2, "room_pc", tables, { name: "Touch table PC" });
      const demos = b.many(3, "display_55", demo, { name: "Demo display" });
      const demoDec = b.many(3, "av_over_ip_decoder", demo, { name: "Demo display decoder" });
      const guide = b.add("touch_panel_10", welcome, { name: "Host touch panel", ref: "CP" });
      const sign = b.add("display_55", welcome, { name: "Welcome sign" });
      const signPlayer = b.add("digital_signage_player", welcome, { name: "Welcome sign player" });
      const led = b.add("led_wall_controller", RACK, { ref: "LP" });
      const server = b.add("server_1u", RACK, { name: "Show control server", ref: "SV" });
      const hero4k = b.many(2, "media_player", RACK, { name: "Hero wall player" });
      const enc = b.many(2, "av_over_ip_encoder", RACK, { name: "Content encoder" });
      const players = b.many(2, "media_player", RACK, { name: "Demo player" });
      const lighting = b.add("lighting_console", RACK, { name: "Lighting controller" });
      const dsp = b.add("dsp_network", RACK);
      const control = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_48", RACK);
      hero4k.forEach((p) => b.link(p, "HDMI OUT", led, "HDMI IN"));
      b.chain(led, "LED OUT", cabinets.slice(0, 3), "Data IN", "Data OUT");
      b.chain(led, "LED OUT", cabinets.slice(3), "Data IN", "Data OUT");
      touchTables.forEach((t, i) => {
        b.link(tablePcs[i]!, "HDMI OUT", t, "HDMI IN");
        b.link(t, "Touch USB", tablePcs[i]!, "USB");
      });
      demos.forEach((d, i) => b.link(demoDec[i]!, "HDMI OUT", d, "HDMI IN"));
      players.forEach((p, i) => b.link(p, "HDMI OUT", enc[i]!, "HDMI IN"));
      b.link(signPlayer, "HDMI OUT", sign, "HDMI IN");
      b.chain(lighting, "DMX OUT", lights, "DMX IN", "DMX THRU");
      b.net(sw, ...spk, people, ...tablePcs, ...demoDec, guide, signPlayer, led, server, ...hero4k, ...enc, ...players, lighting, [dsp, "Dante"], control);
    },
  },
];
