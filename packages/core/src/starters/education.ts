import { RACK, type StarterSpec } from "../starterBuilder";

/** Teaching rooms and whole-school systems. */
export const EDUCATION_STARTERS: StarterSpec[] = [
  {
    id: "seminar-room",
    name: "Seminar room",
    group: "education",
    roomType: "classroom",
    description: "Up to 30 seats on a budget: one display, soundbar, laptop input, keypad",
    size: [7500, 6000],
    runM: 8,
    rackName: "Wall rack",
    rackLocation: "Behind the display",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const ceiling = b.area("Ceiling", "ceiling");
      const desk = b.area("Teaching desk", "table");
      const display = b.add("display_86", front, { name: "Main display" });
      const bar = b.add("soundbar", front);
      const plate = b.add("wall_plate_hdmi", front, { name: "Laptop wall plate" });
      const keypad = b.add("keypad", front, { ref: "CP" });
      const camera = b.add("ip_camera_dome", ceiling, { name: "Support camera" });
      const webcam = b.add("usb_conference_camera", front, { name: "Webcam" });
      const pc = b.add("room_pc", desk, { name: "Teaching PC" });
      const laptop = b.add("laptop_input", desk);
      const switcher = b.add("presentation_switcher_4x1", RACK);
      const share = b.add("wireless_presentation", RACK);
      const sw = b.add("poe_switch_8", RACK);
      b.link(pc, "HDMI OUT", switcher, "HDMI IN");
      b.link(laptop, "HDMI OUT", plate, "HDMI front", { m: 3 });
      b.link(plate, "HDMI rear", switcher, "HDMI IN");
      b.link(share, "HDMI OUT", switcher, "HDMI IN");
      b.link(switcher, "HDMI OUT", display, "HDMI IN");
      b.link(switcher, "Audio OUT", bar, "Line IN");
      b.link(switcher, "RS-232", display, "RS-232");
      b.link(webcam, "USB OUT", pc, "USB");
      b.net(sw, keypad, camera, pc, share, switcher, display);
    },
  },
  {
    id: "hyflex-classroom",
    name: "HyFlex classroom",
    group: "education",
    roomType: "classroom",
    description: "In-room and remote students together: two cameras, ceiling mics, far-end display",
    size: [10000, 8000],
    runM: 15,
    rackName: "Lectern rack",
    rackLocation: "Teaching lectern",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const rear = b.area("Rear wall", "wall", "south");
      const ceiling = b.area("Ceiling", "ceiling");
      const desk = b.area("Lectern", "table");
      const board = b.add("display_86_touch", front, { name: "Interactive display" });
      const students = b.add("ptz_camera_hdmi", front, { name: "Student camera" });
      const farEnd = b.add("display_75", rear, { name: "Remote students display" });
      const teacher = b.add("ptz_camera_hdmi", rear, { name: "Teacher camera" });
      const mics = b.many(2, "ceiling_mic_array", ceiling, { name: "Ceiling mic array" });
      const spk = b.many(4, "ceiling_speaker_6", ceiling, { name: "Ceiling speaker" });
      const pc = b.add("room_pc", desk, { name: "Teaching PC" });
      const doc = b.add("document_camera", desk);
      const box = b.add("table_box", desk, { name: "Laptop input" });
      const touch = b.add("touch_panel_10", desk, { ref: "CP" });
      const lav = b.add("lavalier_wireless_mic", desk, { name: "Teacher's lavalier mic" });
      const matrix = b.add("matrix_8x8", RACK);
      const capture = b.add("usb_capture", RACK, { name: "Camera USB capture" });
      const recorder = b.add("streaming_encoder", RACK, { name: "Lecture capture recorder" });
      const dsp = b.add("dsp_amp", RACK);
      const control = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_16", RACK);
      b.link(pc, "HDMI OUT", matrix, "HDMI IN");
      b.link(pc, "HDMI OUT", matrix, "HDMI IN");
      for (const s of [doc, students, teacher]) b.link(s, "HDMI OUT", matrix, "HDMI IN");
      b.link(box, "HDMI rear", matrix, "HDMI IN");
      b.link(matrix, "HDMI OUT", board, "HDMI IN");
      b.link(matrix, "HDMI OUT", farEnd, "HDMI IN");
      b.link(matrix, "HDMI OUT", capture, "HDMI IN");
      b.link(matrix, "HDMI OUT", recorder, "HDMI IN");
      b.link(matrix, "HDMI OUT", recorder, "HDMI IN");
      b.link(capture, "USB OUT", pc, "USB");
      b.link(dsp, "USB audio", pc, "USB");
      b.link(board, "Touch USB", pc, "USB");
      b.link(lav, "Audio OUT", dsp, "Mic/Line IN");
      spk.forEach((s) => b.link(dsp, "SPK OUT", s, "SPK IN"));
      b.link(control, "RS-232", matrix, "RS-232");
      b.net(sw, students, teacher, ...mics, touch, pc, [dsp, "Dante"], dsp, recorder, control, matrix);
    },
  },
  {
    id: "active-learning-classroom",
    name: "Active learning classroom",
    group: "education",
    roomType: "classroom",
    description: "Four student pods with their own display and input, shared from the front",
    size: [13000, 10000],
    runM: 20,
    rackName: "Classroom rack",
    rackLocation: "Teaching lectern",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const ceiling = b.area("Ceiling", "ceiling");
      const desk = b.area("Lectern", "table", [0.38, 0.14, 0.24, 0.12]);
      const mains = b.many(2, "display_98", front, { name: "Main display" });
      const mainDec = b.many(2, "av_over_ip_decoder", front, { name: "Main display decoder" });
      const camera = b.add("ptz_camera_ndi", ceiling, { name: "Classroom camera" });
      const mics = b.many(2, "ceiling_mic_array", ceiling, { name: "Ceiling mic array" });
      const spk = b.many(6, "ceiling_speaker_6", ceiling, { name: "Ceiling speaker" });
      const pc = b.add("room_pc", desk, { name: "Teaching PC" });
      const box = b.add("table_box", desk, { name: "Teacher laptop input" });
      const touch = b.add("touch_panel_10", desk, { ref: "CP" });
      const encoders = b.many(2, "av_over_ip_encoder", RACK, { name: "Lectern encoder" });
      const dsp = b.add("dsp_small", RACK);
      const amp = b.add("amplifier_2ch", RACK);
      const control = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_48", RACK);
      b.link(pc, "HDMI OUT", encoders[0]!, "HDMI IN");
      b.link(box, "HDMI rear", encoders[1]!, "HDMI IN");
      mains.forEach((d, i) => b.link(mainDec[i]!, "HDMI OUT", d, "HDMI IN"));
      b.link(dsp, "USB audio", pc, "USB");
      b.link(dsp, "Line OUT", amp, "IN");
      b.link(dsp, "Line OUT", amp, "IN");
      b.chain(amp, "SPK OUT", spk.slice(0, 3), "SPK IN", "SPK THRU");
      b.chain(amp, "SPK OUT", spk.slice(3), "SPK IN", "SPK THRU");
      const spots: [number, number][] = [[0.1, 0.36], [0.6, 0.36], [0.1, 0.66], [0.6, 0.66]];
      spots.forEach(([x, y], i) => {
        const pod = b.area(`Student pod ${i + 1}`, "table", [x, y, 0.3, 0.18]);
        const display = b.add("display_55", pod, { name: `Pod ${i + 1} display` });
        const dec = b.add("av_over_ip_decoder", pod, { name: `Pod ${i + 1} decoder` });
        const enc = b.add("av_over_ip_encoder", pod, { name: `Pod ${i + 1} encoder` });
        const input = b.add("cable_cubby", pod, { name: `Pod ${i + 1} laptop input` });
        b.link(dec, "HDMI OUT", display, "HDMI IN");
        b.link(input, "HDMI rear", enc, "HDMI IN");
        b.net(sw, dec, enc);
      });
      b.net(sw, ...mainDec, camera, ...mics, touch, pc, ...encoders, [dsp, "Dante"], dsp, control);
    },
  },
  {
    id: "lecture-hall",
    name: "Lecture hall",
    group: "education",
    roomType: "auditorium",
    description: "150 seats: dual projection, lecture capture, wireless mics, assistive listening",
    size: [16000, 18000],
    runM: 30,
    rackName: "Lecture hall rack",
    rackLocation: "Projection booth",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const rear = b.area("Rear wall", "wall", "south");
      const ceiling = b.area("Ceiling", "ceiling");
      const lectern = b.area("Lectern", "table", [0.36, 0.12, 0.28, 0.1]);
      const screens = [b.add("screen_motorized_120", front, { name: "Left screen" }), b.add("screen_motorized_120", front, { name: "Right screen" })];
      const columns = b.many(2, "column_speaker", front, { name: "Main column speaker" });
      const confidence = b.add("display_55", rear, { name: "Confidence display" });
      const camera = b.add("ptz_camera_sdi", rear, { name: "Lecture capture camera" });
      const projectors = [b.add("projector_8k", ceiling, { name: "Left projector" }), b.add("projector_8k", ceiling, { name: "Right projector" })];
      const spk = b.many(6, "ceiling_speaker_6", ceiling, { name: "Ceiling speaker" });
      const audienceCam = b.add("ptz_camera_ndi", front, { name: "Audience camera" });
      const pc = b.add("room_pc", lectern, { name: "Lectern PC" });
      const box = b.add("table_box", lectern, { name: "Laptop input" });
      const doc = b.add("document_camera", lectern);
      const mic = b.add("gooseneck_mic", lectern, { name: "Lectern microphone" });
      const touch = b.add("touch_panel_10", lectern, { ref: "CP" });
      const matrix = b.add("matrix_8x8", RACK);
      const tx = b.many(2, "hdbaset_tx", RACK, { name: "Projector HDBaseT transmitter" });
      const recorder = b.add("streaming_encoder", RACK, { name: "Lecture capture recorder" });
      const wireless = b.add("wireless_mic_receiver_4ch", RACK);
      const dsp = b.add("dsp_medium", RACK);
      const amp = b.add("amplifier_4ch", RACK);
      const listening = b.add("assistive_listening", RACK);
      const control = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_24", RACK);
      b.link(pc, "HDMI OUT", matrix, "HDMI IN");
      b.link(pc, "HDMI OUT", matrix, "HDMI IN");
      b.link(box, "HDMI rear", matrix, "HDMI IN");
      b.link(doc, "HDMI OUT", matrix, "HDMI IN");
      tx.forEach((t, i) => {
        b.link(matrix, "HDMI OUT", t, "HDMI IN");
        b.link(t, "HDBT OUT", projectors[i]!, "HDBT IN");
      });
      b.link(matrix, "HDMI OUT", confidence, "HDMI IN");
      b.link(matrix, "HDMI OUT", recorder, "HDMI IN");
      b.link(camera, "SDI OUT", recorder, "SDI IN");
      b.link(mic, "Mic OUT", dsp, "Mic/Line IN");
      for (let i = 0; i < 4; i++) b.link(dsp, "Line OUT", amp, "IN");
      b.link(dsp, "Line OUT", listening, "Audio IN");
      b.link(dsp, "Line OUT", recorder, "Audio IN");
      columns.forEach((c) => b.link(amp, "SPK OUT", c, "Speaker IN"));
      b.chain(amp, "SPK OUT", spk.slice(0, 3), "SPK IN", "SPK THRU");
      b.chain(amp, "SPK OUT", spk.slice(3), "SPK IN", "SPK THRU");
      screens.forEach((s) => b.link(control, "Relay", s, "Trigger IN"));
      b.link(control, "RS-232", matrix, "RS-232");
      b.net(sw, camera, audienceCam, touch, pc, ...projectors, recorder, [wireless, "Dante"], [dsp, "Dante"], dsp, control, matrix);
    },
  },
  {
    id: "school-pa",
    name: "School PA and bells",
    group: "education",
    description: "Office paging, bells and clocks, classroom call-in, corridors and playground",
    size: [40000, 25000],
    runM: 50,
    rackName: "PA head end",
    rackLocation: "Main office comms closet",
    build: (b) => {
      const office = b.area("Main office", "table", [0.04, 0.06, 0.26, 0.2]);
      const classrooms = b.area("Classrooms", "ceiling", [0.36, 0.06, 0.6, 0.32]);
      const corridor = b.area("Corridors", "ceiling", [0.04, 0.46, 0.92, 0.12]);
      const gym = b.area("Gym", "other", [0.04, 0.68, 0.4, 0.26]);
      const outside = b.area("Playground", "other", [0.52, 0.68, 0.44, 0.26]);
      const console = b.add("paging_station", office, { name: "Office paging console" });
      const principal = b.add("call_master_station", office, { name: "Principal's call station", ref: "CS" });
      const rooms = b.many(6, "ip_speaker_talkback", classrooms, { name: "Classroom speaker" });
      const buttons = b.many(6, "call_button", classrooms, { name: "Classroom call button", ref: "CB" });
      const clocks = b.many(3, "ip_clock", corridor, { name: "Corridor clock", ref: "CK" });
      const hall = b.many(6, "ceiling_speaker_6", corridor, { name: "Corridor speaker" });
      const gymHorns = b.many(2, "horn_speaker", gym, { name: "Gym horn" });
      const outHorns = b.many(2, "horn_speaker", outside, { name: "Playground horn" });
      const server = b.add("server_1u", RACK, { name: "Paging and bell server", ref: "SV" });
      const dsp = b.add("dsp_network", RACK);
      const amp = b.add("amplifier_4ch_dante", RACK, { name: "70 V amplifier" });
      const ups = b.add("ups_1500", RACK);
      const sw = b.add("poe_switch_24", RACK);
      rooms.forEach((r, i) => b.link(buttons[i]!, "Contact OUT", r, "Call IN", { m: 6 }));
      b.chain(amp, "SPK OUT", hall, "SPK IN", "SPK THRU");
      b.chain(amp, "SPK OUT", gymHorns, "Speaker IN", "Speaker THRU");
      b.chain(amp, "SPK OUT", outHorns, "Speaker IN", "Speaker THRU");
      b.net(sw, console, principal, ...rooms, ...clocks, server, [dsp, "Dante"], [amp, "Dante"], ups);
    },
  },
  {
    id: "school-gym",
    name: "School gym",
    group: "education",
    roomType: "venue",
    description: "Speech and music for sports and assemblies, wireless mics, scoreboard display",
    size: [30000, 20000],
    runM: 35,
    rackName: "Gym rack",
    rackLocation: "Equipment store",
    build: (b) => {
      const court = b.area("Court ceiling", "ceiling");
      const end = b.area("End wall", "wall", "north");
      const table = b.area("Scorer's table", "table");
      const door = b.area("Entrance wall", "wall", "south");
      const mains = b.many(4, "surface_speaker", court, { name: "Court speaker" });
      const subs = b.many(2, "subwoofer", court, { name: "Subwoofer" });
      const score = b.add("display_98", end, { name: "Scoreboard display" });
      const projector = b.add("projector_8k", court, { name: "Assembly projector" });
      const screen = b.add("screen_motorized_120", end, { name: "Assembly screen" });
      const scorePc = b.add("room_pc", table, { name: "Scoreboard computer" });
      const mic = b.add("gooseneck_mic", table, { name: "Announcer mic" });
      const music = b.add("bluetooth_audio_receiver", table, { name: "Coach's music input" });
      const plate = b.add("wall_plate_hdbaset", door, { name: "Laptop wall input" });
      const touch = b.add("touch_panel_7", door, { ref: "CP" });
      const rx = b.add("hdbaset_rx", RACK, { name: "Wall input receiver" });
      const wireless = b.add("wireless_mic_receiver_4ch", RACK);
      const dsp = b.add("dsp_medium", RACK);
      const amp = b.add("amplifier_8ch", RACK);
      const listening = b.add("assistive_listening", RACK);
      const control = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_16", RACK);
      b.link(scorePc, "HDMI OUT", score, "HDMI IN");
      b.link(plate, "HDBT OUT", rx, "HDBT IN");
      b.link(rx, "HDMI OUT", projector, "HDMI IN");
      b.link(mic, "Mic OUT", dsp, "Mic/Line IN");
      b.link(music, "LINE OUT", dsp, "Mic/Line IN");
      b.link(music, "LINE OUT", dsp, "Mic/Line IN");
      for (let i = 0; i < 6; i++) b.link(dsp, "Line OUT", amp, "Audio IN");
      b.link(dsp, "Line OUT", listening, "Audio IN");
      [...mains, ...subs].forEach((s) => b.link(amp, "Speaker OUT", s, "SPK IN"));
      b.link(control, "Relay", screen, "Trigger IN");
      b.net(sw, scorePc, touch, projector, [wireless, "Dante"], [dsp, "Dante"], dsp, amp, control);
    },
  },
  {
    id: "esports-lab",
    name: "Esports lab",
    group: "education",
    roomType: "venue",
    description: "Six gaming PCs, casters' desk, live switcher, spectator displays and stream",
    size: [12000, 9000],
    runM: 15,
    rackName: "Production rack",
    rackLocation: "Production desk",
    build: (b) => {
      const players = b.area("Player desks", "table");
      const wall = b.area("Spectator wall", "wall", "north");
      const casters = b.area("Casters' desk", "other");
      const production = b.area("Production desk", "other", [0.04, 0.72, 0.24, 0.22]);
      const ceiling = b.area("Ceiling", "ceiling");
      const pcs = b.many(6, "room_pc", players, { name: "Gaming PC" });
      const monitors = b.many(6, "display_32", players, { name: "Gaming monitor" });
      const big = b.many(3, "display_86", wall, { name: "Spectator display" });
      const cam = b.many(2, "ptz_camera_sdi", ceiling, { name: "Player camera" });
      const spk = b.many(4, "ceiling_speaker_6", ceiling, { name: "Ceiling speaker" });
      const casterCam = b.add("ptz_camera_sdi", casters, { name: "Caster camera" });
      const casterMics = b.many(2, "gooseneck_mic", casters, { name: "Caster mic" });
      const casterView = b.add("display_32", casters, { name: "Caster monitor" });
      const mixer = b.add("video_mixer", production);
      const multi = b.add("display_43", production, { name: "Production monitor" });
      const observer = b.add("room_pc", production, { name: "Observer PC" });
      const matrix = b.add("matrix_16x16", RACK);
      const encoder = b.add("streaming_encoder", RACK);
      const dsp = b.add("dsp_amp", RACK);
      const deembed = b.add("audio_embedder", RACK, { name: "Game audio de-embedder" });
      const sw = b.add("poe_switch_24", RACK, { name: "Game and AV network switch" });
      pcs.forEach((p, i) => {
        b.link(p, "HDMI OUT", monitors[i]!, "HDMI IN");
        b.link(p, "HDMI OUT", matrix, "HDMI IN");
      });
      b.link(observer, "HDMI OUT", matrix, "HDMI IN");
      big.forEach((d) => b.link(matrix, "HDMI OUT", d, "HDMI IN"));
      b.link(matrix, "HDMI OUT", casterView, "HDMI IN");
      b.link(matrix, "HDMI OUT", mixer, "HDMI IN");
      b.link(matrix, "HDMI OUT", mixer, "HDMI IN");
      b.link(matrix, "HDMI OUT", deembed, "HDMI IN");
      b.link(matrix, "HDMI OUT", multi, "HDMI IN");
      [...cam, casterCam].forEach((c) => b.link(c, "SDI OUT", mixer, "SDI IN"));
      b.link(mixer, "PGM OUT", matrix, "HDMI IN");
      b.link(matrix, "HDMI OUT", encoder, "HDMI IN");
      casterMics.forEach((m) => b.link(m, "Mic OUT", dsp, "Mic/Line IN"));
      b.link(deembed, "Audio OUT", dsp, "Mic/Line IN");
      spk.forEach((s) => b.link(dsp, "SPK OUT", s, "SPK IN"));
      b.net(sw, ...pcs, observer, ...cam, casterCam, mixer, encoder, matrix, dsp);
    },
  },
];
