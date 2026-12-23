import { RACK, type StarterSpec } from "../starterBuilder";

/** Houses of worship, stages, arenas and touring rigs. */
export const VENUE_STARTERS: StarterSpec[] = [
  {
    id: "small-church",
    name: "Small church",
    group: "venue",
    roomType: "venue",
    description: "150 seats: digital mixer, main speakers, lyrics display, simple livestream",
    size: [14000, 20000],
    runM: 25,
    rackName: "Sound booth rack",
    rackLocation: "Sound booth",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const stage = b.area("Platform", "floor");
      const booth = b.area("Sound booth", "other", [0.35, 0.8, 0.3, 0.14]);
      const mains = b.many(2, "column_speaker", front, { name: "Main speaker" });
      const lyrics = b.many(2, "display_86", front, { name: "Lyrics display" });
      const mics = b.many(3, "boundary_mic", stage, { name: "Choir mic" });
      const pulpit = b.add("gooseneck_mic", stage, { name: "Pulpit mic" });
      const di = b.many(2, "di_box", stage, { name: "Keyboard / guitar DI" });
      const wedges = b.many(2, "stage_monitor", stage, { name: "Stage monitor" });
      const stagebox = b.add("dante_stagebox", stage, { name: "Stage box" });
      const console = b.add("audio_console_digital", booth, { name: "Digital mixer" });
      const pc = b.add("room_pc", booth, { name: "Lyrics and slides PC" });
      const camera = b.add("ptz_camera_sdi", booth, { name: "Livestream camera" });
      const mixer = b.add("video_mixer", booth, { name: "Livestream switcher" });
      const splitter = b.add("hdmi_splitter_1x4", RACK);
      const encoder = b.add("streaming_encoder", RACK);
      const wireless = b.add("wireless_mic_receiver_4ch", RACK);
      const amp = b.add("amplifier_4ch", RACK);
      const listening = b.add("assistive_listening", RACK);
      const sw = b.add("poe_switch_8", RACK);
      [...mics, pulpit].forEach((m) => b.link(m, "Mic OUT", stagebox, "MIC IN", { m: 6 }));
      di.forEach((d) => b.link(d, "Mic OUT", stagebox, "MIC IN", { m: 6 }));
      for (let i = 0; i < 4; i++) b.link(console, "LINE OUT", amp, "IN");
      mains.forEach((s) => b.link(amp, "SPK OUT", s, "Speaker IN"));
      wedges.forEach((s) => b.link(amp, "SPK OUT", s, "Speaker IN"));
      b.link(console, "LINE OUT", listening, "Audio IN");
      b.link(console, "LINE OUT", encoder, "Audio IN");
      b.link(pc, "HDMI OUT", splitter, "HDMI IN");
      lyrics.forEach((d) => b.link(splitter, "HDMI OUT", d, "HDMI IN"));
      b.link(splitter, "HDMI OUT", mixer, "HDMI IN");
      b.link(camera, "SDI OUT", mixer, "SDI IN");
      b.link(mixer, "PGM OUT", encoder, "HDMI IN");
      b.net(sw, camera, [stagebox, "Dante"], [console, "Dante"], [wireless, "Dante"], pc, encoder, mixer);
    },
  },
  {
    id: "large-church",
    name: "Large church",
    group: "venue",
    roomType: "auditorium",
    description: "800 seats: line arrays, LED wall, three cameras, broadcast mix, overflow room",
    size: [32000, 30000],
    runM: 50,
    rackName: "Main AV rack",
    rackLocation: "AV room",
    build: (b) => {
      const front = b.area("LED wall", "wall", "north");
      const ceiling = b.area("Ceiling and rigging", "ceiling");
      const stage = b.area("Stage", "floor");
      const booth = b.area("Front of house", "other", [0.38, 0.8, 0.24, 0.14]);
      const broadcast = b.area("Broadcast room", "other", [0.04, 0.8, 0.24, 0.14]);
      const overflow = b.area("Overflow room", "other", [0.72, 0.8, 0.24, 0.14]);
      const cabinets = b.many(8, "led_wall_cabinet", front, { name: "LED cabinet" });
      const arrays = [b.add("line_array", ceiling, { name: "Line array L" }), b.add("line_array", ceiling, { name: "Line array R" })];
      const delays = b.many(2, "line_array", ceiling, { name: "Delay speaker" });
      const cams = b.many(3, "ptz_camera_sdi", ceiling, { name: "Camera" });
      const lights = b.many(4, "studio_light", ceiling, { name: "Stage light" });
      const subs = b.many(2, "subwoofer", stage, { name: "Subwoofer" });
      const boxes = b.many(2, "dante_stagebox", stage, { name: "Stage box" });
      const pulpit = b.add("gooseneck_mic", stage, { name: "Pulpit mic" });
      const vocal = b.many(3, "boundary_mic", stage, { name: "Choir mic" });
      const di = b.many(4, "di_box", stage, { name: "Band DI" });
      const confidence = b.add("display_55", stage, { name: "Confidence monitor" });
      const foh = b.add("audio_console_digital", booth, { name: "Front of house console" });
      const slides = b.add("room_pc", booth, { name: "Lyrics and slides PC" });
      const lighting = b.add("lighting_console", booth);
      const bcast = b.add("audio_console_digital", broadcast, { name: "Broadcast console" });
      const mixer = b.add("video_mixer", broadcast);
      const multi = b.add("display_55", broadcast, { name: "Program monitor" });
      const overDisplay = b.add("display_98", overflow, { name: "Overflow display" });
      const overDec = b.add("av_over_ip_decoder", overflow, { name: "Overflow decoder" });
      const overSpk = b.many(2, "ceiling_speaker_poe", overflow, { name: "Overflow speaker" });
      const matrix = b.add("matrix_8x8", RACK);
      const led = b.add("led_wall_controller", RACK, { ref: "LP" });
      const enc = b.add("av_over_ip_encoder", RACK, { name: "Overflow encoder" });
      const encoder = b.add("streaming_encoder", RACK);
      const wireless = b.many(2, "wireless_mic_receiver_4ch", RACK, { name: "Wireless mic receiver" });
      const iem = b.many(2, "iem_transmitter", RACK, { name: "In-ear monitor transmitter" });
      const iemDante = b.many(2, "dante_interface_2x2", RACK, { name: "In-ear Dante output" });
      const dsp = b.add("dsp_network", RACK, { name: "System processor" });
      const amp = b.add("amplifier_8ch", RACK);
      const listening = b.add("assistive_listening", RACK);
      const sw = b.add("poe_switch_48", RACK);
      b.link(slides, "HDMI OUT", matrix, "HDMI IN");
      b.link(mixer, "PGM OUT", matrix, "HDMI IN");
      b.link(matrix, "HDMI OUT", led, "HDMI IN");
      for (const d of [confidence, multi]) b.link(matrix, "HDMI OUT", d, "HDMI IN");
      b.link(matrix, "HDMI OUT", mixer, "HDMI IN");
      b.link(matrix, "HDMI OUT", enc, "HDMI IN");
      b.link(matrix, "HDMI OUT", encoder, "HDMI IN");
      b.chain(led, "LED OUT", cabinets.slice(0, 4), "Data IN", "Data OUT");
      b.chain(led, "LED OUT", cabinets.slice(4), "Data IN", "Data OUT");
      cams.forEach((c) => b.link(c, "SDI OUT", mixer, "SDI IN"));
      b.link(overDec, "HDMI OUT", overDisplay, "HDMI IN");
      [pulpit, ...vocal].forEach((m) => b.link(m, "Mic OUT", boxes[0]!, "MIC IN", { m: 8 }));
      di.forEach((d) => b.link(d, "Mic OUT", boxes[1]!, "MIC IN", { m: 8 }));
      [...arrays, ...delays].forEach((s) => b.link(amp, "Speaker OUT", s, "Speaker IN"));
      subs.forEach((s) => b.link(amp, "Speaker OUT", s, "SPK IN"));
      iem.forEach((t, i) => {
        b.link(iemDante[i]!, "LINE OUT", t, "LINE IN");
        b.link(iemDante[i]!, "LINE OUT", t, "LINE IN");
      });
      b.link(boxes[0]!, "LINE OUT", listening, "Audio IN");
      b.link(bcast, "LINE OUT", encoder, "Audio IN");
      b.chain(lighting, "DMX OUT", lights, "DMX IN", "DMX THRU");
      b.net(sw, ...cams, ...boxes.map((x) => [x, "Dante"] as [typeof x, string]), [foh, "Dante"], [bcast, "Dante"], slides, lighting, mixer, overDec, ...overSpk, led, enc, encoder);
      b.net(sw, ...wireless.map((x) => [x, "Dante"] as [typeof x, string]), ...iemDante, [dsp, "Dante"], [amp, "Dante"], matrix);
    },
  },
  {
    id: "black-box-theater",
    name: "Black box theater",
    group: "venue",
    roomType: "stage",
    description: "Flexible stage: playback, projection, stage intercom, lighting, dressing rooms",
    size: [16000, 14000],
    runM: 25,
    rackName: "Theater rack",
    rackLocation: "Control booth",
    build: (b) => {
      const grid = b.area("Lighting grid", "ceiling");
      const stage = b.area("Stage", "floor");
      const booth = b.area("Control booth", "other", [0.35, 0.78, 0.3, 0.16]);
      const backstage = b.area("Backstage", "other", [0.04, 0.78, 0.24, 0.16]);
      const dressing = b.area("Dressing rooms", "other", [0.72, 0.78, 0.24, 0.16]);
      const speakers = b.many(4, "surface_speaker", grid, { name: "Surround speaker" });
      const subs = b.many(2, "subwoofer", stage, { name: "Subwoofer" });
      const projector = b.add("projector_8k", grid);
      const lights = b.many(6, "studio_light", grid, { name: "Stage light" });
      const camera = b.add("ip_camera_dome", grid, { name: "Stage view camera" });
      const stagebox = b.add("dante_stagebox", stage, { name: "Stage box" });
      const mics = b.many(2, "boundary_mic", stage, { name: "Stage mic" });
      const console = b.add("audio_console_digital", booth, { name: "Sound console" });
      const lighting = b.add("lighting_console", booth);
      const playback = b.add("room_pc", booth, { name: "Show playback computer" });
      const manager = b.add("paging_station", booth, { name: "Stage manager paging" });
      const packs = [b.add("intercom_beltpack", booth, { name: "Stage manager beltpack" }), b.add("intercom_beltpack", booth, { name: "Lighting beltpack" })];
      const crew = b.many(2, "intercom_beltpack", backstage, { name: "Crew beltpack" });
      const cue = b.add("display_43", backstage, { name: "Stage view display" });
      const cueDec = b.add("iptv_receiver", backstage, { name: "Stage view decoder" });
      const dress = b.many(3, "ceiling_speaker_poe", dressing, { name: "Dressing room speaker" });
      const base = b.add("intercom_base", RACK);
      const wireless = b.many(2, "wireless_mic_receiver_4ch", RACK, { name: "Wireless mic receiver" });
      const amp = b.add("amplifier_8ch", RACK);
      const dsp = b.add("dsp_network", RACK, { name: "System processor" });
      const usb = b.add("dante_usb_interface", RACK, { name: "Playback audio interface" });
      const sw = b.add("poe_switch_24", RACK);
      b.link(playback, "HDMI OUT", projector, "HDMI IN");
      b.link(playback, "USB", usb, "USB");
      mics.forEach((m) => b.link(m, "Mic OUT", stagebox, "MIC IN", { m: 5 }));
      [...speakers, ...subs].forEach((s) => b.link(amp, "Speaker OUT", s, "SPK IN"));
      b.chain(lighting, "DMX OUT", lights, "DMX IN", "DMX THRU");
      b.chain(base, "Party line", packs, "Party line IN", "Party line THRU");
      b.chain(base, "Party line", crew, "Party line IN", "Party line THRU");
      b.link(cueDec, "HDMI OUT", cue, "HDMI IN");
      b.net(sw, projector, camera, [stagebox, "Dante"], [console, "Dante"], lighting, playback, manager, cueDec, ...dress, ...wireless.map((x) => [x, "Dante"] as [typeof x, string]), base, [amp, "Dante"], [dsp, "Dante"], usb);
    },
  },
  {
    id: "live-music-venue",
    name: "Live music venue",
    group: "venue",
    roomType: "stage",
    description: "Club stage: front of house, monitors, DJ booth, bar zone, stage lights",
    size: [18000, 14000],
    runM: 25,
    rackName: "Amp rack",
    rackLocation: "Side stage",
    build: (b) => {
      const ceiling = b.area("Ceiling and rigging", "ceiling");
      const stage = b.area("Stage", "floor");
      const booth = b.area("Front of house", "other", [0.38, 0.78, 0.24, 0.16]);
      const dj = b.area("DJ booth", "other", [0.04, 0.78, 0.24, 0.16]);
      const bar = b.area("Bar", "other", [0.72, 0.78, 0.24, 0.16]);
      const arrays = [b.add("line_array", ceiling, { name: "Line array L" }), b.add("line_array", ceiling, { name: "Line array R" })];
      const lights = b.many(6, "studio_light", ceiling, { name: "Stage light" });
      const subs = b.many(2, "subwoofer", stage, { name: "Subwoofer" });
      const wedges = b.many(4, "stage_monitor", stage, { name: "Stage monitor" });
      const stagebox = b.add("dante_stagebox", stage, { name: "Stage box" });
      const mics = b.many(4, "boundary_mic", stage, { name: "Vocal / instrument mic" });
      const di = b.many(2, "di_box", stage, { name: "DI box" });
      const console = b.add("audio_console_digital", booth, { name: "Front of house console" });
      const lighting = b.add("lighting_console", booth);
      const mixer = b.add("dj_mixer", dj);
      const boothSpk = b.add("powered_speaker", dj, { name: "DJ booth monitor" });
      const djPlate = b.add("dante_interface_2x2", dj, { name: "DJ booth Dante input" });
      const barSpk = b.many(4, "surface_speaker", bar, { name: "Bar speaker" });
      const barTv = b.add("display_65", bar, { name: "Bar display" });
      const player = b.add("digital_signage_player", bar, { name: "Gig listings player" });
      const wireless = b.add("wireless_mic_receiver_4ch", RACK);
      const dsp = b.add("dsp_network", RACK, { name: "System processor and limiter" });
      const amps = [b.add("amplifier_8ch", RACK, { name: "Main and monitor amplifier" }), b.add("amplifier_4ch_dante", RACK, { name: "Bar zone amplifier" })];
      const sw = b.add("poe_switch_16", RACK);
      [...mics].forEach((m) => b.link(m, "Mic OUT", stagebox, "MIC IN", { m: 8 }));
      di.forEach((d) => b.link(d, "Mic OUT", stagebox, "MIC IN", { m: 8 }));
      b.link(mixer, "Main L", djPlate, "Audio IN");
      b.link(mixer, "Main R", djPlate, "Audio IN");
      b.link(mixer, "Booth OUT", boothSpk, "Line IN");
      [...arrays, ...wedges].forEach((s) => b.link(amps[0]!, "Speaker OUT", s, "Speaker IN"));
      subs.forEach((s) => b.link(amps[0]!, "Speaker OUT", s, "SPK IN"));
      b.chain(amps[1]!, "SPK OUT", barSpk, "SPK IN", "SPK THRU");
      b.link(player, "HDMI OUT", barTv, "HDMI IN");
      b.chain(lighting, "DMX OUT", lights, "DMX IN", "DMX THRU");
      b.net(sw, [stagebox, "Dante"], [console, "Dante"], lighting, djPlate, player, [wireless, "Dante"], [dsp, "Dante"], [amps[0]!, "Dante"], [amps[1]!, "Dante"]);
    },
  },
  {
    id: "event-rig",
    name: "Event rig",
    group: "venue",
    roomType: "stage",
    description: "Portable kit for hire: LED screen, switcher, mixer, wireless mics, record and stream",
    size: [16000, 12000],
    runM: 30,
    rackName: "Production flight case",
    rackLocation: "Production desk",
    build: (b) => {
      const back = b.area("Stage backdrop", "wall", "north");
      const stage = b.area("Stage", "floor");
      const desk = b.area("Production desk", "other", [0.34, 0.76, 0.32, 0.18]);
      const cabinets = b.many(6, "led_wall_cabinet", back, { name: "LED cabinet" });
      const speakers = b.many(2, "powered_speaker", stage, { name: "Main speaker" });
      const fills = b.many(2, "powered_speaker", stage, { name: "Front fill" });
      const note = b.add("display_55", stage, { name: "Speaker notes monitor" });
      const lights = b.many(4, "studio_light", stage, { name: "Stage light" });
      const lectern = b.add("gooseneck_mic", stage, { name: "Lectern mic" });
      const cams = b.many(2, "ptz_camera_sdi", desk, { name: "Camera" });
      const laptops = b.many(2, "room_pc", desk, { name: "Show laptop" });
      const console = b.add("audio_console_digital", desk, { name: "Audio mixer" });
      const lighting = b.add("lighting_console", desk);
      const multi = b.add("display_32", desk, { name: "Program monitor" });
      const mixer = b.add("video_mixer", RACK);
      const matrix = b.add("matrix_8x8", RACK);
      const led = b.add("led_wall_controller", RACK, { ref: "LP" });
      const encoder = b.add("streaming_encoder", RACK, { name: "Recorder and stream encoder" });
      const wireless = b.add("wireless_mic_receiver_4ch", RACK);
      const sw = b.add("poe_switch_16", RACK);
      laptops.forEach((l) => {
        b.link(l, "HDMI OUT", mixer, "HDMI IN");
        b.link(l, "HDMI OUT", matrix, "HDMI IN");
      });
      cams.forEach((c) => b.link(c, "SDI OUT", mixer, "SDI IN"));
      b.link(mixer, "PGM OUT", matrix, "HDMI IN");
      for (const d of [led, note, multi, encoder]) b.link(matrix, "HDMI OUT", d, "HDMI IN");
      b.chain(led, "LED OUT", cabinets.slice(0, 3), "Data IN", "Data OUT");
      b.chain(led, "LED OUT", cabinets.slice(3), "Data IN", "Data OUT");
      b.link(lectern, "Mic OUT", console, "MIC IN");
      for (let i = 0; i < 4; i++) b.link(wireless, "LINE OUT", console, "MIC IN");
      [...speakers, ...fills].forEach((s) => b.link(console, "LINE OUT", s, "Line IN"));
      b.link(console, "LINE OUT", encoder, "Audio IN");
      b.chain(lighting, "DMX OUT", lights, "DMX IN", "DMX THRU");
      b.net(sw, ...cams, ...laptops, console, lighting, mixer, led, encoder, wireless);
    },
  },
  {
    id: "arena",
    name: "Arena",
    group: "venue",
    roomType: "venue",
    description: "Speaker clusters, concourse zones, scoreboard feed, control room, press audio",
    size: [90000, 70000],
    runM: 80,
    rackName: "Arena head end",
    rackLocation: "Control room",
    cables: { sdi: "sdi_12g" },
    build: (b) => {
      const bowl = b.area("Seating bowl", "ceiling");
      const court = b.area("Playing surface", "table");
      const control = b.area("Control room", "other", [0.03, 0.8, 0.22, 0.16]);
      const concourse = b.area("Concourse", "other", [0.28, 0.8, 0.5, 0.16]);
      const press = b.area("Press room", "other", [0.81, 0.8, 0.16, 0.16]);
      const clusters = b.many(6, "line_array", bowl, { name: "Bowl speaker cluster" });
      const subs = b.many(2, "subwoofer", bowl, { name: "Flown subwoofer" });
      const cams = b.many(3, "ptz_camera_sdi", bowl, { name: "Bowl camera" });
      const boards = b.many(6, "led_wall_cabinet", bowl, { name: "Scoreboard LED section" });
      const stagebox = b.add("dante_stagebox", court, { name: "Courtside stage box" });
      const refMic = b.add("gooseneck_mic", court, { name: "Announcer mic" });
      const packs = b.many(2, "intercom_beltpack", court, { name: "Floor crew beltpack" });
      const console = b.add("audio_console_digital", control, { name: "Audio console" });
      const mixer = b.add("video_mixer", control, { name: "Video board switcher" });
      const replay = b.add("room_pc", control, { name: "Replay and graphics PC" });
      const multi = b.add("display_55", control, { name: "Multiview monitor" });
      const page = b.add("paging_station", control, { name: "Safety paging station" });
      const conSpk = b.many(6, "horn_speaker", concourse, { name: "Concourse speaker" });
      const conTvs = b.many(4, "display_65", concourse, { name: "Concourse display" });
      const conDec = b.many(4, "iptv_receiver", concourse, { name: "Concourse IPTV decoder" });
      const pressBox = b.add("dante_interface_2x2", press, { name: "Press audio feed" });
      const pressSpk = b.many(2, "ceiling_speaker_poe", press, { name: "Press room speaker" });
      const ampBowl = b.add("amplifier_8ch", RACK, { name: "Bowl amplifier" });
      const ampCon = b.add("amplifier_4ch_dante", RACK, { name: "Concourse amplifier" });
      const dsps = b.many(2, "dsp_network", RACK, { name: "System processor (main and backup)" });
      const wireless = b.many(2, "wireless_mic_receiver_4ch", RACK, { name: "Wireless mic receiver" });
      const led = b.add("led_wall_controller", RACK, { name: "Scoreboard processor", ref: "LP" });
      const splitter = b.add("hdmi_splitter_1x4", RACK, { name: "Program splitter" });
      const encoder = b.add("streaming_encoder", RACK, { name: "IPTV encoder" });
      const base = b.add("intercom_base", RACK);
      const sw = b.add("poe_switch_48", RACK);
      clusters.forEach((s) => b.link(ampBowl, "Speaker OUT", s, "Speaker IN"));
      subs.forEach((s) => b.link(ampBowl, "Speaker OUT", s, "SPK IN"));
      b.chain(ampCon, "SPK OUT", conSpk.slice(0, 3), "Speaker IN", "Speaker THRU");
      b.chain(ampCon, "SPK OUT", conSpk.slice(3), "Speaker IN", "Speaker THRU");
      cams.forEach((c) => b.link(c, "SDI OUT", mixer, "SDI IN"));
      b.link(replay, "HDMI OUT", mixer, "HDMI IN");
      b.link(mixer, "PGM OUT", splitter, "HDMI IN");
      for (const d of [led, multi, encoder]) b.link(splitter, "HDMI OUT", d, "HDMI IN");
      b.chain(led, "LED OUT", boards, "Data IN", "Data OUT");
      conTvs.forEach((t, i) => b.link(conDec[i]!, "HDMI OUT", t, "HDMI IN"));
      b.link(refMic, "Mic OUT", stagebox, "MIC IN");
      b.chain(base, "Party line", packs, "Party line IN", "Party line THRU");
      b.net(sw, ...cams, [stagebox, "Dante"], [console, "Dante"], mixer, replay, page, ...conDec, pressBox, ...pressSpk, [ampBowl, "Dante"], [ampCon, "Dante"]);
      b.net(sw, ...[...dsps, ...wireless].map((x) => [x, "Dante"] as [typeof x, string]), led, encoder, base);
    },
  },
];
