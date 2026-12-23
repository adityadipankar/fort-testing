import { RACK, type StarterSpec } from "../starterBuilder";

/** Civic rooms, transport, healthcare and production studios. */
export const GOVERNMENT_STARTERS: StarterSpec[] = [
  {
    id: "council-chamber",
    name: "Council chamber",
    group: "government",
    roomType: "auditorium",
    description: "Dais discussion mics, tracking cameras, public displays, record and livestream",
    size: [16000, 14000],
    runM: 25,
    rackName: "Chamber rack",
    rackLocation: "AV closet",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const dais = b.area("Dais", "table", [0.2, 0.16, 0.6, 0.14]);
      const podium = b.area("Public podium", "floor", [0.38, 0.44, 0.24, 0.12]);
      const ceiling = b.area("Ceiling", "ceiling");
      const clerk = b.area("Clerk's desk", "other", [0.04, 0.76, 0.26, 0.18]);
      const displays = b.many(2, "display_98", front, { name: "Public display" });
      const units = b.many(7, "delegate_unit", dais, { name: "Member mic unit" });
      const chair = b.add("delegate_unit", dais, { name: "Chair mic unit" });
      const view = b.many(2, "display_32", dais, { name: "Dais monitor" });
      const mic = b.add("gooseneck_mic", podium, { name: "Podium mic" });
      const laptop = b.add("wall_plate_hdbaset", podium, { name: "Podium laptop input" });
      const cams = b.many(3, "ptz_camera_sdi", ceiling, { name: "Chamber camera" });
      const spk = b.many(6, "ceiling_speaker_6", ceiling, { name: "Ceiling speaker" });
      const pc = b.add("room_pc", clerk, { name: "Agenda and voting PC" });
      const touch = b.add("touch_panel_10", clerk, { ref: "CP" });
      const central = b.add("conference_central_unit", RACK);
      const rx = b.add("hdbaset_rx", RACK, { name: "Podium input receiver" });
      const matrix = b.add("matrix_8x8", RACK);
      const mixer = b.add("video_mixer", RACK, { name: "Camera switcher" });
      const encoder = b.add("streaming_encoder", RACK, { name: "Recorder and stream encoder" });
      const dsp = b.add("dsp_medium", RACK);
      const amp = b.add("amplifier_2ch", RACK);
      const listening = b.add("assistive_listening", RACK);
      const control = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_16", RACK);
      b.chain(central, "Mic bus", [chair, ...units.slice(0, 3)], "Bus IN", "Bus OUT");
      b.chain(central, "Mic bus", units.slice(3), "Bus IN", "Bus OUT");
      b.link(mic, "Mic OUT", dsp, "Mic/Line IN");
      b.link(laptop, "HDBT OUT", rx, "HDBT IN");
      b.link(rx, "HDMI OUT", matrix, "HDMI IN");
      b.link(pc, "HDMI OUT", matrix, "HDMI IN");
      cams.forEach((c) => b.link(c, "SDI OUT", mixer, "SDI IN"));
      b.link(mixer, "PGM OUT", matrix, "HDMI IN");
      [...displays, ...view].forEach((d) => b.link(matrix, "HDMI OUT", d, "HDMI IN"));
      b.link(matrix, "HDMI OUT", mixer, "HDMI IN");
      b.link(matrix, "HDMI OUT", encoder, "HDMI IN");
      b.link(dsp, "Line OUT", amp, "IN");
      b.link(dsp, "Line OUT", amp, "IN");
      b.link(dsp, "Line OUT", listening, "Audio IN");
      b.link(dsp, "Line OUT", encoder, "Audio IN");
      b.chain(amp, "SPK OUT", spk.slice(0, 3), "SPK IN", "SPK THRU");
      b.chain(amp, "SPK OUT", spk.slice(3), "SPK IN", "SPK THRU");
      b.link(control, "RS-232", matrix, "RS-232");
      b.net(sw, ...cams, pc, touch, [central, "Dante"], central, mixer, encoder, [dsp, "Dante"], dsp, control, matrix);
    },
  },
  {
    id: "courtroom",
    name: "Courtroom",
    group: "government",
    roomType: "auditorium",
    description: "Evidence display at every position, mics, court recording, interpretation",
    size: [14000, 16000],
    runM: 25,
    rackName: "Courtroom rack",
    rackLocation: "AV equipment room",
    build: (b) => {
      const bench = b.area("Judge's bench", "table", [0.32, 0.06, 0.36, 0.1]);
      const witness = b.area("Witness stand", "table", [0.74, 0.1, 0.2, 0.1]);
      const jury = b.area("Jury box", "other", [0.78, 0.3, 0.18, 0.34]);
      const lectern = b.area("Evidence lectern", "table", [0.36, 0.34, 0.28, 0.1]);
      const counsel = b.area("Counsel tables", "table", [0.14, 0.54, 0.54, 0.12]);
      const gallery = b.area("Public gallery", "ceiling", [0.08, 0.76, 0.84, 0.18]);
      const judge = b.add("display_32", bench, { name: "Judge's monitor" });
      const judgeMic = b.add("gooseneck_mic", bench, { name: "Judge's mic" });
      const judgeTouch = b.add("touch_panel_7", bench, { name: "Judge's touch panel", ref: "CP" });
      const wit = b.add("display_65_touch", witness, { name: "Witness annotation display" });
      const witMic = b.add("gooseneck_mic", witness, { name: "Witness mic" });
      const juryView = b.many(3, "display_43", jury, { name: "Jury display" });
      const doc = b.add("document_camera", lectern, { name: "Evidence camera" });
      const input = b.add("table_box", lectern, { name: "Evidence laptop input" });
      const lecMic = b.add("gooseneck_mic", lectern, { name: "Lectern mic" });
      const tables = b.many(2, "cable_cubby", counsel, { name: "Counsel table input" });
      const views = b.many(2, "display_32", counsel, { name: "Counsel monitor" });
      const tableMics = b.many(2, "gooseneck_mic", counsel, { name: "Counsel mic" });
      const spk = b.many(4, "ceiling_speaker_6", gallery, { name: "Courtroom speaker" });
      const camera = b.add("ptz_camera_hdmi", gallery, { name: "Remote hearing camera" });
      const pub = b.add("display_86", gallery, { name: "Public display" });
      const matrix = b.add("matrix_16x16", RACK);
      const codec = b.add("video_conference_codec", RACK, { name: "Remote hearing codec", ref: "CD" });
      const recorder = b.add("streaming_encoder", RACK, { name: "Court recorder" });
      const dsp = b.add("dsp_medium", RACK);
      const interp = b.add("interpretation_system", RACK);
      const listening = b.add("assistive_listening", RACK);
      const amp = b.add("amplifier_2ch", RACK);
      const control = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_16", RACK);
      b.link(doc, "HDMI OUT", matrix, "HDMI IN");
      b.link(input, "HDMI rear", matrix, "HDMI IN");
      tables.forEach((t) => b.link(t, "HDMI rear", matrix, "HDMI IN"));
      b.link(codec, "HDMI OUT", matrix, "HDMI IN");
      [judge, wit, ...juryView, ...views, pub].forEach((d) => b.link(matrix, "HDMI OUT", d, "HDMI IN"));
      b.link(matrix, "HDMI OUT", codec, "HDMI IN");
      b.link(matrix, "HDMI OUT", recorder, "HDMI IN");
      b.link(camera, "USB OUT", codec, "USB");
      b.link(dsp, "USB audio", codec, "USB");
      [judgeMic, witMic, lecMic, ...tableMics].forEach((m) => b.link(m, "Mic OUT", dsp, "Mic/Line IN"));
      b.link(dsp, "Line OUT", amp, "IN");
      b.link(dsp, "Line OUT", recorder, "Audio IN");
      b.link(dsp, "Line OUT", listening, "Audio IN");
      b.link(dsp, "Line OUT", interp, "Audio IN");
      b.chain(amp, "SPK OUT", spk, "SPK IN", "SPK THRU");
      b.link(control, "RS-232", matrix, "RS-232");
      b.net(sw, judgeTouch, camera, codec, recorder, [dsp, "Dante"], dsp, interp, control, matrix);
    },
  },
  {
    id: "command-center",
    name: "Command center",
    group: "government",
    description: "Video wall, four operator desks, KVM from the server room, 24/7 power",
    size: [14000, 11000],
    runM: 25,
    rackName: "Server room rack",
    rackLocation: "Server room",
    build: (b) => {
      const wall = b.area("Video wall", "wall", "north");
      const desks = b.area("Operator desks", "table");
      const supervisor = b.area("Supervisor desk", "other", [0.36, 0.74, 0.28, 0.18]);
      const ceiling = b.area("Ceiling", "ceiling");
      const panels = b.many(4, "display_55", wall, { name: "Video wall display" });
      const consoles = b.many(4, "kvm_ip_rx", desks, { name: "Operator KVM receiver" });
      const monitors = b.many(8, "display_32", desks, { name: "Operator monitor" });
      const sup = b.add("kvm_ip_rx", supervisor, { name: "Supervisor KVM receiver" });
      const supMon = b.add("display_43", supervisor, { name: "Supervisor monitor" });
      const touch = b.add("touch_panel_10", supervisor, { ref: "CP" });
      const page = b.add("paging_station", supervisor, { name: "Supervisor paging mic" });
      const spk = b.many(4, "ceiling_speaker_poe", ceiling, { name: "Ceiling speaker" });
      const camera = b.add("ip_camera_dome", ceiling, { name: "Room camera" });
      const servers = b.many(4, "room_pc", RACK, { name: "Operator workstation" });
      const tx = b.many(4, "kvm_ip_tx", RACK, { name: "Workstation KVM transmitter" });
      const proc = b.add("video_wall_processor", RACK);
      const decs = b.many(3, "av_over_ip_decoder", RACK, { name: "Video wall source decoder" });
      const tv = b.add("iptv_receiver", RACK, { name: "News channel receiver" });
      const control = b.add("control_processor", RACK);
      const dsp = b.add("dsp_network", RACK);
      const ups = b.many(2, "ups_1500", RACK, { name: "UPS" });
      const sw = b.add("poe_switch_48", RACK, { name: "KVM and AV network switch" });
      servers.forEach((s, i) => {
        b.link(s, "HDMI OUT", tx[i]!, "HDMI IN");
        b.link(tx[i]!, "USB", s, "USB");
      });
      monitors.forEach((m, i) => b.link(consoles[Math.floor(i / 2)]!, "HDMI OUT", m, "HDMI IN"));
      b.link(sup, "HDMI OUT", supMon, "HDMI IN");
      decs.forEach((d) => b.link(d, "HDMI OUT", proc, "HDMI IN"));
      b.link(tv, "HDMI OUT", proc, "HDMI IN");
      panels.forEach((p) => b.link(proc, "HDMI OUT", p, "HDMI IN"));
      b.net(sw, ...consoles, sup, touch, page, ...spk, camera, ...servers, ...tx, proc, ...decs, tv, control, [dsp, "Dante"], ...ups);
    },
  },
  {
    id: "interpretation-hall",
    name: "Interpretation hall",
    group: "government",
    roomType: "auditorium",
    description: "Delegate mics, two interpreter booths, language channels by infrared",
    size: [18000, 14000],
    runM: 30,
    rackName: "Conference rack",
    rackLocation: "Technician's booth",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const table = b.area("Delegate table", "table");
      const ceiling = b.area("Ceiling", "ceiling");
      const boothA = b.area("Interpreter booth A", "other", [0.04, 0.78, 0.26, 0.16]);
      const boothB = b.area("Interpreter booth B", "other", [0.37, 0.78, 0.26, 0.16]);
      const tech = b.area("Technician's booth", "other", [0.7, 0.78, 0.26, 0.16]);
      const displays = b.many(2, "display_98", front, { name: "Main display" });
      const columns = b.many(2, "column_speaker", front, { name: "Floor language speaker" });
      const units = b.many(10, "delegate_unit", table, { name: "Delegate unit" });
      const cams = b.many(2, "ptz_camera_sdi", ceiling, { name: "Delegate camera" });
      const radiators = b.many(4, "ir_radiator", ceiling, { name: "Infrared radiator" });
      const consoles = [...b.many(2, "interpreter_console", boothA, { name: "Booth A console" }), ...b.many(2, "interpreter_console", boothB, { name: "Booth B console" })];
      const boothViews = [b.add("display_32", boothA, { name: "Booth A monitor" }), b.add("display_32", boothB, { name: "Booth B monitor" })];
      const pc = b.add("room_pc", tech, { name: "Conference management PC" });
      const touch = b.add("touch_panel_10", tech, { ref: "CP" });
      const central = b.add("conference_central_unit", RACK);
      const languages = b.add("language_transmitter", RACK);
      const matrix = b.add("matrix_8x8", RACK);
      const mixer = b.add("video_mixer", RACK, { name: "Camera switcher" });
      const recorder = b.add("streaming_encoder", RACK, { name: "Multi-language recorder" });
      const dsp = b.add("dsp_network", RACK);
      const amp = b.add("amplifier_4ch_dante", RACK);
      const sw = b.add("poe_switch_24", RACK);
      b.chain(central, "Mic bus", units.slice(0, 5), "Bus IN", "Bus OUT");
      b.chain(central, "Mic bus", units.slice(5), "Bus IN", "Bus OUT");
      b.chain(languages, "Radiator OUT", radiators.slice(0, 2), "RF IN", "RF THRU");
      b.chain(languages, "Radiator OUT", radiators.slice(2), "RF IN", "RF THRU");
      cams.forEach((c) => b.link(c, "SDI OUT", mixer, "SDI IN"));
      b.link(mixer, "PGM OUT", matrix, "HDMI IN");
      b.link(pc, "HDMI OUT", matrix, "HDMI IN");
      [...displays, ...boothViews].forEach((d) => b.link(matrix, "HDMI OUT", d, "HDMI IN"));
      b.link(matrix, "HDMI OUT", recorder, "HDMI IN");
      b.link(central, "LINE OUT", recorder, "Audio IN");
      columns.forEach((s) => b.link(amp, "SPK OUT", s, "Speaker IN"));
      b.net(sw, ...cams, ...consoles, pc, touch, [central, "Dante"], central, [languages, "Dante"], mixer, recorder, [dsp, "Dante"], [amp, "Dante"], matrix);
    },
  },
  {
    id: "transit-station",
    name: "Transit station",
    group: "government",
    description: "Platform announcements, passenger displays, help points and cameras",
    size: [50000, 20000],
    runM: 70,
    rackName: "Station comms rack",
    rackLocation: "Equipment room",
    build: (b) => {
      const p1 = b.area("Platform 1", "other", [0.03, 0.06, 0.94, 0.16]);
      const p2 = b.area("Platform 2", "other", [0.03, 0.32, 0.94, 0.16]);
      const hall = b.area("Ticket hall", "ceiling", [0.03, 0.6, 0.55, 0.32]);
      const office = b.area("Station office", "table", [0.66, 0.62, 0.3, 0.26]);
      const horns: ReturnType<typeof b.many>[] = [];
      const net: ReturnType<typeof b.many> = [];
      [p1, p2].forEach((p, i) => {
        const n = i + 1;
        horns.push(b.many(4, "horn_speaker", p, { name: `Platform ${n} speaker` }));
        const signs = b.many(2, "display_outdoor", p, { name: `Platform ${n} passenger display` });
        const player = b.add("room_pc", p, { name: `Platform ${n} display player` });
        const help = b.add("call_point", p, { name: `Platform ${n} help point`, ref: "HP" });
        const cams = b.many(2, "ip_camera_bullet", p, { name: `Platform ${n} camera` });
        signs.forEach((s) => b.link(player, "HDMI OUT", s, "HDMI IN"));
        net.push(player, help, ...cams);
      });
      const hallSpk = b.many(4, "ceiling_speaker_6", hall, { name: "Ticket hall speaker" });
      const board = b.many(2, "display_86", hall, { name: "Departures board" });
      const boardPc = b.add("room_pc", hall, { name: "Departures board player" });
      const mic = b.add("paging_station", office, { name: "Announcement mic" });
      const master = b.add("call_master_station", office, { name: "Help point master station", ref: "CS" });
      const spot = b.add("display_43", office, { name: "Camera monitor" });
      const nvr = b.add("server_1u", RACK, { name: "Video recording server", ref: "SV" });
      const announce = b.add("server_1u", RACK, { name: "Announcement and passenger information server", ref: "SV" });
      const decoder = b.add("iptv_receiver", RACK, { name: "Camera monitor decoder" });
      const dsp = b.add("dsp_network", RACK, { name: "Announcement DSP" });
      const amps = b.many(2, "amplifier_4ch_dante", RACK, { name: "70 V amplifier (main and backup)" });
      const ups = b.many(2, "ups_1500", RACK, { name: "UPS" });
      const sw = b.add("poe_switch_48", RACK);
      horns.forEach((h, i) => {
        b.chain(amps[0]!, "SPK OUT", h.slice(0, 2), "Speaker IN", "Speaker THRU");
        b.chain(amps[i === 0 ? 0 : 1]!, "SPK OUT", h.slice(2), "Speaker IN", "Speaker THRU");
      });
      b.chain(amps[1]!, "SPK OUT", hallSpk, "SPK IN", "SPK THRU");
      board.forEach((d) => b.link(boardPc, "HDMI OUT", d, "HDMI IN"));
      b.link(decoder, "HDMI OUT", spot, "HDMI IN");
      b.net(sw, ...net, boardPc, mic, master, nvr, announce, decoder, [dsp, "Dante"], ...amps.map((a) => [a, "Dante"] as [typeof a, string]), ...ups);
    },
  },
  {
    id: "operating-room",
    name: "Operating room",
    group: "healthcare",
    description: "Surgical sources to boom displays, recording and remote viewing",
    size: [8000, 7500],
    runM: 20,
    rackName: "OR integration rack",
    rackLocation: "Sub-sterile corridor",
    build: (b) => {
      const boom = b.area("Equipment boom", "other", [0.04, 0.1, 0.28, 0.26]);
      const surgical = b.area("Surgical field", "ceiling", [0.36, 0.3, 0.34, 0.36]);
      const wall = b.area("Display wall", "wall", "north");
      const nurse = b.area("Nurse's desk", "table", [0.66, 0.74, 0.28, 0.18]);
      const viewing = b.area("Viewing room", "other", [0.04, 0.7, 0.28, 0.24]);
      const sources = [b.add("medical_source", boom, { name: "Endoscope tower" }), b.add("medical_source", boom, { name: "Vital signs monitor" }), b.add("medical_source", boom, { name: "C-arm / X-ray" })];
      const boomViews = b.many(2, "display_32", surgical, { name: "Surgical boom display" });
      const roomCam = b.add("ptz_camera_hdmi", surgical, { name: "Room camera" });
      const mic = b.add("ceiling_mic_array", surgical, { name: "Ceiling mic array" });
      const spk = b.many(2, "ceiling_speaker_poe", surgical, { name: "Ceiling speaker" });
      const big = b.add("display_86", wall, { name: "Wall display" });
      const pc = b.add("room_pc", nurse, { name: "Patient records PC" });
      const touch = b.add("touch_panel_10", nurse, { ref: "CP" });
      const remote = b.add("display_75", viewing, { name: "Viewing room display" });
      const remoteDec = b.add("av_over_ip_decoder", viewing, { name: "Viewing room decoder" });
      const talk = b.add("paging_station", viewing, { name: "Viewing room talkback mic" });
      const matrix = b.add("matrix_8x8", RACK);
      const multi = b.add("multiviewer", RACK);
      const recorder = b.add("streaming_encoder", RACK, { name: "Procedure recorder" });
      const enc = b.add("av_over_ip_encoder", RACK, { name: "Viewing room encoder" });
      const codec = b.add("video_conference_codec", RACK, { name: "Remote consult codec", ref: "CD" });
      const dsp = b.add("dsp_small", RACK);
      const control = b.add("control_processor", RACK);
      const ups = b.add("ups_1500", RACK);
      const sw = b.add("poe_switch_24", RACK);
      sources.forEach((s) => b.link(s, "HDMI OUT", matrix, "HDMI IN"));
      b.link(roomCam, "HDMI OUT", matrix, "HDMI IN");
      b.link(pc, "HDMI OUT", matrix, "HDMI IN");
      b.link(codec, "HDMI OUT", matrix, "HDMI IN");
      boomViews.forEach((d) => b.link(matrix, "HDMI OUT", d, "HDMI IN"));
      for (let i = 0; i < 2; i++) b.link(matrix, "HDMI OUT", multi, "HDMI IN");
      b.link(multi, "HDMI OUT", big, "HDMI IN");
      for (const d of [recorder, enc, codec]) b.link(matrix, "HDMI OUT", d, "HDMI IN");
      b.link(remoteDec, "HDMI OUT", remote, "HDMI IN");
      b.link(dsp, "USB audio", codec, "USB");
      b.link(dsp, "Line OUT", recorder, "Audio IN");
      b.link(control, "RS-232", matrix, "RS-232");
      b.net(sw, roomCam, mic, ...spk, pc, touch, remoteDec, talk, matrix, recorder, enc, codec, [dsp, "Dante"], dsp, control, ups);
    },
  },
  {
    id: "simulation-lab",
    name: "Simulation lab",
    group: "healthcare",
    roomType: "classroom",
    description: "Patient simulation room, control room behind glass and a debrief room",
    size: [14000, 9000],
    runM: 20,
    rackName: "Simulation rack",
    rackLocation: "Control room",
    build: (b) => {
      const sim = b.area("Simulation room", "ceiling", [0.04, 0.08, 0.5, 0.5]);
      const bed = b.area("Patient bed", "table", [0.16, 0.26, 0.26, 0.16]);
      const control = b.area("Control room", "other", [0.04, 0.7, 0.5, 0.24]);
      const debrief = b.area("Debrief room", "other", [0.62, 0.08, 0.34, 0.86]);
      const cams = [...b.many(2, "ptz_camera_ndi", sim, { name: "Simulation PTZ camera" }), b.add("ptz_camera_ndi", sim, { name: "Overhead camera" })];
      const mic = b.add("ceiling_mic_array", sim, { name: "Ceiling mic array" });
      const voice = b.add("ceiling_speaker_poe", sim, { name: "Patient voice speaker" });
      const vitals = b.add("medical_source", bed, { name: "Vital signs simulator" });
      const vitalsView = b.add("display_32", bed, { name: "Vital signs display" });
      const vitalsSplit = b.add("hdmi_splitter_1x4", bed, { name: "Vital signs splitter" });
      const vitalsEnc = b.add("av_over_ip_encoder", bed, { name: "Vital signs encoder" });
      const pc = b.add("room_pc", control, { name: "Operator PC" });
      const monitors = b.many(2, "display_32", control, { name: "Operator monitor" });
      const talk = b.add("paging_station", control, { name: "Patient voice mic" });
      const touch = b.add("touch_panel_10", control, { ref: "CP" });
      const bigView = b.add("display_86", debrief, { name: "Debrief display" });
      const bar = b.add("video_bar", debrief, { name: "Debrief video bar" });
      const playback = b.add("room_pc", debrief, { name: "Debrief playback PC" });
      const server = b.add("server_1u", RACK, { name: "Recording and scoring server", ref: "SV" });
      const dsp = b.add("dsp_network", RACK);
      const proc = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_24", RACK);
      b.link(vitals, "HDMI OUT", vitalsSplit, "HDMI IN");
      b.link(vitalsSplit, "HDMI OUT", vitalsView, "HDMI IN");
      b.link(vitalsSplit, "HDMI OUT", vitalsEnc, "HDMI IN");
      monitors.forEach((m) => b.link(pc, "HDMI OUT", m, "HDMI IN"));
      b.link(playback, "HDMI OUT", bigView, "HDMI IN");
      b.link(bar, "USB OUT", playback, "USB");
      b.net(sw, ...cams, mic, voice, vitalsEnc, pc, talk, touch, playback, bar, server, [dsp, "Dante"], proc);
    },
  },
  {
    id: "patient-room",
    name: "Patient room",
    group: "healthcare",
    description: "Bedside TV and tablet, telehealth camera, door sign, lights and shade",
    size: [5000, 5500],
    runM: 15,
    rackName: "Floor comms rack",
    rackLocation: "Nurse station closet",
    build: (b) => {
      const foot = b.area("Footwall", "wall", "north");
      const head = b.area("Bedside", "table");
      const window = b.area("Window wall", "wall", "east");
      const door = b.area("Room door", "wall", "south");
      const ceiling = b.area("Ceiling", "ceiling");
      const tv = b.add("display_55", foot, { name: "Patient TV" });
      const box = b.add("iptv_receiver", foot, { name: "TV and education receiver" });
      const bar = b.add("video_bar", foot, { name: "Telehealth video bar" });
      const tablet = b.add("touch_panel_10", head, { name: "Bedside control tablet", ref: "CP" });
      const staff = b.add("wall_plate_lan", head, { name: "Clinical data outlet" });
      const shade = b.add("shade_motor", window, { name: "Window shade" });
      const sign = b.add("room_scheduler", door, { name: "Digital door sign" });
      const lights = b.many(2, "lighting_circuit", ceiling, { name: "Room light" });
      const observe = b.add("ip_camera_dome", ceiling, { name: "Patient observation camera" });
      const dimmer = b.add("lighting_dimmer", RACK, { name: "Lighting controller" });
      const shades = b.add("shade_controller", RACK);
      const server = b.add("server_1u", RACK, { name: "Room services server", ref: "SV" });
      const sw = b.add("poe_switch_16", RACK);
      b.link(box, "HDMI OUT", tv, "HDMI IN");
      b.link(bar, "HDMI OUT", tv, "HDMI IN");
      b.chain(dimmer, "DALI", lights, "DALI IN", "DALI THRU");
      b.link(shades, "Shade OUT", shade, "Control IN");
      b.link(staff, "RJ45", sw, "Port");
      b.net(sw, box, bar, tv, tablet, sign, observe, dimmer, shades, server);
    },
  },
  {
    id: "podcast-studio",
    name: "Podcast studio",
    group: "studio",
    roomType: "studio",
    description: "Four mics and headphones, three cameras, live switcher, recording",
    size: [6000, 5000],
    runM: 8,
    rackName: "Studio rack",
    rackLocation: "Producer's desk",
    build: (b) => {
      const table = b.area("Podcast table", "table");
      const walls = b.area("Camera positions", "ceiling");
      const back = b.area("Set wall", "wall", "north");
      const producer = b.area("Producer's desk", "other", [0.2, 0.74, 0.6, 0.18]);
      const mics = b.many(4, "gooseneck_mic", table, { name: "Host / guest mic" });
      const phones = b.many(4, "headphones", table, { name: "Headphones" });
      const cams = b.many(3, "ptz_camera_sdi", walls, { name: "Camera" });
      const lights = b.many(3, "studio_light", walls, { name: "Key light" });
      const set = b.add("display_75", back, { name: "Set display" });
      const console = b.add("audio_console_digital", producer, { name: "Podcast mixer" });
      const mixer = b.add("video_mixer", producer);
      const monitor = b.add("display_32", producer, { name: "Program monitor" });
      const pc = b.add("room_pc", producer, { name: "Remote guest and edit PC" });
      const lighting = b.add("lighting_console", producer);
      const speakers = b.many(2, "powered_speaker", producer, { name: "Studio monitor speaker" });
      const phoneAmp = b.add("headphone_amplifier", RACK);
      const split = b.add("hdmi_splitter_1x4", RACK, { name: "Program splitter" });
      const recorder = b.add("streaming_encoder", RACK, { name: "Recorder and stream encoder" });
      const sw = b.add("poe_switch_8", RACK);
      mics.forEach((m) => b.link(m, "Mic OUT", console, "MIC IN"));
      b.link(console, "LINE OUT", phoneAmp, "LINE IN");
      b.link(console, "LINE OUT", phoneAmp, "LINE IN");
      phones.forEach((p) => b.link(phoneAmp, "Phones OUT", p, "Phones IN"));
      speakers.forEach((s) => b.link(console, "LINE OUT", s, "Line IN"));
      b.link(console, "LINE OUT", recorder, "Audio IN");
      cams.forEach((c) => b.link(c, "SDI OUT", mixer, "SDI IN"));
      b.link(pc, "HDMI OUT", mixer, "HDMI IN");
      b.link(pc, "HDMI OUT", set, "HDMI IN");
      b.link(mixer, "PGM OUT", split, "HDMI IN");
      b.link(split, "HDMI OUT", monitor, "HDMI IN");
      b.link(split, "HDMI OUT", recorder, "HDMI IN");
      b.chain(lighting, "DMX OUT", lights, "DMX IN", "DMX THRU");
      b.net(sw, ...cams, mixer, pc, console, recorder, lighting);
    },
  },
  {
    id: "video-studio",
    name: "Video studio",
    group: "studio",
    roomType: "studio",
    description: "Three cameras, teleprompter, LED backdrop, control room and crew intercom",
    size: [12000, 9000],
    runM: 20,
    rackName: "Control room rack",
    rackLocation: "Control room",
    build: (b) => {
      const set = b.area("Set backdrop", "wall", "north");
      const floor = b.area("Studio floor", "floor");
      const grid = b.area("Lighting grid", "ceiling", [0.05, 0.1, 0.9, 0.5]);
      const control = b.area("Control room", "other", [0.2, 0.7, 0.6, 0.24]);
      const cabinets = b.many(6, "led_wall_cabinet", set, { name: "LED backdrop cabinet" });
      const cams = b.many(3, "ptz_camera_sdi", floor, { name: "Studio camera" });
      const prompter = b.add("teleprompter", floor);
      const confidence = b.add("display_55", floor, { name: "Presenter monitor" });
      const crew = b.many(2, "intercom_beltpack", floor, { name: "Floor crew beltpack" });
      const lights = b.many(6, "studio_light", grid, { name: "Studio light" });
      const console = b.add("audio_console_digital", control, { name: "Audio console" });
      const mixer = b.add("video_mixer", control);
      const views = b.many(2, "display_43", control, { name: "Control room monitor" });
      const graphics = b.add("room_pc", control, { name: "Graphics and prompter PC" });
      const lighting = b.add("lighting_console", control);
      const director = b.add("intercom_beltpack", control, { name: "Director's intercom" });
      const speakers = b.many(2, "powered_speaker", control, { name: "Control room speaker" });
      const matrix = b.add("matrix_8x8", RACK);
      const led = b.add("led_wall_controller", RACK, { ref: "LP" });
      const recorder = b.add("streaming_encoder", RACK, { name: "Recorder and stream encoder" });
      const wireless = b.add("wireless_mic_receiver_4ch", RACK, { name: "Wireless lavalier receiver" });
      const base = b.add("intercom_base", RACK);
      const media = b.add("media_player", RACK, { name: "Backdrop media player" });
      const sw = b.add("poe_switch_16", RACK);
      cams.forEach((c) => b.link(c, "SDI OUT", mixer, "SDI IN"));
      b.link(graphics, "HDMI OUT", mixer, "HDMI IN");
      b.link(graphics, "HDMI OUT", matrix, "HDMI IN");
      b.link(mixer, "PGM OUT", matrix, "HDMI IN");
      b.link(media, "HDMI OUT", matrix, "HDMI IN");
      for (const d of [prompter, confidence, ...views, led, recorder]) b.link(matrix, "HDMI OUT", d, "HDMI IN");
      b.chain(led, "LED OUT", cabinets.slice(0, 3), "Data IN", "Data OUT");
      b.chain(led, "LED OUT", cabinets.slice(3), "Data IN", "Data OUT");
      speakers.forEach((s) => b.link(console, "LINE OUT", s, "Line IN"));
      b.link(console, "LINE OUT", recorder, "Audio IN");
      b.chain(lighting, "DMX OUT", lights, "DMX IN", "DMX THRU");
      b.chain(base, "Party line", crew, "Party line IN", "Party line THRU");
      b.link(base, "Party line", director, "Party line IN");
      b.net(sw, ...cams, graphics, [console, "Dante"], mixer, lighting, led, recorder, [wireless, "Dante"], base, media, matrix);
    },
  },
];
