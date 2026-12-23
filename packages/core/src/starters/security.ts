import { RACK, type StarterSpec } from "../starterBuilder";

/** Doors, alarms, gates and emergency calls. Typical layouts, not a code review. */
export const SECURITY_STARTERS: StarterSpec[] = [
  {
    id: "multi-door-access",
    name: "Multi-door access control",
    group: "security",
    description: "Eight doors on two floors, four controllers, lobby entry station, server",
    size: [30000, 20000],
    runM: 40,
    rackName: "Security rack",
    rackLocation: "Comms room",
    build: (b) => {
      const server = b.add("server_1u", RACK, { name: "Access control server", ref: "SV" });
      const sw = b.add("poe_switch_16", RACK);
      const doors = ["Main entrance", "Staff entrance", "Loading dock", "Comms room", "First floor lobby", "First floor offices", "Finance office", "Stairwell"];
      const panels = b.many(4, "access_controller_2door", RACK, { name: "Door controller", ref: "AC" });
      const grounds = b.area("Ground floor doors", "wall", [0.04, 0.06, 0.92, 0.12]);
      const first = b.area("First floor doors", "wall", [0.04, 0.42, 0.92, 0.12]);
      doors.forEach((name, i) => {
        const area = i < 4 ? grounds : first;
        const panel = panels[Math.floor(i / 2)]!;
        b.link(panel, "Reader", b.add("card_reader", area, { name: `${name} reader`, ref: "CR" }), "Reader bus");
        b.link(panel, "Lock", b.add("door_lock", area, { name: `${name} lock`, ref: "LK" }), "Lock IN");
        b.link(b.add("door_contact", area, { name: `${name} contact`, ref: "DC" }), "Contact OUT", panel, "Door contact");
        b.link(b.add("request_to_exit", area, { name: `${name} exit button`, ref: "RX" }), "Contact OUT", panel, "Exit button");
      });
      const desk = b.area("Security desk", "table", [0.34, 0.72, 0.32, 0.18]);
      const pc = b.add("room_pc", desk, { name: "Access control workstation" });
      const monitor = b.add("display_32", desk, { name: "Workstation monitor" });
      const answer = b.add("touch_panel_7", desk, { name: "Intercom answering panel", ref: "IC" });
      const station = b.add("video_door_station", grounds, { name: "Main entrance door station", ref: "IC" });
      const ups = b.add("ups_1500", RACK);
      b.link(pc, "HDMI OUT", monitor, "HDMI IN");
      b.net(sw, ...panels, server, pc, answer, station, ups);
    },
  },
  {
    id: "intrusion-alarm",
    name: "Intrusion alarm",
    group: "security",
    description: "Alarm panel, two keypads, door contacts, motion and glass break, sirens",
    size: [20000, 14000],
    runM: 25,
    rackName: "Alarm cabinet",
    rackLocation: "Comms room",
    build: (b) => {
      const entrance = b.area("Main entrance", "wall", "south");
      const rear = b.area("Rear door", "wall", "north");
      const windows = b.area("Ground floor windows", "wall", "west");
      const inside = b.area("Interior", "ceiling");
      const outside = b.area("Exterior", "wall", "east");
      const keypads = [b.add("alarm_keypad", entrance, { name: "Entrance keypad", ref: "KP" }), b.add("alarm_keypad", rear, { name: "Rear door keypad", ref: "KP" })];
      const contacts = [...b.many(2, "door_contact", entrance, { name: "Entrance door contact", ref: "DC" }), b.add("door_contact", rear, { name: "Rear door contact", ref: "DC" })];
      const glass = b.many(3, "glass_break_detector", windows, { name: "Glass break detector", ref: "GB" });
      const motion = b.many(4, "motion_detector", inside, { name: "Motion detector", ref: "MD" });
      const siren = b.add("alarm_siren", inside, { name: "Indoor siren", ref: "SN" });
      const strobe = b.add("alarm_siren", outside, { name: "Outdoor siren and strobe", ref: "SN" });
      const panel = b.add("intrusion_panel", RACK, { ref: "IP" });
      const router = b.add("router_firewall", RACK, { name: "Monitoring router with cellular backup" });
      const ups = b.add("ups_1500", RACK);
      b.chain(panel, "Keypad bus", keypads, "Bus IN", "Bus OUT");
      [...contacts, ...glass, ...motion].forEach((d) => b.link(d, "Contact OUT", panel, "Zone"));
      b.link(panel, "Siren OUT", siren, "Siren IN");
      b.link(panel, "Siren OUT", strobe, "Siren IN");
      b.link(panel, "LAN", router, "LAN");
      b.link(ups, "LAN", router, "LAN");
    },
  },
  {
    id: "apartment-intercom",
    name: "Apartment intercom",
    group: "security",
    description: "Entrance video station, six unit panels, lobby camera, parcel room, elevator",
    size: [24000, 16000],
    runM: 40,
    rackName: "Building comms rack",
    rackLocation: "Comms room",
    build: (b) => {
      const entrance = b.area("Main entrance", "wall", "south");
      const units = b.area("Apartments", "other", [0.06, 0.16, 0.56, 0.34]);
      const lobby = b.area("Lobby", "ceiling", [0.06, 0.58, 0.56, 0.24]);
      const parcel = b.area("Parcel room", "other", [0.68, 0.16, 0.27, 0.66]);
      const station = b.add("video_door_station", entrance, { name: "Entrance video station", ref: "IC" });
      const reader = b.add("card_reader", entrance, { name: "Resident fob reader", ref: "CR" });
      const lock = b.add("door_lock", entrance, { name: "Entrance lock", ref: "LK" });
      const contact = b.add("door_contact", entrance, { name: "Entrance contact", ref: "DC" });
      const exit = b.add("request_to_exit", entrance, { name: "Entrance exit button", ref: "RX" });
      const panels = b.many(6, "touch_panel_7", units, { name: "Apartment panel", ref: "IC" });
      const cam = b.many(2, "ip_camera_dome", lobby, { name: "Lobby camera" });
      const notice = b.add("display_43", lobby, { name: "Residents' notice display" });
      const player = b.add("digital_signage_player", lobby, { name: "Notice display player" });
      const lift = b.add("call_point", lobby, { name: "Elevator emergency phone", ref: "EP" });
      const pReader = b.add("card_reader", parcel, { name: "Parcel room reader", ref: "CR" });
      const pLock = b.add("door_lock", parcel, { name: "Parcel room lock", ref: "LK" });
      const pContact = b.add("door_contact", parcel, { name: "Parcel room contact", ref: "DC" });
      const pCam = b.add("ip_camera_dome", parcel, { name: "Parcel room camera" });
      const access = b.add("access_controller_2door", RACK, { name: "Door controller", ref: "AC" });
      const server = b.add("server_1u", RACK, { name: "Intercom and recording server", ref: "SV" });
      const router = b.add("router_firewall", RACK);
      const ups = b.add("ups_1500", RACK);
      const sw = b.add("poe_switch_24", RACK);
      for (const r of [reader, pReader]) b.link(access, "Reader", r, "Reader bus");
      for (const l of [lock, pLock]) b.link(access, "Lock", l, "Lock IN");
      for (const c of [contact, pContact]) b.link(c, "Contact OUT", access, "Door contact");
      b.link(exit, "Contact OUT", access, "Exit button");
      b.link(player, "HDMI OUT", notice, "HDMI IN");
      b.link(router, "LAN", sw, "Port");
      b.net(sw, station, ...panels, ...cam, player, lift, pCam, access, server, ups);
    },
  },
  {
    id: "parking-gates",
    name: "Parking and gates",
    group: "security",
    roomType: "outdoor",
    description: "Entry and exit lanes: barriers, plate cameras, readers, intercom, space sign",
    size: [30000, 20000],
    runM: 50,
    rackName: "Parking cabinet",
    rackLocation: "Attendant's office",
    build: (b) => {
      const access = b.add("access_controller_2door", RACK, { name: "Lane controller", ref: "AC" });
      const sw = b.add("poe_switch_16", RACK);
      (["Entry", "Exit"] as const).forEach((n, i) => {
        const lane = b.area(`${n} lane`, "other", [0.05 + i * 0.48, 0.08, 0.42, 0.34]);
        b.link(access, "Lock", b.add("barrier_gate", lane, { name: `${n} barrier`, ref: "BG" }), "Open IN");
        b.link(access, "Reader", b.add("card_reader", lane, { name: `${n} permit reader`, ref: "CR" }), "Reader bus");
        b.link(b.add("vehicle_loop", lane, { name: `${n} vehicle loop`, ref: "VL" }), "Contact OUT", access, "Exit button");
        b.link(b.add("door_contact", lane, { name: `${n} barrier position switch`, ref: "DC" }), "Contact OUT", access, "Door contact");
        b.net(sw, b.add("lpr_camera", lane, { name: `${n} plate camera` }), b.add("video_door_station", lane, { name: `${n} intercom`, ref: "IC" }));
      });
      const lot = b.area("Parking lot", "other", [0.05, 0.52, 0.6, 0.4]);
      const cams = b.many(3, "ip_camera_bullet", lot, { name: "Lot camera" });
      const help = b.add("call_point", lot, { name: "Emergency help point", ref: "HP" });
      const sign = b.add("display_outdoor", lot, { name: "Spaces available sign" });
      const signPlayer = b.add("digital_signage_player", lot, { name: "Spaces sign player" });
      const office = b.area("Attendant's office", "table", [0.72, 0.56, 0.23, 0.3]);
      const pc = b.add("room_pc", office, { name: "Parking management PC" });
      const monitor = b.add("display_32", office, { name: "Attendant's monitor" });
      const answer = b.add("call_master_station", office, { name: "Intercom answering station", ref: "CS" });
      const server = b.add("server_1u", RACK, { name: "Plate recognition and recording server", ref: "SV" });
      const ups = b.add("ups_1500", RACK);
      b.link(signPlayer, "HDMI OUT", sign, "HDMI IN");
      b.link(pc, "HDMI OUT", monitor, "HDMI IN");
      b.net(sw, access, ...cams, help, signPlayer, pc, answer, server, ups);
    },
  },
  {
    id: "emergency-phones",
    name: "Emergency phones",
    group: "security",
    description: "Refuge area call points on three floors, outdoor phones, master station",
    size: [28000, 18000],
    runM: 45,
    rackName: "Emergency comms rack",
    rackLocation: "Comms room",
    build: (b) => {
      const sw = b.add("poe_switch_24", RACK);
      ["First", "Second", "Third"].forEach((n, i) => {
        const area = b.area(`${n} floor refuge`, "wall", [0.05 + i * 0.32, 0.08, 0.27, 0.12]);
        b.net(sw, ...b.many(2, "call_point", area, { name: `${n} floor refuge call point`, ref: "CP" }));
      });
      const outside = b.area("Campus grounds", "other", [0.05, 0.36, 0.5, 0.32]);
      const phones = b.many(3, "call_point", outside, { name: "Outdoor emergency phone", ref: "EP" });
      const cams = b.many(3, "ip_camera_bullet", outside, { name: "Emergency phone camera" });
      const lobby = b.area("Fire command center", "table", [0.62, 0.38, 0.33, 0.26]);
      const master = b.add("call_master_station", lobby, { name: "Master station", ref: "CS" });
      const pc = b.add("room_pc", lobby, { name: "Call logging PC" });
      const monitor = b.add("display_32", lobby, { name: "Call and camera monitor" });
      const server = b.add("server_1u", RACK, { name: "Call routing server", ref: "SV" });
      const router = b.add("router_firewall", RACK, { name: "Router with cellular backup" });
      const ups = b.many(2, "ups_1500", RACK, { name: "Battery backup" });
      b.link(pc, "HDMI OUT", monitor, "HDMI IN");
      b.link(router, "LAN", sw, "Port");
      b.net(sw, ...phones, ...cams, master, pc, server, ...ups);
    },
  },
];
